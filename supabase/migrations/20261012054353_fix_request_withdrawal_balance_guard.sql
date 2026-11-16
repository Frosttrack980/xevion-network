CREATE OR REPLACE FUNCTION public.request_withdrawal(p_profile_id uuid, p_amount numeric, p_wallet text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $function$
DECLARE
v_profile RECORD;
v_min_withdrawal numeric := 10.0;
BEGIN
SELECT * INTO v_profile FROM profiles WHERE id = p_profile_id FOR UPDATE;
IF NOT FOUND THEN
RETURN jsonb_build_object('error', 'Profile not found');
END IF;

-- Only paid members (verified deposit) can withdraw
IF v_profile.total_deposited = 0 AND NOT v_profile.verified_deposit THEN
RETURN jsonb_build_object(
'error', 'FREE_MEMBER_BLOCKED',
'message', 'Free members cannot withdraw mining earnings. Deposit to unlock withdrawals, boost mining speed, and earn 15% referral bonuses on every deposit your referrals make.'
);
END IF;

IF p_amount < v_min_withdrawal THEN
RETURN jsonb_build_object('error', 'Minimum withdrawal is 10 MNX', 'min', v_min_withdrawal);
END IF;

-- Check withdrawable balance (earnings only, not deposits)
IF v_profile.withdrawable_balance < p_amount THEN
RETURN jsonb_build_object(
'error', 'You can only withdraw earned tokens (mining, referrals, tasks, rewards). Your deposit amount is not withdrawable.',
'withdrawable', v_profile.withdrawable_balance
);
END IF;

-- Also check total balance to prevent going negative
IF v_profile.balance < p_amount THEN
RETURN jsonb_build_object(
'error', 'Insufficient balance for withdrawal.',
'withdrawable', v_profile.withdrawable_balance
);
END IF;

-- Deduct from both balance and withdrawable_balance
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