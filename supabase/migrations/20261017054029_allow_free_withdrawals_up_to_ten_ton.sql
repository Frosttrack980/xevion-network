/*
# Allow free withdrawals up to 10 TON

1. Purpose
- Allow a free member to request a withdrawal when their TON balance is 10 TON or less.
- Keep the deposit requirement for free members whose balance is above 10 TON.

2. Modified Database Objects
- `public.request_withdrawal(p_profile_id, p_amount, p_wallet, p_tg_id)`: changes the free-member check to apply only when the profile's TON balance is greater than 10 TON.

3. Security and Integrity
- Connected-wallet validation, profile ownership validation, minimum withdrawal, balance checks, daily limits, notifications, and balance deductions remain enforced on the server.
- The minimum withdrawal remains 10 TON.

4. Important Notes
- No tables, columns, or user data are removed.
- A free member with 10 TON or less can request up to their available balance, subject to the 10 TON minimum.
- A free member with more than 10 TON must make a verified deposit before requesting a withdrawal.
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
AS $$
DECLARE
  v_profile RECORD;
  v_request_id uuid;
  v_min_withdrawal numeric := 10;
  v_today date := CURRENT_DATE;
  v_today_count integer;
BEGIN
  SELECT * INTO v_profile
  FROM profiles
  WHERE id = p_profile_id AND tg_id = p_tg_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  IF p_wallet IS NULL OR btrim(p_wallet) = '' THEN
    RETURN jsonb_build_object('error', 'Connect a wallet before requesting a withdrawal');
  END IF;

  IF v_profile.wallet_address IS NULL
     OR lower(btrim(p_wallet)) <> lower(btrim(v_profile.wallet_address)) THEN
    RETURN jsonb_build_object('error', 'Withdrawal wallet must match your connected wallet');
  END IF;

  IF p_amount <= 0 THEN
    RETURN jsonb_build_object('error', 'Amount must be positive');
  END IF;

  IF p_amount < v_min_withdrawal THEN
    RETURN jsonb_build_object(
      'error', 'BELOW_MINIMUM',
      'message', 'Minimum withdrawal is 10 TON',
      'minimum', v_min_withdrawal
    );
  END IF;

  IF v_profile.total_deposited = 0
     AND NOT v_profile.verified_deposit
     AND v_profile.ton_balance > v_min_withdrawal THEN
    RETURN jsonb_build_object(
      'error', 'FREE_MEMBER_BLOCKED',
      'message', 'Deposit required to unlock withdrawals above 10 TON. Make your first deposit to withdraw TON.'
    );
  END IF;

  IF p_amount > v_profile.ton_balance THEN
    RETURN jsonb_build_object(
      'error', 'EXCEEDS_TON_BALANCE',
      'message', 'Amount exceeds your TON balance',
      'ton_balance', v_profile.ton_balance
    );
  END IF;

  SELECT COUNT(*) INTO v_today_count
  FROM withdrawal_requests
  WHERE profile_id = p_profile_id AND created_at::date = v_today;

  IF v_today_count >= 1 THEN
    RETURN jsonb_build_object('error', 'You can only make one withdrawal request per day');
  END IF;

  INSERT INTO withdrawal_requests (profile_id, amount, wallet_address, token, status)
  VALUES (p_profile_id, p_amount, v_profile.wallet_address, 'TON', 'pending')
  RETURNING id INTO v_request_id;

  UPDATE profiles
  SET ton_balance = ton_balance - p_amount
  WHERE id = p_profile_id;

  INSERT INTO transactions (profile_id, type, amount, status, description, token)
  VALUES (p_profile_id, 'withdraw', -p_amount, 'pending', 'TON withdrawal request', 'TON');

  INSERT INTO notifications (profile_id, title, message, type, event_key, withdrawal_request_id)
  VALUES (
    p_profile_id,
    'Withdrawal Request Received',
    'Your TON withdrawal request has been submitted and is awaiting review. Expected processing: within 24 hours.',
    'info',
    'withdrawal:' || v_request_id::text || ':received',
    v_request_id
  )
  ON CONFLICT (event_key) WHERE event_key IS NOT NULL DO NOTHING;

  RETURN jsonb_build_object('success', true, 'request_id', v_request_id);
END;
$$;

ALTER FUNCTION public.request_withdrawal(uuid, numeric, text, bigint) SET search_path TO 'public';
REVOKE EXECUTE ON FUNCTION public.request_withdrawal(uuid, numeric, text, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.request_withdrawal(uuid, numeric, text, bigint) TO anon, authenticated;