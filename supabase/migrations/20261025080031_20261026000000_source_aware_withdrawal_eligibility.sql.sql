/*
# Source-aware withdrawal eligibility

## Purpose
Only TON that originates from genuinely earned MNX may be withdrawn. Deposited TON
and any TON/MNX derived from deposited funds can never become withdrawable.

## Plain-English summary
1. Add two new profile columns: `eligible_mnx` and `eligible_ton`.
   - `eligible_mnx` = MNX earned from mining, daily rewards, spins, tasks, and
     eligible referral bonuses. It excludes MNX that came from swapping deposited TON.
   - `eligible_ton` = TON produced by swapping eligible MNX into TON. It excludes
     deposited TON, referral-on-deposit TON bonuses, and TON swapped back from
     ineligible MNX.
2. Seed the new columns from existing balances so no user loses funds:
   - `eligible_mnx` starts at the current `withdrawable_balance` (already earned-only).
   - `eligible_ton` starts at the current `ton_balance` minus any TON the user
     deposited or received as a deposit-referral bonus, clamped at >= 0.
3. Update every function that credits/debits funds to keep eligible subtotals in sync:
   - Earning functions add to `eligible_mnx`.
   - credit_verified_deposit: deposits + referral-on-deposit bonuses are NOT eligible.
   - swap_mnx_ton (both overloads): MNX->TON only credits eligible_ton from eligible
     MNX; TON->MNX produces MNX that is never eligible and burns ineligible TON first.
   - purchase_plan: spends ineligible TON first, then eligible TON.
   - request_withdrawal: validates against `eligible_ton` and deducts both totals.
   - process_withdrawal_admin: reject refunds both totals; re-approve re-deducts both.
4. The homepage / swap screen keep using `balance` and `ton_balance` (unchanged), so
   visible totals do not change. Only the withdrawal screen reads `eligible_ton`.

## New columns
- `profiles.eligible_mnx numeric NOT NULL DEFAULT 0`
- `profiles.eligible_ton numeric NOT NULL DEFAULT 0`

## Modified functions
- public.claim_mining(uuid, bigint)
- public.claim_daily_reward(uuid, bigint)
- public.process_spin(uuid, bigint)
- public.complete_task(uuid, uuid, bigint, uuid) and (uuid, uuid, bigint)
- public.credit_verified_deposit(uuid, text, text, numeric, text, bigint, uuid, text)
- public.swap_mnx_ton(uuid, bigint, text, numeric) and (uuid, bigint, text, numeric, numeric)
- public.purchase_plan(uuid, uuid, bigint)
- public.request_withdrawal(uuid, numeric, text, bigint)
- public.process_withdrawal_admin(uuid, text, text, text)

## Security
- All functions remain SECURITY DEFINER with search_path pinned to public.
- Ownership checks, execution grants, and RLS are unchanged.
- No new public grants; new columns inherit existing column privileges.

## Data safety
- No tables, existing columns, balances, or transaction records are dropped or
  rewritten. New columns default to 0 and are seeded from current balances once.
- The seed only runs for profiles whose eligible columns are still 0.
*/
-- ============================================================
-- 1. Add eligible balance columns
-- ============================================================
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'eligible_mnx'
  ) THEN
    ALTER TABLE profiles ADD COLUMN eligible_mnx numeric NOT NULL DEFAULT 0;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'eligible_ton'
  ) THEN
    ALTER TABLE profiles ADD COLUMN eligible_ton numeric NOT NULL DEFAULT 0;
  END IF;
END $$;

-- ============================================================
-- 2. Seed eligible balances from existing state (idempotent)
-- ============================================================
DO $$
DECLARE
  p RECORD;
  v_deposited_ton numeric;
  v_referral_bonus_ton numeric;
  v_ineligible_ton numeric;
  v_eligible_ton numeric;
BEGIN
  FOR p IN
    SELECT id, ton_balance, withdrawable_balance, eligible_mnx, eligible_ton
    FROM profiles
    WHERE eligible_mnx = 0 AND eligible_ton = 0
  LOOP
    SELECT COALESCE(SUM(amount), 0) INTO v_deposited_ton
    FROM transactions
    WHERE profile_id = p.id AND type = 'deposit' AND status = 'completed';

    SELECT COALESCE(SUM(amount), 0) INTO v_referral_bonus_ton
    FROM transactions
    WHERE profile_id = p.id AND type = 'referral' AND status = 'completed';

    v_ineligible_ton := LEAST(v_deposited_ton + v_referral_bonus_ton, p.ton_balance);
    v_eligible_ton := GREATEST(p.ton_balance - v_ineligible_ton, 0);

    UPDATE profiles
    SET eligible_mnx = GREATEST(p.withdrawable_balance, 0),
        eligible_ton = v_eligible_ton
    WHERE id = p.id;
  END LOOP;
END $$;

-- ============================================================
-- 3. claim_mining: earned MNX is eligible
-- ============================================================
CREATE OR REPLACE FUNCTION public.claim_mining(
  p_profile_id uuid,
  p_tg_id bigint
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_profile RECORD;
  v_plan RECORD;
  v_elapsed_hours numeric;
  v_earned numeric;
  v_now timestamptz := now();
BEGIN
  SELECT * INTO v_profile FROM profiles WHERE id = p_profile_id AND tg_id = p_tg_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  IF v_profile.wallet_address IS NULL THEN
    RETURN jsonb_build_object('error', 'WALLET_REQUIRED', 'message', 'Connect your TON wallet to start mining');
  END IF;

  SELECT * INTO v_plan FROM investment_plans WHERE id = v_profile.plan_id AND is_active = true;
  IF NOT FOUND THEN
    SELECT * INTO v_plan FROM investment_plans WHERE sort_order = 0 LIMIT 1;
  END IF;

  v_elapsed_hours := EXTRACT(EPOCH FROM (v_now - COALESCE(v_profile.last_mine_at, v_profile.created_at))) / 3600.0;
  IF v_elapsed_hours > 168 THEN
    v_elapsed_hours := 168;
  END IF;

  v_earned := v_plan.mining_rate * v_elapsed_hours;

  IF v_earned > 0 THEN
    UPDATE profiles
    SET balance = balance + v_earned,
        total_mined = total_mined + v_earned,
        withdrawable_balance = withdrawable_balance + v_earned,
        eligible_mnx = eligible_mnx + v_earned,
        last_mine_at = v_now
    WHERE id = p_profile_id;

    RETURN jsonb_build_object('success', true, 'earned', v_earned, 'rate', v_plan.mining_rate);
  END IF;

  RETURN jsonb_build_object('success', true, 'earned', 0, 'rate', v_plan.mining_rate);
END;
$function$;

-- ============================================================
-- 4. claim_daily_reward: earned MNX is eligible
-- ============================================================
CREATE OR REPLACE FUNCTION public.claim_daily_reward(
  p_profile_id uuid,
  p_tg_id bigint
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_profile RECORD;
  v_today date := (now() AT TIME ZONE 'Asia/Dhaka')::date;
  v_yesterday date := ((now() AT TIME ZONE 'Asia/Dhaka')::date - 1);
  v_streak int;
  v_reward numeric;
BEGIN
  SELECT * INTO v_profile
  FROM profiles
  WHERE id = p_profile_id AND tg_id = p_tg_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  IF v_profile.last_daily_claim = v_today THEN
    RETURN jsonb_build_object('error', 'Already claimed today');
  END IF;

  IF v_profile.last_daily_claim = v_yesterday AND v_profile.daily_streak < 7 THEN
    v_streak := v_profile.daily_streak + 1;
  ELSE
    v_streak := 1;
  END IF;

  v_reward := CASE v_streak
    WHEN 1 THEN 0.10
    WHEN 2 THEN 0.20
    WHEN 3 THEN 0.30
    WHEN 4 THEN 0.40
    WHEN 5 THEN 0.50
    WHEN 6 THEN 0.75
    ELSE 1.00
  END;

  UPDATE profiles
  SET balance = balance + v_reward,
      withdrawable_balance = withdrawable_balance + v_reward,
      eligible_mnx = eligible_mnx + v_reward,
      daily_streak = v_streak,
      last_daily_claim = v_today
  WHERE id = p_profile_id;

  INSERT INTO transactions (profile_id, type, amount, status, description)
  VALUES (p_profile_id, 'daily', v_reward, 'completed', 'Daily reward - Day ' || v_streak);

  RETURN jsonb_build_object('success', true, 'reward', v_reward, 'streak', v_streak, 'reward_day', v_streak);
END;
$function$;

-- ============================================================
-- 5. process_spin: earned MNX is eligible
-- ============================================================
CREATE OR REPLACE FUNCTION public.process_spin(
  p_profile_id uuid,
  p_tg_id bigint
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_profile RECORD;
  v_today date := CURRENT_DATE;
  v_prize RECORD;
  v_total_weight numeric := 0;
  v_roll numeric;
  v_cumulative numeric := 0;
  v_prize_index int := 0;
  v_bonus_count int := 0;
  v_use_bonus boolean := false;
  v_is_bonus boolean := false;
  v_access public.special_spin_access%ROWTYPE;
  v_config text := 'normal';
  v_prize_label text;
  v_grant public.bonus_spin_grants%ROWTYPE;
  v_grant_id uuid;
  v_selected_tiers int := 0;
BEGIN
  SELECT * INTO v_profile
  FROM public.profiles
  WHERE id = p_profile_id AND tg_id = p_tg_id
  FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'Profile not found'); END IF;

  PERFORM public.expire_bonus_spins(p_profile_id, p_tg_id);
  SELECT COALESCE(bonus_spins, 0) INTO v_bonus_count FROM public.profiles WHERE id = p_profile_id;
  IF v_profile.last_spin_at = v_today AND v_bonus_count <= 0 THEN RETURN jsonb_build_object('error', 'Already spun today'); END IF;

  IF v_profile.last_spin_at = v_today AND v_bonus_count > 0 THEN
    v_use_bonus := true;
    SELECT * INTO v_grant FROM public.bonus_spin_grants
    WHERE profile_id = p_profile_id AND status = 'claimed' AND remaining > 0
    AND (expires_at IS NULL OR expires_at > now())
    ORDER BY expires_at ASC NULLS LAST, claimed_at ASC
    LIMIT 1 FOR UPDATE;
    IF NOT FOUND THEN
      UPDATE public.profiles SET bonus_spins = 0 WHERE id = p_profile_id AND bonus_spins > 0;
      RETURN jsonb_build_object('error', 'Already spun today');
    END IF;
  END IF;

  SELECT * INTO v_access FROM public.special_spin_access WHERE profile_id = p_profile_id;
  IF FOUND AND v_access.enabled THEN
    v_selected_tiers := (CASE WHEN v_access.eligible_5 THEN 1 ELSE 0 END)
      + (CASE WHEN v_access.eligible_10 THEN 1 ELSE 0 END)
      + (CASE WHEN v_access.eligible_25 THEN 1 ELSE 0 END)
      + (CASE WHEN v_access.eligible_50 THEN 1 ELSE 0 END);
    IF v_selected_tiers > 0 THEN v_config := 'special_custom'; END IF;
  END IF;

  FOR v_prize IN
    SELECT *, ROW_NUMBER() OVER (ORDER BY prize_order) - 1 AS idx,
    CASE
      WHEN v_config = 'special_custom' AND prize_order = 6 AND v_access.eligible_5 THEN 1.0
      WHEN v_config = 'special_custom' AND prize_order = 7 AND v_access.eligible_10 THEN 1.0
      WHEN v_config = 'special_custom' AND prize_order = 8 AND v_access.eligible_25 THEN 1.0
      WHEN v_config = 'special_custom' AND prize_order = 9 AND v_access.eligible_50 THEN 1.0
      WHEN v_config = 'special_custom' THEN 0.0
      ELSE probability
    END AS effective_weight
    FROM public.spin_prizes WHERE is_active = true ORDER BY prize_order
  LOOP
    v_total_weight := v_total_weight + v_prize.effective_weight;
  END LOOP;

  IF v_total_weight <= 0 THEN RETURN jsonb_build_object('error', 'No prizes available'); END IF;
  v_roll := random() * v_total_weight;

  FOR v_prize IN
    SELECT *, ROW_NUMBER() OVER (ORDER BY prize_order) - 1 AS idx,
    CASE
      WHEN v_config = 'special_custom' AND prize_order = 6 AND v_access.eligible_5 THEN 1.0
      WHEN v_config = 'special_custom' AND prize_order = 7 AND v_access.eligible_10 THEN 1.0
      WHEN v_config = 'special_custom' AND prize_order = 8 AND v_access.eligible_25 THEN 1.0
      WHEN v_config = 'special_custom' AND prize_order = 9 AND v_access.eligible_50 THEN 1.0
      WHEN v_config = 'special_custom' THEN 0.0
      ELSE probability
    END AS effective_weight
    FROM public.spin_prizes WHERE is_active = true ORDER BY prize_order
  LOOP
    v_cumulative := v_cumulative + v_prize.effective_weight;
    IF v_roll < v_cumulative THEN v_prize_index := v_prize.idx; v_prize_label := v_prize.label; EXIT; END IF;
  END LOOP;

  IF v_prize.id IS NULL THEN
    SELECT *, ROW_NUMBER() OVER (ORDER BY prize_order) - 1 AS idx INTO v_prize
    FROM public.spin_prizes WHERE is_active = true ORDER BY prize_order DESC LIMIT 1;
    v_prize_index := v_prize.idx;
    v_prize_label := v_prize.label;
  END IF;

  IF v_use_bonus AND v_grant.id IS NOT NULL THEN
    v_grant_id := v_grant.id;
    v_is_bonus := true;
    UPDATE public.bonus_spin_grants SET remaining = remaining - 1, used_count = used_count + 1,
      status = CASE WHEN remaining - 1 = 0 THEN 'revoked' ELSE status END WHERE id = v_grant_id;
    INSERT INTO public.bonus_spin_grant_audit (grant_id, profile_id, action, amount, remaining_after, actor)
    VALUES (v_grant_id, p_profile_id, CASE WHEN v_grant.remaining - 1 = 0 THEN 'use_complete' ELSE 'use' END, 1, v_grant.remaining - 1, 'member');
    UPDATE public.profiles SET bonus_spins = GREATEST(bonus_spins - 1, 0) WHERE id = p_profile_id;
  ELSE
    UPDATE public.profiles SET last_spin_at = v_today, spin_count = spin_count + 1 WHERE id = p_profile_id;
  END IF;

  UPDATE public.profiles
  SET balance = balance + v_prize.prize_value,
      withdrawable_balance = withdrawable_balance + v_prize.prize_value,
      eligible_mnx = eligible_mnx + v_prize.prize_value
  WHERE id = p_profile_id;
  INSERT INTO public.transactions (profile_id, type, amount, status, description)
  VALUES (p_profile_id, 'spin', v_prize.prize_value, 'completed', 'Spin & Win reward');
  INSERT INTO public.spin_history (profile_id, prize_amount, spin_date, reward_status, probability_config, prize_label, is_bonus)
  VALUES (p_profile_id, v_prize.prize_value, v_today, 'credited', v_config, v_prize_label, v_is_bonus);

  RETURN jsonb_build_object('success', true, 'prize', v_prize.prize_value, 'index', v_prize_index, 'used_bonus', v_is_bonus);
END;
$function$;

-- ============================================================
-- 6. complete_task: earned MNX is eligible (both overloads)
-- ============================================================
CREATE OR REPLACE FUNCTION public.complete_task(
  p_profile_id uuid,
  p_task_id uuid,
  p_tg_id bigint,
  p_verification_token uuid DEFAULT NULL::uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_task public.tasks%ROWTYPE;
  v_token public.task_verification_tokens%ROWTYPE;
  v_qualified_referrals integer;
  v_completed_swaps integer;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = p_profile_id AND tg_id = p_tg_id
  ) THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  SELECT * INTO v_task
  FROM public.tasks
  WHERE id = p_task_id AND is_active = true
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Task not found');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.task_completions
    WHERE profile_id = p_profile_id AND task_id = p_task_id
  ) THEN
    RETURN jsonb_build_object('error', 'Already completed');
  END IF;

  IF v_task.verification_type = 'channel_join' THEN
    IF p_verification_token IS NULL THEN
      RETURN jsonb_build_object('error', 'Channel verification required');
    END IF;

    SELECT * INTO v_token
    FROM public.task_verification_tokens
    WHERE id = p_verification_token
    AND profile_id = p_profile_id
    AND task_id = p_task_id
    AND tg_id = p_tg_id
    AND used = false
    AND created_at > now() - interval '5 minutes'
    FOR UPDATE;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('error', 'Invalid or expired verification token');
    END IF;

    UPDATE public.task_verification_tokens
    SET used = true
    WHERE id = p_verification_token;
  ELSIF v_task.verification_type = 'first_deposit' THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.deposit_verifications
      WHERE profile_id = p_profile_id
      AND status = 'confirmed'
      AND credited = true
      AND amount > 0
    ) THEN
      RETURN jsonb_build_object('error', 'Complete and verify a deposit first');
    END IF;
  ELSIF v_task.verification_type = 'referral_deposit_count' THEN
    SELECT count(DISTINCT r.referred_id)::integer
    INTO v_qualified_referrals
    FROM public.referrals r
    INNER JOIN public.profiles referred_profile
    ON referred_profile.id = r.referred_id
    WHERE r.referrer_id = p_profile_id
    AND EXISTS (
      SELECT 1
      FROM public.deposit_verifications d
      WHERE d.profile_id = referred_profile.id
      AND d.status = 'confirmed'
      AND d.credited = true
      AND d.amount > 0
    );

    IF v_qualified_referrals < COALESCE(v_task.verification_requirement, 0) THEN
      RETURN jsonb_build_object(
        'error', format(
          'You need %s qualified referrals who complete a verified deposit',
          v_task.verification_requirement
        ),
        'qualified_referrals', v_qualified_referrals,
        'required_referrals', v_task.verification_requirement
      );
    END IF;
  ELSIF v_task.verification_type = 'swap_count' THEN
    SELECT count(*)::integer
    INTO v_completed_swaps
    FROM public.swap_transactions
    WHERE profile_id = p_profile_id
    AND status = 'completed';

    IF v_completed_swaps < COALESCE(v_task.verification_requirement, 0) THEN
      RETURN jsonb_build_object(
        'error', format(
          'Complete %s swaps to unlock this reward',
          v_task.verification_requirement
        ),
        'completed_swaps', v_completed_swaps,
        'required_swaps', v_task.verification_requirement
      );
    END IF;
  END IF;

  INSERT INTO public.task_completions (profile_id, task_id, verified_at)
  VALUES (
    p_profile_id,
    p_task_id,
    CASE WHEN v_task.verification_type IS NOT NULL THEN now() ELSE NULL END
  );

  UPDATE public.profiles
  SET balance = balance + v_task.reward,
      withdrawable_balance = withdrawable_balance + v_task.reward,
      eligible_mnx = eligible_mnx + v_task.reward
  WHERE id = p_profile_id;

  INSERT INTO public.transactions (profile_id, type, amount, status, description)
  VALUES (p_profile_id, 'task', v_task.reward, 'completed', 'Task: ' || v_task.title);

  RETURN jsonb_build_object('success', true, 'reward', v_task.reward);
EXCEPTION
  WHEN unique_violation THEN
    RETURN jsonb_build_object('error', 'Already completed');
END;
$function$;

CREATE OR REPLACE FUNCTION public.complete_task(
  p_profile_id uuid,
  p_task_id uuid,
  p_tg_id bigint
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  SELECT public.complete_task(p_profile_id, p_task_id, p_tg_id, NULL::uuid);
END;
$function$;

-- ============================================================
-- 7. credit_verified_deposit: deposits + referral-on-deposit bonuses are NOT eligible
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

        UPDATE public.profiles
        SET ton_balance = ton_balance + v_referral_bonus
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
-- 8. swap_mnx_ton: preserve eligibility through swaps (both overloads)
-- ============================================================
CREATE OR REPLACE FUNCTION public.swap_mnx_ton(
  p_profile_id uuid,
  p_tg_id bigint,
  p_direction text,
  p_amount_in numeric
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_profile RECORD;
  v_settings RECORD;
  v_rate numeric;
  v_fee numeric := 0.1;
  v_amount_out numeric;
  v_total_deduct_mnx numeric;
  v_eligible_used numeric;
  v_eligible_ton_out numeric;
  v_ineligible_ton_available numeric;
  v_eligible_ton_burned numeric;
BEGIN
  SELECT * INTO v_settings FROM swap_settings WHERE id = 1;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Swap settings not configured');
  END IF;
  v_rate := v_settings.mnx_to_ton_rate;

  SELECT * INTO v_profile FROM profiles WHERE id = p_profile_id AND tg_id = p_tg_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found or access denied');
  END IF;

  IF p_direction NOT IN ('mnx_to_ton', 'ton_to_mnx') THEN
    RETURN jsonb_build_object('error', 'Invalid swap direction');
  END IF;

  IF p_amount_in < 1 THEN
    RETURN jsonb_build_object('error', 'MINIMUM_AMOUNT', 'message', 'Minimum swap amount is 1');
  END IF;

  IF p_direction = 'mnx_to_ton' THEN
    v_total_deduct_mnx := p_amount_in + v_fee;

    IF v_profile.balance < v_total_deduct_mnx THEN
      RETURN jsonb_build_object('error', 'INSUFFICIENT_BALANCE', 'message', 'Insufficient MNX balance for swap and fee', 'balance', v_profile.balance);
    END IF;

    v_amount_out := p_amount_in * v_rate;
    v_eligible_used := LEAST(p_amount_in, v_profile.eligible_mnx);
    v_eligible_ton_out := v_eligible_used * v_rate;

    UPDATE profiles
    SET balance = balance - v_total_deduct_mnx,
        withdrawable_balance = withdrawable_balance - LEAST(v_total_deduct_mnx, withdrawable_balance),
        eligible_mnx = GREATEST(eligible_mnx - v_eligible_used, 0),
        ton_balance = ton_balance + v_amount_out,
        eligible_ton = eligible_ton + v_eligible_ton_out
    WHERE id = p_profile_id;

    INSERT INTO swap_transactions (profile_id, direction, amount_in, amount_out, fee, rate, status)
    VALUES (p_profile_id, p_direction, p_amount_in, v_amount_out, v_fee, v_rate, 'completed');
    INSERT INTO transactions (profile_id, type, amount, status, description, token)
    VALUES (p_profile_id, 'swap', -v_total_deduct_mnx, 'completed', 'Swap MNX->TON', 'MNX');

    RETURN jsonb_build_object('success', true, 'direction', p_direction, 'amount_in', p_amount_in, 'amount_out', v_amount_out, 'fee', v_fee, 'rate', v_rate, 'new_mnx_balance', v_profile.balance - v_total_deduct_mnx, 'new_ton_balance', v_profile.ton_balance + v_amount_out);
  END IF;

  IF v_profile.ton_balance < p_amount_in THEN
    RETURN jsonb_build_object('error', 'INSUFFICIENT_TON_BALANCE', 'message', 'Insufficient TON balance for swap', 'ton_balance', v_profile.ton_balance);
  END IF;

  v_amount_out := (p_amount_in / v_rate) - v_fee;

  IF v_amount_out <= 0 THEN
    RETURN jsonb_build_object('error', 'AMOUNT_TOO_SMALL', 'message', 'Swap amount too small after fee');
  END IF;

  v_ineligible_ton_available := v_profile.ton_balance - v_profile.eligible_ton;
  v_eligible_ton_burned := GREATEST(p_amount_in - v_ineligible_ton_available, 0);

  UPDATE profiles
  SET ton_balance = ton_balance - p_amount_in,
      eligible_ton = GREATEST(eligible_ton - v_eligible_ton_burned, 0),
      balance = balance + v_amount_out,
      withdrawable_balance = withdrawable_balance + v_amount_out
  WHERE id = p_profile_id;

  INSERT INTO swap_transactions (profile_id, direction, amount_in, amount_out, fee, rate, status)
  VALUES (p_profile_id, p_direction, p_amount_in, v_amount_out, v_fee, v_rate, 'completed');
  INSERT INTO transactions (profile_id, type, amount, status, description, token)
  VALUES (p_profile_id, 'swap', v_amount_out, 'completed', 'Swap TON->MNX', 'MNX');

  RETURN jsonb_build_object('success', true, 'direction', p_direction, 'amount_in', p_amount_in, 'amount_out', v_amount_out, 'fee', v_fee, 'rate', v_rate, 'new_mnx_balance', v_profile.balance + v_amount_out, 'new_ton_balance', v_profile.ton_balance - p_amount_in);
END;
$function$;

CREATE OR REPLACE FUNCTION public.swap_mnx_ton(
  p_profile_id uuid,
  p_tg_id bigint,
  p_direction text,
  p_amount_in numeric,
  p_ton_market_price numeric
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_profile RECORD;
  v_settings RECORD;
  v_rate numeric;
  v_fee_mnx numeric;
  v_fee_ton numeric;
  v_amount_out numeric;
  v_total_deduct_mnx numeric;
  v_total_deduct_ton numeric;
  v_eligible_used numeric;
  v_eligible_ton_out numeric;
  v_ineligible_ton_available numeric;
  v_eligible_ton_burned numeric;
BEGIN
  IF p_ton_market_price IS NULL OR p_ton_market_price <= 0 OR p_ton_market_price > 1000000 THEN
    RETURN jsonb_build_object('error', 'Live TON market price is invalid or unavailable');
  END IF;

  SELECT * INTO v_settings FROM swap_settings WHERE id = 1;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Swap settings not configured');
  END IF;

  v_rate := 1 / p_ton_market_price;
  v_fee_mnx := v_settings.swap_fee_mnx;
  v_fee_ton := v_settings.swap_fee_ton;

  SELECT * INTO v_profile FROM profiles WHERE id = p_profile_id AND tg_id = p_tg_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found or access denied');
  END IF;

  IF p_direction NOT IN ('mnx_to_ton', 'ton_to_mnx') THEN
    RETURN jsonb_build_object('error', 'Invalid swap direction');
  END IF;

  IF p_amount_in <= 0 THEN
    RETURN jsonb_build_object('error', 'Amount must be positive');
  END IF;

  IF p_direction = 'mnx_to_ton' THEN
    v_total_deduct_mnx := p_amount_in + v_fee_mnx;
    IF v_profile.balance < v_total_deduct_mnx THEN
      RETURN jsonb_build_object('error', 'INSUFFICIENT_BALANCE', 'message', 'Insufficient MNX balance for swap and fee', 'balance', v_profile.balance);
    END IF;

    v_amount_out := p_amount_in * v_rate;
    v_eligible_used := LEAST(p_amount_in, v_profile.eligible_mnx);
    v_eligible_ton_out := v_eligible_used * v_rate;

    UPDATE profiles
    SET balance = balance - v_total_deduct_mnx,
        withdrawable_balance = withdrawable_balance - LEAST(v_total_deduct_mnx, withdrawable_balance),
        eligible_mnx = GREATEST(eligible_mnx - v_eligible_used, 0),
        ton_balance = ton_balance + v_amount_out,
        eligible_ton = eligible_ton + v_eligible_ton_out
    WHERE id = p_profile_id;

    INSERT INTO swap_transactions (profile_id, direction, amount_in, amount_out, fee, rate, status)
    VALUES (p_profile_id, p_direction, p_amount_in, v_amount_out, v_fee_mnx, v_rate, 'completed');
    INSERT INTO transactions (profile_id, type, amount, status, description, token)
    VALUES (p_profile_id, 'swap', -v_total_deduct_mnx, 'completed', 'Swap MNX->TON', 'MNX');

    RETURN jsonb_build_object('success', true, 'direction', p_direction, 'amount_in', p_amount_in, 'amount_out', v_amount_out, 'fee', v_fee_mnx, 'fee_token', 'MNX', 'rate', v_rate, 'new_mnx_balance', v_profile.balance - v_total_deduct_mnx, 'new_ton_balance', v_profile.ton_balance + v_amount_out);
  END IF;

  v_total_deduct_ton := p_amount_in + v_fee_ton;
  IF v_profile.ton_balance < v_total_deduct_ton THEN
    RETURN jsonb_build_object('error', 'INSUFFICIENT_TON_BALANCE', 'message', 'Insufficient TON balance for swap and fee', 'ton_balance', v_profile.ton_balance);
  END IF;

  v_amount_out := p_amount_in / v_rate;
  IF v_amount_out <= 0 THEN
    RETURN jsonb_build_object('error', 'AMOUNT_TOO_SMALL', 'message', 'Swap amount too small after fee');
  END IF;

  v_ineligible_ton_available := v_profile.ton_balance - v_profile.eligible_ton;
  v_eligible_ton_burned := GREATEST(v_total_deduct_ton - v_ineligible_ton_available, 0);

  UPDATE profiles
  SET ton_balance = ton_balance - v_total_deduct_ton,
      eligible_ton = GREATEST(eligible_ton - v_eligible_ton_burned, 0),
      balance = balance + v_amount_out,
      withdrawable_balance = withdrawable_balance + v_amount_out
  WHERE id = p_profile_id;

  INSERT INTO swap_transactions (profile_id, direction, amount_in, amount_out, fee, rate, status)
  VALUES (p_profile_id, p_direction, p_amount_in, v_amount_out, v_fee_ton, v_rate, 'completed');
  INSERT INTO transactions (profile_id, type, amount, status, description, token)
  VALUES (p_profile_id, 'swap', v_amount_out, 'completed', 'Swap TON->MNX', 'MNX');

  RETURN jsonb_build_object('success', true, 'direction', p_direction, 'amount_in', p_amount_in, 'amount_out', v_amount_out, 'fee', v_fee_ton, 'fee_token', 'TON', 'rate', v_rate, 'new_mnx_balance', v_profile.balance + v_amount_out, 'new_ton_balance', v_profile.ton_balance - v_total_deduct_ton);
END;
$function$;

-- ============================================================
-- 9. purchase_plan: spend ineligible TON first, then eligible TON
-- ============================================================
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

  IF v_price > 0 THEN
    v_ineligible_ton_available := v_profile.ton_balance - v_profile.eligible_ton;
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

  INSERT INTO public.user_plans (profile_id, plan_id, amount_paid, mining_rate, is_active)
  VALUES (p_profile_id, p_plan_id, v_price, v_plan.mining_rate, true);

  INSERT INTO public.transactions (profile_id, type, amount, status, description)
  VALUES (p_profile_id, 'plan', -v_price, 'completed', 'Plan purchase: ' || v_plan.name);

  RETURN jsonb_build_object('success', true, 'plan', v_plan.name);
END;
$function$;

-- ============================================================
-- 10. request_withdrawal: validate against eligible_ton, deduct both totals
-- ============================================================
CREATE OR REPLACE FUNCTION public.request_withdrawal(
  p_profile_id uuid,
  p_amount numeric,
  p_wallet text,
  p_tg_id bigint
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_profile RECORD;
  v_today date := CURRENT_DATE;
  v_today_count int;
  v_request_id uuid;
BEGIN
  SELECT * INTO v_profile
  FROM profiles
  WHERE id = p_profile_id AND tg_id = p_tg_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  IF v_profile.verified_deposit = false OR v_profile.total_deposited = 0 THEN
    RETURN jsonb_build_object('error', 'FREE_MEMBER_BLOCKED');
  END IF;

  IF p_amount <= 0 THEN
    RETURN jsonb_build_object('error', 'Amount must be positive');
  END IF;

  IF p_amount > v_profile.eligible_ton THEN
    RETURN jsonb_build_object('error', 'Amount exceeds withdrawable balance', 'withdrawable', v_profile.eligible_ton);
  END IF;

  SELECT COUNT(*) INTO v_today_count
  FROM withdrawal_requests
  WHERE profile_id = p_profile_id
    AND created_at::date = v_today
    AND status <> 'rejected';

  IF v_today_count >= 1 THEN
    RETURN jsonb_build_object('error', 'You can only make one withdrawal request per day');
  END IF;

  INSERT INTO withdrawal_requests (profile_id, amount, wallet_address, token, status)
  VALUES (p_profile_id, p_amount, p_wallet, 'TON', 'pending')
  RETURNING id INTO v_request_id;

  UPDATE profiles
  SET ton_balance = ton_balance - p_amount,
      eligible_ton = eligible_ton - p_amount
  WHERE id = p_profile_id;

  INSERT INTO transactions (profile_id, type, amount, status, description)
  VALUES (p_profile_id, 'withdraw', -p_amount, 'pending', 'Withdrawal request');

  RETURN jsonb_build_object('success', true, 'request_id', v_request_id);
END;
$function$;

-- ============================================================
-- 11. process_withdrawal_admin: keep eligible_ton in sync on reject / re-approve
-- ============================================================
CREATE OR REPLACE FUNCTION public.process_withdrawal_admin(
  p_request_id uuid,
  p_action text,
  p_admin_note text DEFAULT NULL::text,
  p_tx_hash text DEFAULT NULL::text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_request RECORD;
  v_profile RECORD;
  v_amount_text text;
  v_hash text;
  v_tg_msg_id bigint;
BEGIN
  SELECT * INTO v_request FROM withdrawal_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'Withdrawal request not found'); END IF;

  IF p_action = 'undo_paid' THEN
    IF v_request.status != 'paid' THEN RETURN jsonb_build_object('error', 'Only paid requests can be undone', 'status', v_request.status); END IF;
    UPDATE withdrawal_requests
    SET status = 'approved', tx_hash = NULL, admin_note = COALESCE(NULLIF(btrim(p_admin_note), ''), admin_note), processed_at = now()
    WHERE id = p_request_id;
    UPDATE transactions
    SET status = 'pending', tx_hash = NULL, admin_note = COALESCE(NULLIF(btrim(p_admin_note), ''), admin_note)
    WHERE profile_id = v_request.profile_id AND type = 'withdraw' AND amount = -v_request.amount AND status = 'paid';
    UPDATE notifications
    SET title = 'Withdrawal Payment Reverted', message = 'Your withdrawal payment is being reviewed again. We will notify you after it is processed.', type = 'info'
    WHERE event_key = 'withdrawal:' || p_request_id::text || ':paid';
    RETURN jsonb_build_object('success', true, 'status', 'approved');
  END IF;

  IF p_action = 'correct_hash' THEN
    IF v_request.status != 'paid' THEN RETURN jsonb_build_object('error', 'Only paid requests can have their transaction hash corrected', 'status', v_request.status); END IF;
    v_hash := NULLIF(btrim(p_tx_hash), '');
    IF v_hash IS NULL THEN RETURN jsonb_build_object('error', 'Transaction hash required when correcting a paid withdrawal'); END IF;
    UPDATE withdrawal_requests SET tx_hash = v_hash, admin_note = COALESCE(NULLIF(btrim(p_admin_note), ''), admin_note), processed_at = now() WHERE id = p_request_id;
    UPDATE transactions SET tx_hash = v_hash, admin_note = COALESCE(NULLIF(btrim(p_admin_note), ''), admin_note)
    WHERE profile_id = v_request.profile_id AND type = 'withdraw' AND amount = -v_request.amount AND status = 'paid';
    RETURN jsonb_build_object('success', true, 'status', 'paid');
  END IF;

  IF v_request.status != 'pending' AND v_request.status != 'approved' AND v_request.status != 'rejected' THEN
    RETURN jsonb_build_object('error', 'Request already processed', 'status', v_request.status);
  END IF;

  IF p_action = 'approve' THEN
    IF v_request.status = 'rejected' THEN
      SELECT * INTO v_profile FROM profiles WHERE id = v_request.profile_id FOR UPDATE;
      IF v_profile.eligible_ton < v_request.amount THEN
        RETURN jsonb_build_object('error', 'User has insufficient eligible TON balance to re-approve', 'eligible_ton', v_profile.eligible_ton);
      END IF;
      UPDATE profiles
      SET ton_balance = ton_balance - v_request.amount,
          eligible_ton = eligible_ton - v_request.amount
      WHERE id = v_request.profile_id;
      UPDATE transactions SET status = 'pending', admin_note = NULL
      WHERE profile_id = v_request.profile_id AND type = 'withdraw' AND amount = -v_request.amount AND status = 'rejected';
      SELECT telegram_message_id INTO v_tg_msg_id
      FROM withdrawal_telegram_deliveries
      WHERE event_key = 'withdrawal:' || p_request_id::text || ':reject';
      DELETE FROM notifications WHERE event_key = 'withdrawal:' || p_request_id::text || ':rejected';
      DELETE FROM withdrawal_telegram_deliveries WHERE event_key = 'withdrawal:' || p_request_id::text || ':reject';
    END IF;
    UPDATE withdrawal_requests SET status = 'approved', admin_note = p_admin_note, processed_at = now() WHERE id = p_request_id;
    v_amount_text := to_char(v_request.amount, 'FM999999990.000000');
    INSERT INTO notifications (profile_id, title, message, type, event_key, withdrawal_request_id)
    VALUES (
      v_request.profile_id,
      'Withdrawal Request Approved',
      'Your withdrawal request for ' || v_amount_text || ' TON has been approved and is being prepared for payment.',
      'info', 'withdrawal:' || p_request_id::text || ':approved', p_request_id
    )
    ON CONFLICT (event_key) WHERE event_key IS NOT NULL DO UPDATE
    SET profile_id = EXCLUDED.profile_id, title = EXCLUDED.title, message = EXCLUDED.message, type = EXCLUDED.type,
    withdrawal_request_id = EXCLUDED.withdrawal_request_id, read_at = NULL, recalled_at = NULL, created_at = now();
    RETURN jsonb_build_object('success', true, 'status', 'approved', 'telegram_message_id', v_tg_msg_id);

  ELSIF p_action = 'reject' THEN
    SELECT * INTO v_profile FROM profiles WHERE id = v_request.profile_id FOR UPDATE;
    SELECT telegram_message_id INTO v_tg_msg_id
    FROM withdrawal_telegram_deliveries
    WHERE event_key = 'withdrawal:' || p_request_id::text || ':approved';
    DELETE FROM withdrawal_telegram_deliveries
    WHERE event_key = 'withdrawal:' || p_request_id::text || ':approved';
    DELETE FROM notifications
    WHERE event_key = 'withdrawal:' || p_request_id::text || ':approved';
    IF v_request.status != 'rejected' THEN
      UPDATE profiles
      SET ton_balance = ton_balance + v_request.amount,
          eligible_ton = eligible_ton + v_request.amount
      WHERE id = v_request.profile_id;
      UPDATE transactions SET status = 'rejected', admin_note = p_admin_note
      WHERE profile_id = v_request.profile_id AND type = 'withdraw' AND amount = -v_request.amount AND status = 'pending';
    END IF;
    UPDATE withdrawal_requests SET status = 'rejected', admin_note = p_admin_note, processed_at = now() WHERE id = p_request_id;
    v_amount_text := to_char(v_request.amount, 'FM999999990.000000');
    INSERT INTO notifications (profile_id, title, message, type, event_key, withdrawal_request_id)
    VALUES (
      v_request.profile_id,
      'Withdrawal Request Declined',
      'Your withdrawal request for ' || v_amount_text || ' TON was declined after review. Contact Mintrix Support if you need assistance.',
      'info', 'withdrawal:' || p_request_id::text || ':rejected', p_request_id
    )
    ON CONFLICT (event_key) WHERE event_key IS NOT NULL DO UPDATE
    SET profile_id = EXCLUDED.profile_id, title = EXCLUDED.title, message = EXCLUDED.message, type = EXCLUDED.type,
    withdrawal_request_id = EXCLUDED.withdrawal_request_id, read_at = NULL, recalled_at = NULL, created_at = now();
    RETURN jsonb_build_object('success', true, 'status', 'rejected', 'approved_telegram_message_id', v_tg_msg_id);

  ELSIF p_action = 'paid' THEN
    v_hash := NULLIF(btrim(p_tx_hash), '');
    IF v_hash IS NULL THEN RETURN jsonb_build_object('error', 'Transaction hash required when marking as paid'); END IF;
    UPDATE withdrawal_requests SET status = 'paid', admin_note = p_admin_note, tx_hash = v_hash, processed_at = now() WHERE id = p_request_id;
    UPDATE transactions SET status = 'paid', tx_hash = v_hash, admin_note = p_admin_note
    WHERE profile_id = v_request.profile_id AND type = 'withdraw' AND amount = -v_request.amount AND status = 'pending';
    v_amount_text := to_char(v_request.amount, 'FM999999990.000000');
    INSERT INTO notifications (profile_id, title, message, type, event_key, withdrawal_request_id)
    VALUES (v_request.profile_id, 'Withdrawal Payment Successful', 'Your withdrawal payment has been sent. Check your wallet for the transaction details.', 'success', 'withdrawal:' || p_request_id::text || ':paid', p_request_id)
    ON CONFLICT (event_key) WHERE event_key IS NOT NULL DO UPDATE
    SET title = EXCLUDED.title, message = EXCLUDED.message, type = EXCLUDED.type, withdrawal_request_id = EXCLUDED.withdrawal_request_id, recalled_at = NULL, read_at = NULL, created_at = now();
    RETURN jsonb_build_object('success', true, 'status', 'paid');
  END IF;

  RETURN jsonb_build_object('error', 'Invalid action. Use approve, reject, paid, undo_paid, or correct_hash.');
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.process_withdrawal_admin(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.process_withdrawal_admin(uuid, text, text, text) TO authenticated, service_role;
