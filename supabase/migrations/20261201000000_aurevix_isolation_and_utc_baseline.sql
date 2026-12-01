/*
# AUREVIX Infrastructure Isolation, UTC Standardization, and Security Baseline

1. Deposit settings & monitor hardening
- Restrict `deposit_settings` column-level `SELECT` privileges for `anon` and `authenticated`
  to `(id, ton_receiving_address, updated_at, updated_by)` so `monitor_key_hash` is never
  readable from browser clients.
- Clear any legacy Mintrix TON deposit address back to `REPLACE_WITH_AUREVIX_TON_ADDRESS`.
- Clear any leaked legacy `monitor_key_hash` matching the old Mintrix seed so environments
  upgrading in-place must generate a new secret hash.

2. Free Plan daily accrual alignment
- Update `Free Plan` in `investment_plans` to `0.002083333` AVX/hour (`0.05 AVX/day`),
  keeping `price = 0` and `daily_roi = 5.0`.

3. Legacy Mintrix task isolation
- Deactivate and scrub legacy Mintrix bot/channel task links and numeric channel IDs so
  AUREVIX never routes users to Mintrix infrastructure.

4. UTC reset standardization & user-facing AUREVIX / AVX copy
- `claim_daily_reward`: standardize `v_today` and `v_yesterday` to `UTC`.
- `process_spin`: standardize `v_today` to `UTC`.
- `request_withdrawal`: standardize daily limit check (`v_today` and `created_at`) to `UTC`
  and replace Mintrix signature with `— AUREVIX Team`.
- `process_withdrawal_admin`: replace Mintrix Support text with `AUREVIX Support`.
- `swap_mnx_ton` (both overloads): replace user-facing MNX copy with AVX while preserving
  existing DB column names, RPC names, swap direction keys, and financial formulas.

5. Provisioning Note (run manually in Supabase SQL Editor after deploying AUREVIX functions)
-- SELECT vault.create_secret('https://<AUREVIX_PROJECT_REF>.supabase.co/functions/v1/process-pending-deposits', 'aurevix_deposit_monitor_url');
-- SELECT vault.create_secret('<NEW_RANDOM_DEPOSIT_MONITOR_SECRET>', 'aurevix_deposit_monitor_key');
-- UPDATE public.deposit_settings
--   SET ton_receiving_address = '<YOUR_AUREVIX_TON_ADDRESS>',
--       monitor_key_hash = encode(extensions.digest('<NEW_RANDOM_DEPOSIT_MONITOR_SECRET>', 'sha256'), 'hex'),
--       updated_at = now(),
--       updated_by = 'aurevix-setup'
--   WHERE id = 1;
*/

-- 1. Deposit settings column isolation & legacy cleanup
REVOKE ALL ON public.deposit_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT (id, ton_receiving_address, updated_at, updated_by) ON public.deposit_settings TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.deposit_settings TO service_role;

UPDATE public.deposit_settings
SET ton_receiving_address = 'REPLACE_WITH_AUREVIX_TON_ADDRESS',
    updated_at = now(),
    updated_by = 'aurevix-isolation'
WHERE id = 1
  AND ton_receiving_address = 'UQC7glmir0F6g6CTttN3SrPpHLmY6bP3VBY0JqtiRpeZYB0E';

UPDATE public.deposit_settings
SET monitor_key_hash = NULL
WHERE id = 1
  AND monitor_key_hash = 'efc7d4a31c58dda19b4fc0f295a848388a11257f9a6c4edb8eb6a10dfe2a683d';

-- 2. Free Plan accrual: 0.05 AVX per day (0.002083333 / hr)
UPDATE public.investment_plans
SET mining_rate = 0.002083333,
    price = 0,
    daily_roi = 5.0
WHERE name = 'Free Plan';

-- 3. Deactivate and scrub legacy Mintrix tasks / channels / handles
UPDATE public.tasks
SET is_active = false,
    verification_channel_id = NULL,
    verification_channel_username = NULL,
    action_url = NULL
WHERE verification_channel_id IN ('-1003940059021', '-1004404231326')
   OR verification_channel_username ILIKE '%Mintrix%'
   OR action_url ILIKE '%Mintrix%';

UPDATE public.tasks
SET description = replace(description, 'Mintrix', 'AUREVIX'),
    title = replace(title, 'Mintrix', 'AUREVIX')
WHERE title ILIKE '%Mintrix%'
   OR description ILIKE '%Mintrix%';

-- 4. claim_daily_reward (UTC reset)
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
  v_today date := (now() AT TIME ZONE 'UTC')::date;
  v_yesterday date := ((now() AT TIME ZONE 'UTC')::date - 1);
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

-- 5. process_spin (UTC reset)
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
  v_today date := (now() AT TIME ZONE 'UTC')::date;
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

-- 6. request_withdrawal (UTC daily limit + AUREVIX signature)
CREATE OR REPLACE FUNCTION public.request_withdrawal(p_profile_id uuid, p_amount numeric, p_wallet text, p_tg_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_profile RECORD;
  v_today date := (now() AT TIME ZONE 'UTC')::date;
  v_today_count int;
  v_request_id uuid;
  v_wallet text := btrim(COALESCE(p_wallet, ''));
  v_global_free_withdrawal_enabled boolean;
  v_min_withdrawal numeric;
BEGIN
  SELECT * INTO v_profile FROM profiles WHERE id = p_profile_id AND tg_id = p_tg_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'Profile not found'); END IF;

  SELECT ws.free_withdrawal_enabled, ws.minimum_withdrawal_ton
  INTO v_global_free_withdrawal_enabled, v_min_withdrawal
  FROM withdrawal_settings ws
  WHERE ws.id = 1;

  IF NOT FOUND OR v_min_withdrawal IS NULL OR v_min_withdrawal <= 0 THEN
    RAISE EXCEPTION 'Withdrawal settings unavailable';
  END IF;

  IF COALESCE(v_profile.free_withdrawal_override, COALESCE(v_global_free_withdrawal_enabled, false)) IS NOT TRUE
  OR COALESCE(v_global_free_withdrawal_enabled, false) IS NOT TRUE THEN
    IF v_profile.verified_deposit = false OR v_profile.total_deposited = 0 THEN
      RETURN jsonb_build_object('error', 'FREE_MEMBER_BLOCKED');
    END IF;
  END IF;

  IF p_amount <= 0 THEN RETURN jsonb_build_object('error', 'Amount must be positive'); END IF;
  IF p_amount < v_min_withdrawal THEN RETURN jsonb_build_object('error', 'MINIMUM_WITHDRAWAL', 'min', v_min_withdrawal); END IF;
  IF v_wallet = '' THEN RETURN jsonb_build_object('error', 'Wallet address required'); END IF;
  IF v_profile.wallet_address IS NULL OR v_wallet <> v_profile.wallet_address THEN RETURN jsonb_build_object('error', 'Wallet address must match your connected wallet'); END IF;
  IF p_amount > v_profile.ton_balance OR p_amount > v_profile.eligible_ton THEN RETURN jsonb_build_object('error', 'Amount exceeds withdrawable balance', 'withdrawable', LEAST(v_profile.ton_balance, v_profile.eligible_ton)); END IF;

  SELECT COUNT(*) INTO v_today_count
  FROM withdrawal_requests
  WHERE profile_id = p_profile_id
    AND (created_at AT TIME ZONE 'UTC')::date = v_today
    AND status <> 'rejected';
  IF v_today_count >= 1 THEN RETURN jsonb_build_object('error', 'You can only make one withdrawal request per day'); END IF;

  INSERT INTO withdrawal_requests (profile_id, amount, wallet_address, token, status) VALUES (p_profile_id, p_amount, v_wallet, 'TON', 'pending') RETURNING id INTO v_request_id;
  UPDATE profiles SET ton_balance = ton_balance - p_amount, eligible_ton = eligible_ton - p_amount WHERE id = p_profile_id;
  INSERT INTO transactions (profile_id, type, amount, status, description) VALUES (p_profile_id, 'withdraw', -p_amount, 'pending', 'Withdrawal request');
  INSERT INTO notifications (profile_id, title, message, type, event_key, withdrawal_request_id, delivery_channel)
  VALUES (p_profile_id, '📥 Withdrawal Request Received', 'Your withdrawal request has been submitted successfully and is awaiting review by our team.' || E'\n\n' || '⏳ Your withdrawal is expected to be processed within 24 hours.' || E'\n\n' || '📩 We''ll notify you once your payment has been sent.' || E'\n' || '— AUREVIX Team', 'withdrawal', 'withdrawal:' || v_request_id::text || ':received', v_request_id, 'both')
  ON CONFLICT (event_key) WHERE event_key IS NOT NULL DO NOTHING;
  RETURN jsonb_build_object('success', true, 'request_id', v_request_id);
END;
$$;

REVOKE ALL ON FUNCTION public.request_withdrawal(uuid, numeric, text, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.request_withdrawal(uuid, numeric, text, bigint) TO service_role;

-- 7. process_withdrawal_admin (AUREVIX Support copy)
CREATE OR REPLACE FUNCTION public.process_withdrawal_admin(
  p_request_id uuid,
  p_action text,
  p_admin_note text DEFAULT NULL,
  p_tx_hash text DEFAULT NULL
)
RETURNS jsonb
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
  SELECT * INTO v_request
  FROM withdrawal_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Withdrawal request not found');
  END IF;

  IF p_action = 'undo_paid' THEN
    IF v_request.status != 'paid' THEN
      RETURN jsonb_build_object('error', 'Only paid requests can be undone', 'status', v_request.status);
    END IF;
    UPDATE withdrawal_requests
    SET status = 'approved', tx_hash = NULL,
        admin_note = COALESCE(NULLIF(btrim(p_admin_note), ''), admin_note),
        processed_at = now()
    WHERE id = p_request_id;
    UPDATE transactions
    SET status = 'pending', tx_hash = NULL,
        admin_note = COALESCE(NULLIF(btrim(p_admin_note), ''), admin_note)
    WHERE profile_id = v_request.profile_id
      AND type = 'withdraw'
      AND amount = -v_request.amount
      AND status = 'paid';
    UPDATE notifications
    SET title = 'Withdrawal Payment Reverted',
        message = 'Your withdrawal payment is being reviewed again. We will notify you after it is processed.',
        type = 'info'
    WHERE event_key = 'withdrawal:' || p_request_id::text || ':paid';
    RETURN jsonb_build_object('success', true, 'status', 'approved');
  END IF;

  IF p_action = 'correct_hash' THEN
    IF v_request.status != 'paid' THEN
      RETURN jsonb_build_object('error', 'Only paid requests can have their transaction hash corrected', 'status', v_request.status);
    END IF;
    v_hash := NULLIF(btrim(p_tx_hash), '');
    IF v_hash IS NULL THEN
      RETURN jsonb_build_object('error', 'Transaction hash required when correcting a paid withdrawal');
    END IF;
    UPDATE withdrawal_requests
    SET tx_hash = v_hash,
        admin_note = COALESCE(NULLIF(btrim(p_admin_note), ''), admin_note),
        processed_at = now()
    WHERE id = p_request_id;
    UPDATE transactions
    SET tx_hash = v_hash,
        admin_note = COALESCE(NULLIF(btrim(p_admin_note), ''), admin_note)
    WHERE profile_id = v_request.profile_id
      AND type = 'withdraw'
      AND amount = -v_request.amount
      AND status = 'paid';
    RETURN jsonb_build_object('success', true, 'status', 'paid');
  END IF;

  IF v_request.status != 'pending' AND v_request.status != 'approved' AND v_request.status != 'rejected' THEN
    RETURN jsonb_build_object('error', 'Request already processed', 'status', v_request.status);
  END IF;

  IF p_action = 'approve' THEN
    IF v_request.status = 'rejected' THEN
      SELECT * INTO v_profile
      FROM profiles
      WHERE id = v_request.profile_id
      FOR UPDATE;
      IF v_profile.eligible_ton < v_request.amount THEN
        RETURN jsonb_build_object('error', 'User has insufficient eligible TON balance to re-approve', 'eligible_ton', v_profile.eligible_ton);
      END IF;
      UPDATE profiles
      SET ton_balance = ton_balance - v_request.amount,
          eligible_ton = eligible_ton - v_request.amount
      WHERE id = v_request.profile_id;
      UPDATE transactions
      SET status = 'pending', admin_note = NULL
      WHERE profile_id = v_request.profile_id
        AND type = 'withdraw'
        AND amount = -v_request.amount
        AND status = 'rejected';
      SELECT telegram_message_id INTO v_tg_msg_id
      FROM withdrawal_telegram_deliveries
      WHERE event_key = 'withdrawal:' || p_request_id::text || ':reject';
      DELETE FROM notifications
      WHERE event_key = 'withdrawal:' || p_request_id::text || ':rejected';
      DELETE FROM withdrawal_telegram_deliveries
      WHERE event_key = 'withdrawal:' || p_request_id::text || ':reject';
    END IF;
    UPDATE withdrawal_requests
    SET status = 'approved', admin_note = p_admin_note, processed_at = now()
    WHERE id = p_request_id;
    DELETE FROM notifications
    WHERE event_key = 'withdrawal:' || p_request_id::text || ':received';
    v_amount_text := to_char(v_request.amount, 'FM999999990.000000');
    INSERT INTO notifications (profile_id, title, message, type, event_key, withdrawal_request_id)
    VALUES (
      v_request.profile_id,
      'Withdrawal Request Approved',
      'Your withdrawal request for ' || v_amount_text || ' TON has been approved and is being prepared for payment.',
      'info', 'withdrawal:' || p_request_id::text || ':approved', p_request_id
    )
    ON CONFLICT (event_key) WHERE event_key IS NOT NULL DO UPDATE
    SET profile_id = EXCLUDED.profile_id, title = EXCLUDED.title, message = EXCLUDED.message,
        type = EXCLUDED.type, withdrawal_request_id = EXCLUDED.withdrawal_request_id,
        read_at = NULL, recalled_at = NULL, created_at = now();
    RETURN jsonb_build_object('success', true, 'status', 'approved', 'telegram_message_id', v_tg_msg_id);

  ELSIF p_action = 'reject' THEN
    SELECT * INTO v_profile
    FROM profiles
    WHERE id = v_request.profile_id
    FOR UPDATE;
    SELECT telegram_message_id INTO v_tg_msg_id
    FROM withdrawal_telegram_deliveries
    WHERE event_key = 'withdrawal:' || p_request_id::text || ':approved';
    DELETE FROM withdrawal_telegram_deliveries
    WHERE event_key = 'withdrawal:' || p_request_id::text || ':approved';
    DELETE FROM notifications
    WHERE event_key IN (
      'withdrawal:' || p_request_id::text || ':received',
      'withdrawal:' || p_request_id::text || ':approved'
    );
    IF v_request.status != 'rejected' THEN
      UPDATE profiles
      SET ton_balance = ton_balance + v_request.amount,
          eligible_ton = eligible_ton + v_request.amount
      WHERE id = v_request.profile_id;
      UPDATE transactions
      SET status = 'rejected', admin_note = p_admin_note
      WHERE profile_id = v_request.profile_id
        AND type = 'withdraw'
        AND amount = -v_request.amount
        AND status = 'pending';
    END IF;
    UPDATE withdrawal_requests
    SET status = 'rejected', admin_note = p_admin_note, processed_at = now()
    WHERE id = p_request_id;
    v_amount_text := to_char(v_request.amount, 'FM999999990.000000');
    INSERT INTO notifications (profile_id, title, message, type, event_key, withdrawal_request_id)
    VALUES (
      v_request.profile_id,
      'Withdrawal Request Declined',
      'Your withdrawal request for ' || v_amount_text || ' TON was declined after review. Contact AUREVIX Support if you need assistance.',
      'info', 'withdrawal:' || p_request_id::text || ':rejected', p_request_id
    )
    ON CONFLICT (event_key) WHERE event_key IS NOT NULL DO UPDATE
    SET profile_id = EXCLUDED.profile_id, title = EXCLUDED.title, message = EXCLUDED.message,
        type = EXCLUDED.type, withdrawal_request_id = EXCLUDED.withdrawal_request_id,
        read_at = NULL, recalled_at = NULL, created_at = now();
    RETURN jsonb_build_object('success', true, 'status', 'rejected', 'approved_telegram_message_id', v_tg_msg_id);

  ELSIF p_action = 'paid' THEN
    v_hash := NULLIF(btrim(p_tx_hash), '');
    IF v_hash IS NULL THEN
      RETURN jsonb_build_object('error', 'Transaction hash required when marking as paid');
    END IF;
    UPDATE withdrawal_requests
    SET status = 'paid', admin_note = p_admin_note, tx_hash = v_hash, processed_at = now()
    WHERE id = p_request_id;
    UPDATE transactions
    SET status = 'paid', tx_hash = v_hash, admin_note = p_admin_note
    WHERE profile_id = v_request.profile_id
      AND type = 'withdraw'
      AND amount = -v_request.amount
      AND status = 'pending';
    DELETE FROM notifications
    WHERE event_key IN (
      'withdrawal:' || p_request_id::text || ':received',
      'withdrawal:' || p_request_id::text || ':approved'
    );
    v_amount_text := to_char(v_request.amount, 'FM999999990.000000');
    INSERT INTO notifications (profile_id, title, message, type, event_key, withdrawal_request_id)
    VALUES (
      v_request.profile_id,
      'Withdrawal Payment Successful',
      'Your withdrawal payment has been sent. Check your wallet for the transaction details.',
      'success', 'withdrawal:' || p_request_id::text || ':paid', p_request_id
    )
    ON CONFLICT (event_key) WHERE event_key IS NOT NULL DO UPDATE
    SET title = EXCLUDED.title, message = EXCLUDED.message, type = EXCLUDED.type,
        withdrawal_request_id = EXCLUDED.withdrawal_request_id, recalled_at = NULL,
        read_at = NULL, created_at = now();
    RETURN jsonb_build_object('success', true, 'status', 'paid');
  END IF;

  RETURN jsonb_build_object('error', 'Invalid action. Use approve, reject, paid, undo_paid, or correct_hash.');
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.process_withdrawal_admin(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.process_withdrawal_admin(uuid, text, text, text) TO authenticated, service_role;

-- 8. swap_mnx_ton overloads (preserve RPC/column names; update user-facing AVX display labels)
CREATE OR REPLACE FUNCTION public.swap_mnx_ton(p_profile_id uuid, p_tg_id bigint, p_direction text, p_amount_in numeric)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_profile RECORD;
  v_settings RECORD;
  v_rate numeric;
  v_fee numeric := 0.1;
  v_amount_out numeric;
  v_total_deduct_mnx numeric;
  v_ineligible_mnx_available numeric;
  v_eligible_used numeric;
  v_eligible_principal_used numeric;
  v_ineligible_ton_available numeric;
  v_eligible_ton_burned numeric;
  v_eligible_ton_principal numeric;
  v_eligible_mnx_out numeric;
BEGIN
  SELECT * INTO v_settings FROM swap_settings WHERE id = 1;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'Swap settings not configured'); END IF;
  v_rate := v_settings.mnx_to_ton_rate;
  SELECT * INTO v_profile FROM profiles WHERE id = p_profile_id AND tg_id = p_tg_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'Profile not found or access denied'); END IF;
  IF p_direction NOT IN ('mnx_to_ton', 'ton_to_mnx') THEN RETURN jsonb_build_object('error', 'Invalid swap direction'); END IF;
  IF p_amount_in < 1 THEN RETURN jsonb_build_object('error', 'MINIMUM_AMOUNT', 'message', 'Minimum swap amount is 1'); END IF;

  IF p_direction = 'mnx_to_ton' THEN
    v_total_deduct_mnx := p_amount_in + v_fee;
    IF v_profile.balance < v_total_deduct_mnx THEN RETURN jsonb_build_object('error', 'INSUFFICIENT_BALANCE', 'message', 'Insufficient AVX balance for swap and fee', 'balance', v_profile.balance); END IF;
    v_amount_out := p_amount_in * v_rate;
    v_ineligible_mnx_available := GREATEST(v_profile.balance - v_profile.eligible_mnx, 0);
    v_eligible_used := LEAST(GREATEST(v_total_deduct_mnx - v_ineligible_mnx_available, 0), v_profile.eligible_mnx);
    v_eligible_principal_used := LEAST(GREATEST(p_amount_in - GREATEST(v_ineligible_mnx_available - v_fee, 0), 0), v_eligible_used);
    v_eligible_ton_principal := v_eligible_principal_used * v_rate;
    UPDATE profiles SET balance = balance - v_total_deduct_mnx, withdrawable_balance = GREATEST(withdrawable_balance - v_eligible_used, 0), eligible_mnx = GREATEST(eligible_mnx - v_eligible_used, 0), ton_balance = ton_balance + v_amount_out, eligible_ton = eligible_ton + v_eligible_ton_principal WHERE id = p_profile_id;
    INSERT INTO swap_transactions (profile_id, direction, amount_in, amount_out, fee, rate, status) VALUES (p_profile_id, p_direction, p_amount_in, v_amount_out, v_fee, v_rate, 'completed');
    INSERT INTO transactions (profile_id, type, amount, status, description, token) VALUES (p_profile_id, 'swap', -v_total_deduct_mnx, 'completed', 'Swap AVX->TON', 'MNX');
    RETURN jsonb_build_object('success', true, 'direction', p_direction, 'amount_in', p_amount_in, 'amount_out', v_amount_out, 'fee', v_fee, 'rate', v_rate, 'new_mnx_balance', v_profile.balance - v_total_deduct_mnx, 'new_ton_balance', v_profile.ton_balance + v_amount_out);
  END IF;

  IF v_profile.ton_balance < p_amount_in THEN RETURN jsonb_build_object('error', 'INSUFFICIENT_TON_BALANCE', 'message', 'Insufficient TON balance for swap', 'ton_balance', v_profile.ton_balance); END IF;
  v_amount_out := (p_amount_in / v_rate) - v_fee;
  IF v_amount_out <= 0 THEN RETURN jsonb_build_object('error', 'AMOUNT_TOO_SMALL', 'message', 'Swap amount too small after fee'); END IF;
  v_ineligible_ton_available := GREATEST(v_profile.ton_balance - v_profile.eligible_ton, 0);
  v_eligible_ton_burned := GREATEST(p_amount_in + v_fee - v_ineligible_ton_available, 0);
  v_eligible_ton_principal := GREATEST(p_amount_in - v_ineligible_ton_available, 0);
  v_eligible_mnx_out := LEAST(v_eligible_ton_principal / v_rate, v_amount_out);
  UPDATE profiles SET ton_balance = ton_balance - p_amount_in, eligible_ton = GREATEST(eligible_ton - v_eligible_ton_burned, 0), balance = balance + v_amount_out, eligible_mnx = eligible_mnx + v_eligible_mnx_out WHERE id = p_profile_id;
  INSERT INTO swap_transactions (profile_id, direction, amount_in, amount_out, fee, rate, status) VALUES (p_profile_id, p_direction, p_amount_in, v_amount_out, v_fee, v_rate, 'completed');
  INSERT INTO transactions (profile_id, type, amount, status, description, token) VALUES (p_profile_id, 'swap', v_amount_out, 'completed', 'Swap TON->AVX', 'MNX');
  RETURN jsonb_build_object('success', true, 'direction', p_direction, 'amount_in', p_amount_in, 'amount_out', v_amount_out, 'fee', v_fee, 'rate', v_rate, 'new_mnx_balance', v_profile.balance + v_amount_out, 'new_ton_balance', v_profile.ton_balance - p_amount_in);
END;
$function$;

CREATE OR REPLACE FUNCTION public.swap_mnx_ton(p_profile_id uuid, p_tg_id bigint, p_direction text, p_amount_in numeric, p_ton_market_price numeric)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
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
  v_ineligible_mnx_available numeric;
  v_eligible_used numeric;
  v_eligible_principal_used numeric;
  v_ineligible_ton_available numeric;
  v_eligible_ton_burned numeric;
  v_eligible_ton_principal numeric;
  v_eligible_mnx_out numeric;
BEGIN
  IF p_ton_market_price IS NULL OR p_ton_market_price <= 0 OR p_ton_market_price > 1000000 THEN RETURN jsonb_build_object('error', 'Live TON market price is invalid or unavailable'); END IF;
  SELECT * INTO v_settings FROM swap_settings WHERE id = 1;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'Swap settings not configured'); END IF;
  v_rate := 1 / p_ton_market_price;
  v_fee_mnx := v_settings.swap_fee_mnx;
  v_fee_ton := v_settings.swap_fee_ton;
  SELECT * INTO v_profile FROM profiles WHERE id = p_profile_id AND tg_id = p_tg_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'Profile not found or access denied'); END IF;
  IF p_direction NOT IN ('mnx_to_ton', 'ton_to_mnx') THEN RETURN jsonb_build_object('error', 'Invalid swap direction'); END IF;
  IF p_amount_in <= 0 THEN RETURN jsonb_build_object('error', 'Amount must be positive'); END IF;

  IF p_direction = 'mnx_to_ton' THEN
    v_total_deduct_mnx := p_amount_in + v_fee_mnx;
    IF v_profile.balance < v_total_deduct_mnx THEN RETURN jsonb_build_object('error', 'INSUFFICIENT_BALANCE', 'message', 'Insufficient AVX balance for swap and fee', 'balance', v_profile.balance); END IF;
    v_amount_out := p_amount_in * v_rate;
    v_ineligible_mnx_available := GREATEST(v_profile.balance - v_profile.eligible_mnx, 0);
    v_eligible_used := LEAST(GREATEST(v_total_deduct_mnx - v_ineligible_mnx_available, 0), v_profile.eligible_mnx);
    v_eligible_principal_used := LEAST(GREATEST(p_amount_in - GREATEST(v_ineligible_mnx_available - v_fee_mnx, 0), 0), v_eligible_used);
    v_eligible_ton_principal := v_eligible_principal_used * v_rate;
    UPDATE profiles SET balance = balance - v_total_deduct_mnx, withdrawable_balance = GREATEST(withdrawable_balance - v_eligible_used, 0), eligible_mnx = GREATEST(eligible_mnx - v_eligible_used, 0), ton_balance = ton_balance + v_amount_out, eligible_ton = eligible_ton + v_eligible_ton_principal WHERE id = p_profile_id;
    INSERT INTO swap_transactions (profile_id, direction, amount_in, amount_out, fee, rate, status) VALUES (p_profile_id, p_direction, p_amount_in, v_amount_out, v_fee_mnx, v_rate, 'completed');
    INSERT INTO transactions (profile_id, type, amount, status, description, token) VALUES (p_profile_id, 'swap', -v_total_deduct_mnx, 'completed', 'Swap AVX->TON', 'MNX');
    RETURN jsonb_build_object('success', true, 'direction', p_direction, 'amount_in', p_amount_in, 'amount_out', v_amount_out, 'fee', v_fee_mnx, 'fee_token', 'AVX', 'rate', v_rate, 'new_mnx_balance', v_profile.balance - v_total_deduct_mnx, 'new_ton_balance', v_profile.ton_balance + v_amount_out);
  END IF;

  v_total_deduct_ton := p_amount_in + v_fee_ton;
  IF v_profile.ton_balance < v_total_deduct_ton THEN RETURN jsonb_build_object('error', 'INSUFFICIENT_TON_BALANCE', 'message', 'Insufficient TON balance for swap and fee', 'ton_balance', v_profile.ton_balance); END IF;
  v_amount_out := p_amount_in / v_rate;
  v_ineligible_ton_available := GREATEST(v_profile.ton_balance - v_profile.eligible_ton, 0);
  v_eligible_ton_burned := GREATEST(v_total_deduct_ton - v_ineligible_ton_available, 0);
  v_eligible_ton_principal := GREATEST(p_amount_in - v_ineligible_ton_available, 0);
  v_eligible_mnx_out := LEAST(v_eligible_ton_principal / v_rate, v_amount_out);
  UPDATE profiles SET ton_balance = ton_balance - v_total_deduct_ton, eligible_ton = GREATEST(eligible_ton - v_eligible_ton_burned, 0), balance = balance + v_amount_out, eligible_mnx = eligible_mnx + v_eligible_mnx_out WHERE id = p_profile_id;
  INSERT INTO swap_transactions (profile_id, direction, amount_in, amount_out, fee, rate, status) VALUES (p_profile_id, p_direction, p_amount_in, v_amount_out, v_fee_ton, v_rate, 'completed');
  INSERT INTO transactions (profile_id, type, amount, status, description, token) VALUES (p_profile_id, 'swap', v_amount_out, 'completed', 'Swap TON->AVX', 'MNX');
  RETURN jsonb_build_object('success', true, 'direction', p_direction, 'amount_in', p_amount_in, 'amount_out', v_amount_out, 'fee', v_fee_ton, 'fee_token', 'TON', 'rate', v_rate, 'new_mnx_balance', v_profile.balance + v_amount_out, 'new_ton_balance', v_profile.ton_balance - v_total_deduct_ton);
END;
$function$;
