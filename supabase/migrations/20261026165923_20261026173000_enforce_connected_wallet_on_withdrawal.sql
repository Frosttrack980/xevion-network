/*
# Enforce the connected wallet for withdrawals

1. Purpose
- Prevents a crafted request from choosing a different TON destination than the wallet connected to the profile.
- The browser check remains useful for immediate feedback, but the database now enforces the rule where the balance-changing action occurs.

2. Modified Function
- Replaces `public.request_withdrawal(uuid, numeric, text, bigint)`.
- Requires the submitted wallet to exactly match the profile's stored connected wallet after trimming whitespace.
- Preserves Telegram ownership verification, paid-member requirements, minimum amount, eligible-balance validation, daily request limit, atomic balance deductions, and transaction recording.

3. Data Safety
- No tables, columns, or existing rows are deleted or rewritten.
- Invalid destination requests are rejected before any withdrawal row or balance change is made.

4. Security
- The function remains `SECURITY DEFINER` with a fixed `public` search path.
- The profile is locked and matched by both profile ID and Telegram ID.
- The connected-wallet comparison is enforced server-side and cannot be bypassed by changing browser requests.
*/

CREATE OR REPLACE FUNCTION public.request_withdrawal(
  p_profile_id uuid,
  p_amount numeric,
  p_wallet text,
  p_tg_id bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_profile RECORD;
  v_today date := CURRENT_DATE;
  v_today_count int;
  v_request_id uuid;
  v_wallet text := btrim(COALESCE(p_wallet, ''));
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

  IF p_amount < 10 THEN
    RETURN jsonb_build_object('error', 'Minimum withdrawal is 10 TON');
  END IF;

  IF v_wallet = '' THEN
    RETURN jsonb_build_object('error', 'Wallet address required');
  END IF;

  IF v_profile.wallet_address IS NULL OR v_wallet <> v_profile.wallet_address THEN
    RETURN jsonb_build_object('error', 'Wallet address must match your connected wallet');
  END IF;

  IF p_amount > v_profile.ton_balance OR p_amount > v_profile.eligible_ton THEN
    RETURN jsonb_build_object(
      'error', 'Amount exceeds withdrawable balance',
      'withdrawable', LEAST(v_profile.ton_balance, v_profile.eligible_ton)
    );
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
  VALUES (p_profile_id, p_amount, v_wallet, 'TON', 'pending')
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
