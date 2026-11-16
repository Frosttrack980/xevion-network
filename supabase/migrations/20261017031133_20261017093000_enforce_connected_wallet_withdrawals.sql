/*
# Enforce withdrawals to the connected wallet

1. Purpose
- Ensure every withdrawal request uses the wallet currently saved as connected on the user's profile.
- Prevent a caller from submitting a different destination address through a direct API request.

2. Modified function
- `public.request_withdrawal(p_profile_id, p_amount, p_wallet, p_tg_id)`
  - Rejects missing wallet addresses.
  - Compares the requested address with the profile's connected wallet address before creating a withdrawal.
  - Keeps all existing balance, minimum amount, daily limit, and free-member checks.

3. Security changes
- The server, not the browser, decides the valid withdrawal destination.
- Wallet address comparison is normalized for case and surrounding whitespace.
- No withdrawal row or balance deduction is created when the submitted address differs from the connected wallet.

4. Important notes
- Existing withdrawal history is unchanged.
- Users must connect a wallet before requesting a withdrawal.
- No tables, columns, or user data are deleted.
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

  IF v_profile.total_deposited = 0 AND NOT v_profile.verified_deposit THEN
    RETURN jsonb_build_object(
      'error', 'FREE_MEMBER_BLOCKED',
      'message', 'Deposit required to unlock withdrawals. Make your first deposit to withdraw TON.'
    );
  END IF;

  IF p_amount < v_min_withdrawal THEN
    RETURN jsonb_build_object(
      'error', 'BELOW_MINIMUM',
      'message', 'Minimum withdrawal is 10 TON',
      'minimum', v_min_withdrawal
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
