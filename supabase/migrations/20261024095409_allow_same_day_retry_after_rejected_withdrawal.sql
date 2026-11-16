/*
# Allow same-day retry after rejected withdrawals

1. Purpose
- Update withdrawal request limits so a user may submit a new request on the same day after an administrator rejects the previous request.
- Preserve the one-request-per-day protection for requests that are still active or have already been approved or paid.

2. Modified Functions
- `public.request_withdrawal(p_profile_id uuid, p_amount numeric, p_wallet text, p_tg_id bigint)`
  - The daily request count now ignores rows with `status = 'rejected'`.
  - Existing profile ownership, free-member, amount, balance, wallet, and withdrawal creation behavior remains unchanged.

3. Security
- The function remains `SECURITY DEFINER` with `search_path` fixed to `public`.
- No tables, columns, grants, or RLS policies are added or removed.

4. Behavior
- A pending, approved, or paid request still blocks another request on the same calendar day.
- A rejected request does not block a new request on the same calendar day.
- Requests from previous days do not block a new request today.
*/

CREATE OR REPLACE FUNCTION public.request_withdrawal(p_profile_id uuid, p_amount numeric, p_wallet text, p_tg_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_profile RECORD;
  v_today date := CURRENT_DATE;
  v_today_count int;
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

  IF p_amount > v_profile.withdrawable_balance THEN
    RETURN jsonb_build_object('error', 'Amount exceeds withdrawable balance', 'withdrawable', v_profile.withdrawable_balance);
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
  VALUES (p_profile_id, p_amount, p_wallet, 'TON', 'pending');

  UPDATE profiles
  SET withdrawable_balance = withdrawable_balance - p_amount
  WHERE id = p_profile_id;

  INSERT INTO transactions (profile_id, type, amount, status, description)
  VALUES (p_profile_id, 'withdraw', -p_amount, 'pending', 'Withdrawal request');

  RETURN jsonb_build_object('success', true);
END;
$function$;
