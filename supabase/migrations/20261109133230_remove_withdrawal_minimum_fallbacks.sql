/*
# Remove stale minimum-withdrawal fallbacks

1. Purpose
- Make the minimum withdrawal amount come only from `withdrawal_settings`.
- Prevent the public read function and the server withdrawal validation from silently using 10 TON when the settings row is missing.

2. Modified functions
- `public.get_withdrawal_minimum()`: returns the configured value from `withdrawal_settings` and returns NULL when the required settings row is unavailable. The frontend will treat NULL or an RPC error as unavailable rather than displaying a fabricated amount.
- `public.request_withdrawal(uuid, numeric, text, bigint)`: requires a valid settings row and configured positive minimum before validating a withdrawal. If settings are unavailable, the request fails instead of falling back to 10 TON.

3. Security
- Preserve SECURITY DEFINER and the fixed `public` search path.
- Preserve the existing public execute grant for the display-only minimum function.
- Preserve the existing request-withdrawal function signature and all existing identity, wallet, balance, and rate-limit checks.

4. Important notes
- No user records are deleted or changed.
- Admin Settings remains the single source of truth.
- A missing or invalid settings row now produces an explicit service error, preventing the UI and backend from disagreeing.
*/

CREATE OR REPLACE FUNCTION public.get_withdrawal_minimum()
RETURNS numeric
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT minimum_withdrawal_ton
  FROM public.withdrawal_settings
  WHERE id = 1;
$$;

REVOKE ALL ON FUNCTION public.get_withdrawal_minimum() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_withdrawal_minimum() TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.request_withdrawal(p_profile_id uuid, p_amount numeric, p_wallet text, p_tg_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_profile RECORD;
  v_today date := CURRENT_DATE;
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

  SELECT COUNT(*) INTO v_today_count FROM withdrawal_requests WHERE profile_id = p_profile_id AND created_at::date = v_today AND status <> 'rejected';
  IF v_today_count >= 1 THEN RETURN jsonb_build_object('error', 'You can only make one withdrawal request per day'); END IF;

  INSERT INTO withdrawal_requests (profile_id, amount, wallet_address, token, status) VALUES (p_profile_id, p_amount, v_wallet, 'TON', 'pending') RETURNING id INTO v_request_id;
  UPDATE profiles SET ton_balance = ton_balance - p_amount, eligible_ton = eligible_ton - p_amount WHERE id = p_profile_id;
  INSERT INTO transactions (profile_id, type, amount, status, description) VALUES (p_profile_id, 'withdraw', -p_amount, 'pending', 'Withdrawal request');
  INSERT INTO notifications (profile_id, title, message, type, event_key, withdrawal_request_id, delivery_channel)
  VALUES (p_profile_id, '📥 Withdrawal Request Received', 'Your withdrawal request has been submitted successfully and is awaiting review by our team.' || E'\n\n' || '⏳ Your withdrawal is expected to be processed within 24 hours.' || E'\n\n' || '📩 We''ll notify you once your payment has been sent.' || E'\n' || '— Mintrix Team', 'withdrawal', 'withdrawal:' || v_request_id::text || ':received', v_request_id, 'both')
  ON CONFLICT (event_key) WHERE event_key IS NOT NULL DO NOTHING;
  RETURN jsonb_build_object('success', true, 'request_id', v_request_id);
END;
$$;

REVOKE ALL ON FUNCTION public.request_withdrawal(uuid, numeric, text, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.request_withdrawal(uuid, numeric, text, bigint) TO service_role;