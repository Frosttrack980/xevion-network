/*
# Referral-on-deposit bonus is withdrawable

## Purpose
The 15% referral bonus earned by a referrer is genuinely earned income and must be
withdrawable. Only the deposited principal itself remains non-withdrawable.

## Change
- credit_verified_deposit: when crediting the referrer's 15% bonus, also increment
  `eligible_ton` by the bonus amount (in addition to `ton_balance`).
- Backfill existing referrers: for each profile that received referral bonuses,
  raise `eligible_ton` by the total bonus they earned (clamped to ton_balance).

## Data safety
- No balances, deposits, or transaction records are changed.
- Only `eligible_ton` is raised for referrers, capped at `ton_balance` so the
  existing CHECK constraint (eligible_ton <= ton_balance) always holds.
*/
-- ============================================================
-- 1. Update credit_verified_deposit to mark referral bonus as eligible
-- ============================================================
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
  v_existing RECORD;
  v_referrer RECORD;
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

  IF p_plan_id IS NOT NULL THEN
    SELECT * INTO v_plan
    FROM public.investment_plans
    WHERE id = p_plan_id AND is_active = true;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('error', 'Plan not found');
    END IF;

    IF p_amount < v_plan.price THEN
      RETURN jsonb_build_object(
        'error', 'PLAN_AMOUNT_TOO_LOW',
        'message', 'The deposit amount is below the selected plan price.'
      );
    END IF;

    v_plan_name := v_plan.name;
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

  UPDATE public.profiles
  SET total_deposited = total_deposited + p_amount,
      verified_deposit = true
  WHERE id = p_profile_id;

  v_deposit_event_key := 'deposit:' || p_tx_hash || ':confirmed';

  IF p_plan_id IS NULL THEN
    UPDATE public.profiles
    SET ton_balance = ton_balance + p_amount
    WHERE id = p_profile_id;

    INSERT INTO public.transactions (profile_id, type, amount, status, description, tx_hash, token)
    VALUES (p_profile_id, 'deposit', p_amount, 'completed', 'Verified TON deposit', p_tx_hash, p_token);

    v_deposit_title := 'Deposit Confirmed';
    v_deposit_message := 'Your deposit of ' || trim(to_char(p_amount, '999999990.0000')) || ' TON has been verified on the TON blockchain and credited to your balance.';
  ELSE
    IF v_plan.duration_days > 0 THEN
      v_expires_at := now() + (v_plan.duration_days || ' days')::interval;
    ELSE
      v_expires_at := NULL;
    END IF;

    UPDATE public.profiles
    SET plan_id = p_plan_id
    WHERE id = p_profile_id;

    INSERT INTO public.user_plans (profile_id, plan_id, amount_paid, mining_rate, expires_at)
    VALUES (p_profile_id, p_plan_id, v_plan.price, v_plan.mining_rate, v_expires_at);

    INSERT INTO public.transactions (profile_id, type, amount, status, description, tx_hash, token)
    VALUES (p_profile_id, 'plan', p_amount, 'completed', 'Mining plan purchase: ' || v_plan_name, p_tx_hash, p_token);

    v_deposit_title := 'Mining Plan Activated';
    v_deposit_message := 'Your payment has been verified on the TON blockchain and the "' || v_plan_name || '" mining plan is now active. Happy mining!';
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
    'notification_profile_id', CASE WHEN v_referrer.id IS NOT NULL THEN v_referrer.id ELSE NULL END,
    'notification_referrer_tg_id', CASE WHEN v_referrer_tg_id IS NOT NULL THEN v_referrer_tg_id ELSE NULL END,
    'bonus_amount', CASE WHEN v_referral_bonus IS NOT NULL THEN v_referral_bonus ELSE NULL END
  );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.credit_verified_deposit(uuid, text, text, numeric, text, bigint, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.credit_verified_deposit(uuid, text, text, numeric, text, bigint, uuid, text) TO service_role;

-- ============================================================
-- 2. Backfill existing referrers: mark earned bonuses as eligible
-- ============================================================
UPDATE profiles p
SET eligible_ton = LEAST(
  p.eligible_ton + COALESCE((
    SELECT SUM(b.bonus_amount)
    FROM deposit_referral_bonuses b
    WHERE b.referrer_id = p.id
  ), 0),
  p.ton_balance
)
WHERE EXISTS (
  SELECT 1 FROM deposit_referral_bonuses b WHERE b.referrer_id = p.id
);
