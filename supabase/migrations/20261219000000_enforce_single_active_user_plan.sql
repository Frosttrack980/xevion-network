/*
# Enforce Single Current Active Plan per User

1. Root Cause
- Both `public.purchase_plan` and `public.credit_verified_deposit` updated
  `public.profiles.plan_id` to the newly upgraded tier and inserted a new row
  into `public.user_plans` (with `is_active = true`), without setting
  `is_active = false` on the user's previous `user_plans` rows.
- As a result, every plan upgrade left all prior tiers (`Starter`, `Bronze`,
  `Silver`, `Gold`, `Platinum`, etc.) marked `is_active = true` simultaneously.

2. Fixes Applied
- Normalizes existing `public.user_plans` rows without deleting any records or
  altering `amount_paid`, `mining_rate`, `started_at`, `expires_at`, `created_at`,
  earned AVX balances, mining rewards, or `transactions`:
  - Only the single `user_plans` row matching the user's current `profiles.plan_id`
    (most recent if duplicated) remains `is_active = true`.
  - All historical/superseded `user_plans` rows are marked `is_active = false`.
- Adds partial unique index `user_plans_one_active_per_profile_idx` enforcing at
  most one `is_active = true` row per `profile_id`.
- Adds trigger `trg_enforce_single_active_user_plan` (`BEFORE INSERT OR UPDATE
  OF is_active, profile_id`) that automatically deactivates prior active rows for
  the same `profile_id` whenever an active `user_plans` row is inserted or activated.
- Updates `public.purchase_plan` and `public.credit_verified_deposit` to explicitly
  mark prior `user_plans` rows `is_active = false` before inserting the new active
  tier, while preserving all accrued mining settlement, balance/eligibility rules,
  referral rewards, notifications, and `service_role`-only grants.
*/

-- 1. Backfill existing records so only each user's current plan (profiles.plan_id) stays is_active = true.
--    Preserves all historical user_plans rows, balances, mining rates, and transactions.
WITH ranked_user_plans AS (
  SELECT
    up.id,
    (
      p.plan_id IS NOT NULL
      AND up.plan_id = p.plan_id
      AND ROW_NUMBER() OVER (
        PARTITION BY up.profile_id
        ORDER BY
          (up.plan_id = p.plan_id) DESC,
          up.created_at DESC,
          up.started_at DESC,
          up.id DESC
      ) = 1
    ) AS should_be_active
  FROM public.user_plans up
  JOIN public.profiles p ON p.id = up.profile_id
)
UPDATE public.user_plans up
SET is_active = r.should_be_active
FROM ranked_user_plans r
WHERE up.id = r.id
  AND up.is_active IS DISTINCT FROM r.should_be_active;

-- 2. Enforce at most one active user_plans row per user at the schema & trigger level.
CREATE OR REPLACE FUNCTION public.enforce_single_active_user_plan()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.is_active IS TRUE THEN
    UPDATE public.user_plans
    SET is_active = false
    WHERE profile_id = NEW.profile_id
      AND is_active = true
      AND id IS DISTINCT FROM NEW.id;
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.enforce_single_active_user_plan() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_enforce_single_active_user_plan ON public.user_plans;
CREATE TRIGGER trg_enforce_single_active_user_plan
  BEFORE INSERT OR UPDATE OF is_active, profile_id ON public.user_plans
  FOR EACH ROW
  WHEN (NEW.is_active IS TRUE)
  EXECUTE FUNCTION public.enforce_single_active_user_plan();

CREATE UNIQUE INDEX IF NOT EXISTS user_plans_one_active_per_profile_idx
  ON public.user_plans (profile_id)
  WHERE is_active = true;

-- 3. Update purchase_plan to deactivate previous active user_plans rows before inserting the new tier.
CREATE OR REPLACE FUNCTION public.purchase_plan(
  p_profile_id uuid,
  p_plan_id uuid,
  p_tg_id bigint
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_profile RECORD;
  v_plan RECORD;
  v_current_plan RECORD;
  v_price numeric;
  v_ineligible_ton_available numeric;
  v_eligible_ton_burned numeric;
BEGIN
  SELECT * INTO v_profile
  FROM public.profiles
  WHERE id = p_profile_id AND tg_id = p_tg_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  SELECT * INTO v_plan
  FROM public.investment_plans
  WHERE id = p_plan_id AND is_active = true;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Plan not found');
  END IF;

  IF v_profile.plan_id IS NOT NULL THEN
    SELECT * INTO v_current_plan
    FROM public.investment_plans
    WHERE id = v_profile.plan_id;

    IF FOUND AND v_plan.price <= v_current_plan.price THEN
      RETURN jsonb_build_object('error', 'You can only upgrade to a higher plan');
    END IF;
  END IF;

  v_price := v_plan.price;
  IF v_price > 0 AND v_profile.ton_balance < v_price THEN
    RETURN jsonb_build_object(
      'error', 'Insufficient TON balance',
      'message', 'You need more TON to purchase this plan.'
    );
  END IF;

  -- Lock in any accrued mining earnings at the previous plan rate before upgrading plan_id.
  PERFORM public.accrue_mining_earnings(p_profile_id);

  IF v_price > 0 THEN
    v_ineligible_ton_available := GREATEST(v_profile.ton_balance - v_profile.eligible_ton, 0);
    v_eligible_ton_burned := GREATEST(v_price - v_ineligible_ton_available, 0);

    UPDATE public.profiles
    SET ton_balance = ton_balance - v_price,
        eligible_ton = GREATEST(eligible_ton - v_eligible_ton_burned, 0),
        plan_id = p_plan_id
    WHERE id = p_profile_id;
  ELSE
    UPDATE public.profiles
    SET plan_id = p_plan_id
    WHERE id = p_profile_id;
  END IF;

  UPDATE public.user_plans
  SET is_active = false
  WHERE profile_id = p_profile_id
    AND is_active = true;

  INSERT INTO public.user_plans (profile_id, plan_id, amount_paid, mining_rate, is_active)
  VALUES (p_profile_id, p_plan_id, v_price, v_plan.mining_rate, true);

  INSERT INTO public.transactions (profile_id, type, amount, status, description)
  VALUES (p_profile_id, 'plan', -v_price, 'completed', 'Plan purchase: ' || v_plan.name);

  INSERT INTO public.notifications (profile_id, title, message, type, delivery_channel, event_key)
  VALUES (
    p_profile_id,
    'Mining Plan Activated',
    'Your ' || v_plan.name || ' mining plan is active and mining has started.',
    'success',
    'bot',
    'plan_purchase:' || p_profile_id::text || ':' || p_plan_id::text || ':' || extract(epoch from now())::bigint::text
  )
  ON CONFLICT (event_key) WHERE event_key IS NOT NULL DO NOTHING;

  RETURN jsonb_build_object('success', true, 'plan', v_plan.name);
END;
$function$;

REVOKE ALL ON FUNCTION public.purchase_plan(uuid, uuid, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purchase_plan(uuid, uuid, bigint) TO service_role;

-- 4. Update credit_verified_deposit to deactivate previous active user_plans rows before inserting the new tier.
CREATE OR REPLACE FUNCTION public.credit_verified_deposit(
  p_profile_id uuid,
  p_tx_hash text,
  p_token text,
  p_amount numeric,
  p_receiving_address text,
  p_tg_id bigint DEFAULT NULL::bigint,
  p_plan_id uuid DEFAULT NULL::uuid,
  p_on_chain_tx_hash text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_profile RECORD;
  v_plan RECORD;
  v_current_plan RECORD;
  v_existing RECORD;
  v_referrer RECORD;
  v_referrer_id uuid;
  v_referral RECORD;
  v_referred_profile RECORD;
  v_referral_bonus numeric;
  v_bonus_exists RECORD;
  v_expires_at timestamptz;
  v_deposit_event_key text;
  v_referral_event_key text;
  v_deposit_title text;
  v_deposit_message text;
  v_referral_title text;
  v_referral_message text;
  v_referred_display text;
  v_referrer_tg_id bigint;
  v_plan_name text;
BEGIN
  SELECT * INTO v_profile
  FROM public.profiles
  WHERE id = p_profile_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  IF p_tg_id IS NOT NULL AND v_profile.tg_id != p_tg_id THEN
    RETURN jsonb_build_object('error', 'Access denied');
  END IF;

  IF p_token <> 'TON' OR p_amount IS NULL OR p_amount <= 0 THEN
    RETURN jsonb_build_object('error', 'Invalid deposit');
  END IF;

  SELECT * INTO v_existing
  FROM public.deposit_verifications
  WHERE profile_id = p_profile_id AND tx_hash = p_tx_hash
  FOR UPDATE;

  IF NOT FOUND AND p_on_chain_tx_hash IS NOT NULL THEN
    SELECT * INTO v_existing
    FROM public.deposit_verifications
    WHERE on_chain_tx_hash = p_on_chain_tx_hash
    FOR UPDATE;

    IF FOUND THEN
      IF v_existing.credited THEN
        RETURN jsonb_build_object('error', 'ALREADY_CREDITED', 'message', 'This transaction has already been credited');
      END IF;
      RETURN jsonb_build_object('error', 'ALREADY_PROCESSING', 'message', 'This transaction is already being processed');
    END IF;
  END IF;

  IF FOUND AND v_existing.credited THEN
    RETURN jsonb_build_object('error', 'ALREADY_CREDITED', 'message', 'This transaction has already been credited');
  END IF;

  IF p_plan_id IS NOT NULL THEN
    SELECT * INTO v_plan
    FROM public.investment_plans
    WHERE id = p_plan_id AND is_active = true;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('error', 'Plan not found');
    END IF;

    IF v_profile.plan_id IS NOT NULL THEN
      SELECT * INTO v_current_plan
      FROM public.investment_plans
      WHERE id = v_profile.plan_id;

      IF FOUND AND v_plan.price <= v_current_plan.price THEN
        RETURN jsonb_build_object(
          'error', 'PLAN_DOWNGRADE_BLOCKED',
          'message', 'You can only upgrade to a higher mining plan.'
        );
      END IF;
    END IF;

    IF p_amount < v_plan.price THEN
      RETURN jsonb_build_object(
        'error', 'PLAN_AMOUNT_TOO_LOW',
        'message', 'The deposit amount is below the selected plan price.'
      );
    END IF;

    v_plan_name := v_plan.name;
  END IF;

  IF p_amount < 5 THEN
    IF v_existing.id IS NOT NULL THEN
      UPDATE public.deposit_verifications
      SET status = 'failed', verified_at = now(), credited = false, failure_reason = 'Below minimum deposit'
      WHERE id = v_existing.id;
    ELSE
      INSERT INTO public.deposit_verifications (
        profile_id, tx_hash, token, amount, status, receiving_address, verified_at, credited, plan_id
      ) VALUES (
        p_profile_id, p_tx_hash, p_token, p_amount, 'failed', p_receiving_address, now(), false, p_plan_id
      );
    END IF;

    RETURN jsonb_build_object(
      'error', 'DEPOSIT_BELOW_MINIMUM',
      'message', 'Minimum deposit is 5 TON. Deposits below 5 TON are not credited.',
      'minimum', 5
    );
  END IF;

  IF v_existing.id IS NOT NULL THEN
    UPDATE public.deposit_verifications
    SET status = 'confirmed',
        verified_at = now(),
        credited = true,
        plan_id = p_plan_id,
        on_chain_tx_hash = p_on_chain_tx_hash,
        failure_reason = NULL
    WHERE id = v_existing.id;
  ELSE
    INSERT INTO public.deposit_verifications (
      profile_id, tx_hash, token, amount, status, receiving_address, verified_at, credited, plan_id, on_chain_tx_hash
    ) VALUES (
      p_profile_id, p_tx_hash, p_token, p_amount, 'confirmed', p_receiving_address, now(), true, p_plan_id, p_on_chain_tx_hash
    );
  END IF;

  v_deposit_event_key := 'deposit:' || p_tx_hash || ':confirmed';

  IF p_plan_id IS NULL THEN
    UPDATE public.profiles
    SET total_deposited = total_deposited + p_amount,
        verified_deposit = true,
        ton_balance = ton_balance + p_amount
    WHERE id = p_profile_id;

    INSERT INTO public.transactions (profile_id, type, amount, status, description, tx_hash, token)
    VALUES (p_profile_id, 'deposit', p_amount, 'completed', 'Verified TON deposit', p_tx_hash, p_token);

    v_deposit_title := 'Deposit Confirmed';
    v_deposit_message := 'Your deposit of ' || trim(to_char(p_amount, '999999990.0000')) || ' TON has been verified on the TON blockchain and credited to your balance.';
  ELSE
    -- Lock in any accrued mining earnings at the previous plan rate before upgrading plan_id.
    PERFORM public.accrue_mining_earnings(p_profile_id);

    IF COALESCE(v_plan.duration_days, 0) > 0 THEN
      v_expires_at := now() + (v_plan.duration_days || ' days')::interval;
    ELSE
      v_expires_at := NULL;
    END IF;

    UPDATE public.profiles
    SET total_deposited = total_deposited + p_amount,
        verified_deposit = true,
        plan_id = p_plan_id
    WHERE id = p_profile_id;

    UPDATE public.user_plans
    SET is_active = false
    WHERE profile_id = p_profile_id
      AND is_active = true;

    INSERT INTO public.user_plans (profile_id, plan_id, amount_paid, mining_rate, expires_at, is_active)
    VALUES (p_profile_id, p_plan_id, v_plan.price, v_plan.mining_rate, v_expires_at, true);

    INSERT INTO public.transactions (profile_id, type, amount, status, description, tx_hash, token)
    VALUES (p_profile_id, 'plan', p_amount, 'completed', 'Mining plan purchase: ' || v_plan_name, p_tx_hash, p_token);

    v_deposit_title := 'Mining Plan Activated';
    v_deposit_message := 'Your ' || v_plan_name || ' mining plan is active and mining has started.';
  END IF;

  INSERT INTO public.notifications (profile_id, title, message, type, delivery_channel, event_key)
  VALUES (p_profile_id, v_deposit_title, v_deposit_message, 'success', 'both', v_deposit_event_key)
  ON CONFLICT (event_key) WHERE event_key IS NOT NULL DO NOTHING;

  SELECT * INTO v_referral
  FROM public.referrals
  WHERE referred_id = p_profile_id
  LIMIT 1;

  IF FOUND THEN
    SELECT * INTO v_bonus_exists
    FROM public.deposit_referral_bonuses
    WHERE deposit_tx_hash = p_tx_hash;

    IF NOT FOUND THEN
      SELECT * INTO v_referrer
      FROM public.profiles
      WHERE id = v_referral.referrer_id
      FOR UPDATE;

      IF FOUND THEN
        v_referral_bonus := p_amount * 0.15;

        -- Referral bonus is earned income: it is withdrawable by the referrer.
        UPDATE public.profiles
        SET ton_balance = ton_balance + v_referral_bonus,
            eligible_ton = eligible_ton + v_referral_bonus
        WHERE id = v_referrer.id;

        INSERT INTO public.transactions (profile_id, type, amount, status, description, token)
        VALUES (v_referrer.id, 'referral', v_referral_bonus, 'completed', '15% referral bonus from deposit', 'TON');

        INSERT INTO public.deposit_referral_bonuses (deposit_tx_hash, referrer_id, referred_id, deposit_amount, bonus_amount)
        VALUES (p_tx_hash, v_referrer.id, p_profile_id, p_amount, v_referral_bonus);

        UPDATE public.referrals
        SET bonus_paid = true
        WHERE id = v_referral.id;

        v_referral_event_key := 'referral:' || p_tx_hash || ':bonus';
        v_referrer_id := v_referrer.id;
        v_referrer_tg_id := v_referrer.tg_id;

        SELECT username, first_name INTO v_referred_profile
        FROM public.profiles
        WHERE id = p_profile_id;

        IF v_referred_profile.username IS NOT NULL AND btrim(v_referred_profile.username) <> '' THEN
          v_referred_display := '@' || v_referred_profile.username;
        ELSIF v_referred_profile.first_name IS NOT NULL AND btrim(v_referred_profile.first_name) <> '' THEN
          v_referred_display := v_referred_profile.first_name;
        ELSE
          v_referred_display := 'Your referral';
        END IF;

        v_referral_title := 'Referral Reward Credited';
        v_referral_message := v_referred_display || ' made an eligible deposit and your 15% referral reward of ' || trim(to_char(v_referral_bonus, '999999990.0000')) || ' TON has been credited to your balance.';

        INSERT INTO public.notifications (profile_id, title, message, type, delivery_channel, event_key)
        VALUES (v_referrer.id, v_referral_title, v_referral_message, 'reward', 'both', v_referral_event_key)
        ON CONFLICT (event_key) WHERE event_key IS NOT NULL DO NOTHING;
      END IF;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'amount', p_amount,
    'token', p_token,
    'plan', v_plan_name,
    'deposit_event_key', v_deposit_event_key,
    'deposit_title', v_deposit_title,
    'deposit_message', v_deposit_message,
    'notification_tg_id', v_profile.tg_id,
    'referral_event_key', v_referral_event_key,
    'referral_title', v_referral_title,
    'referral_message', v_referral_message,
    'notification_profile_id', v_referrer_id,
    'notification_referrer_tg_id', CASE WHEN v_referrer_tg_id IS NOT NULL THEN v_referrer_tg_id ELSE NULL END,
    'bonus_amount', CASE WHEN v_referral_bonus IS NOT NULL THEN v_referral_bonus ELSE NULL END
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.credit_verified_deposit(uuid, text, text, numeric, text, bigint, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.credit_verified_deposit(uuid, text, text, numeric, text, bigint, uuid, text) TO service_role;
