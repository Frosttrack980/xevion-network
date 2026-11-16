/*
# Allow free-member withdrawals up to 10 MNX

1. Purpose
- Keep the withdrawal section visible to every user, including free members and paid members.
- Allow free members to submit withdrawals of up to and including 10 MNX when they have enough withdrawable earnings.
- Require a verified deposit only when a free member requests more than 10 MNX.

2. Modified database functions
- Updates `request_withdrawal(uuid, numeric, text)` used by the app.
- Updates `request_withdrawal(uuid, numeric, text, bigint)` to apply the same rule when Telegram ownership is checked.

3. Security and business rules
- Paid members continue to use the normal withdrawal rules.
- Free-member restrictions are enforced inside the database, not only in the interface.
- The 10 MNX threshold is inclusive: exactly 10 MNX is allowed; any amount above 10 MNX requires a verified deposit.
- Existing balance, withdrawal, and deposit records are not changed.

4. Interface behavior
- The withdrawal form is available to all users.
- The deposit requirement appears only when a free member attempts to request more than 10 MNX.
*/

CREATE OR REPLACE FUNCTION public.request_withdrawal(
  p_profile_id uuid,
  p_amount numeric,
  p_wallet text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_profile RECORD;
  v_min_withdrawal numeric := 10.0;
BEGIN
  SELECT * INTO v_profile
  FROM profiles
  WHERE id = p_profile_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  IF p_amount < v_min_withdrawal THEN
    RETURN jsonb_build_object('error', 'Minimum withdrawal is 10 MNX', 'min', v_min_withdrawal);
  END IF;

  IF v_profile.total_deposited = 0
     AND NOT v_profile.verified_deposit
     AND p_amount > v_min_withdrawal THEN
    RETURN jsonb_build_object(
      'error', 'FREE_MEMBER_BLOCKED',
      'message', 'Free members must make a deposit before withdrawing more than 10 MNX.'
    );
  END IF;

  IF v_profile.withdrawable_balance < p_amount THEN
    RETURN jsonb_build_object(
      'error', 'You can only withdraw earned tokens (mining, referrals, tasks, rewards). Your deposit amount is not withdrawable.',
      'withdrawable', v_profile.withdrawable_balance
    );
  END IF;

  IF v_profile.balance < p_amount THEN
    RETURN jsonb_build_object(
      'error', 'Insufficient balance for withdrawal.',
      'withdrawable', v_profile.withdrawable_balance
    );
  END IF;

  UPDATE profiles
  SET balance = balance - p_amount,
      withdrawable_balance = withdrawable_balance - p_amount
  WHERE id = p_profile_id;

  INSERT INTO withdrawal_requests (profile_id, amount, wallet_address, token, status)
  VALUES (p_profile_id, p_amount, p_wallet, 'TON', 'pending');

  INSERT INTO transactions (profile_id, type, amount, status, description, token)
  VALUES (p_profile_id, 'withdraw', -p_amount, 'pending', 'Withdrawal request to ' || p_wallet, 'TON');

  RETURN jsonb_build_object('success', true, 'message', 'Your withdrawal is under review and will be sent within 24 hours.');
END;
$function$;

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
  v_min_withdrawal numeric := 10.0;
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

  IF p_amount <= 0 THEN
    RETURN jsonb_build_object('error', 'Amount must be positive');
  END IF;

  IF p_amount < v_min_withdrawal THEN
    RETURN jsonb_build_object('error', 'Minimum withdrawal is 10 MNX', 'min', v_min_withdrawal);
  END IF;

  IF v_profile.total_deposited = 0
     AND NOT v_profile.verified_deposit
     AND p_amount > v_min_withdrawal THEN
    RETURN jsonb_build_object(
      'error', 'FREE_MEMBER_BLOCKED',
      'message', 'Free members must make a deposit before withdrawing more than 10 MNX.'
    );
  END IF;

  IF p_amount > v_profile.withdrawable_balance THEN
    RETURN jsonb_build_object('error', 'Amount exceeds withdrawable balance', 'withdrawable', v_profile.withdrawable_balance);
  END IF;

  SELECT COUNT(*) INTO v_today_count
  FROM withdrawal_requests
  WHERE profile_id = p_profile_id AND created_at::date = v_today;

  IF v_today_count >= 1 THEN
    RETURN jsonb_build_object('error', 'You can only make one withdrawal request per day');
  END IF;

  INSERT INTO withdrawal_requests (profile_id, amount, wallet_address, token, status)
  VALUES (p_profile_id, p_amount, p_wallet, 'TON', 'pending');

  UPDATE profiles
  SET balance = balance - p_amount,
      withdrawable_balance = withdrawable_balance - p_amount
  WHERE id = p_profile_id;

  INSERT INTO transactions (profile_id, type, amount, status, description)
  VALUES (p_profile_id, 'withdraw', -p_amount, 'pending', 'Withdrawal request');

  RETURN jsonb_build_object('success', true);
END;
$function$;
