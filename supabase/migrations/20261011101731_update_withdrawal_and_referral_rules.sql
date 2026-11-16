/*
# Update Withdrawal Rules and Referral System

## Changes

### 1. Withdrawal rule — only paid members can withdraw
- Replaces the `request_withdrawal` function to reject free members entirely.
- Free members (no verified deposit, total_deposited = 0) get a clear error message instead of being allowed through with verification.
- Removes the 0.05 TON verification path — deposits are the only way to unlock withdrawals.

### 2. Referral bonus — 15% on EVERY qualifying deposit, not just first
- Replaces `credit_verified_deposit` to award the 15% bonus on every verified deposit, not just the first one.
- Uses a `deposit_referral_bonuses` table to track which deposits have already paid a bonus, preventing double rewards.
- Each deposit pays 15% to the referrer once, tracked by tx_hash.

### 3. New table: deposit_referral_bonuses
- Tracks each referral bonus payment per deposit transaction.
- Prevents duplicate bonus payouts for the same deposit.
- Columns: id, deposit_tx_hash (unique), referrer_id, referred_id, deposit_amount, bonus_amount, created_at.

### 4. New function: get_referral_stats
- Returns total_referrals, active_referrals (referred users with >= 1 verified deposit), and total_earnings (sum of all referral bonuses).
- Enforces all counting rules server-side.

### 5. Remove unused function: check_withdrawal_verification
- No longer needed since free members are blocked entirely.

### 6. Remove unused function: mark_withdrawal_verified
- No longer needed since free members are blocked entirely.
*/

-- Create table to track per-deposit referral bonuses
CREATE TABLE IF NOT EXISTS deposit_referral_bonuses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deposit_tx_hash text UNIQUE NOT NULL,
  referrer_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  referred_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  deposit_amount numeric NOT NULL,
  bonus_amount numeric NOT NULL,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE deposit_referral_bonuses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon_select_deposit_referral_bonuses" ON deposit_referral_bonuses;
CREATE POLICY "anon_select_deposit_referral_bonuses" ON deposit_referral_bonuses
  FOR SELECT TO anon, authenticated USING (true);

-- Replace request_withdrawal: only paid members can withdraw
CREATE OR REPLACE FUNCTION public.request_withdrawal(
  p_profile_id uuid,
  p_amount numeric,
  p_wallet text
) RETURNS jsonb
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

  IF v_profile.balance < p_amount THEN
    RETURN jsonb_build_object('error', 'Insufficient balance');
  END IF;

  UPDATE profiles
  SET balance = balance - p_amount,
      withdrawable_balance = GREATEST(withdrawable_balance - p_amount, 0)
  WHERE id = p_profile_id;

  INSERT INTO withdrawal_requests (profile_id, amount, wallet_address, token, status)
  VALUES (p_profile_id, p_amount, p_wallet, 'TON', 'pending');

  INSERT INTO transactions (profile_id, type, amount, status, description, token)
  VALUES (p_profile_id, 'withdraw', -p_amount, 'pending', 'Withdrawal request to ' || p_wallet, 'TON');

  RETURN jsonb_build_object('success', true, 'message', 'Your withdrawal is under review and will be sent within 24 hours.');
END;
$function$;

-- Replace credit_verified_deposit: pay 15% bonus on EVERY qualifying deposit
CREATE OR REPLACE FUNCTION public.credit_verified_deposit(
  p_profile_id uuid,
  p_tx_hash text,
  p_token text,
  p_amount numeric,
  p_receiving_address text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $function$
DECLARE
  v_profile RECORD;
  v_referrer RECORD;
  v_existing RECORD;
  v_referral RECORD;
  v_referral_bonus numeric;
  v_bonus_exists RECORD;
BEGIN
  -- Check if this tx was already credited
  SELECT * INTO v_existing FROM deposit_verifications WHERE tx_hash = p_tx_hash;
  IF FOUND AND v_existing.credited THEN
    RETURN jsonb_build_object('error', 'ALREADY_CREDITED', 'message', 'This transaction has already been credited');
  END IF;

  SELECT * INTO v_profile FROM profiles WHERE id = p_profile_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  -- Update or insert the deposit verification record
  IF v_existing IS NOT NULL THEN
    UPDATE deposit_verifications
    SET status = 'confirmed', verified_at = now(), credited = true
    WHERE id = v_existing.id;
  ELSE
    INSERT INTO deposit_verifications (profile_id, tx_hash, token, amount, status, receiving_address, verified_at, credited)
    VALUES (p_profile_id, p_tx_hash, p_token, p_amount, 'confirmed', p_receiving_address, now(), true);
  END IF;

  -- Credit the depositor
  UPDATE profiles
  SET balance = balance + p_amount,
      total_deposited = total_deposited + p_amount,
      withdrawable_balance = withdrawable_balance + p_amount,
      verified_deposit = true
  WHERE id = p_profile_id;

  INSERT INTO transactions (profile_id, type, amount, status, description, tx_hash, token)
  VALUES (p_profile_id, 'deposit', p_amount, 'completed', 'Verified deposit via ' || p_token, p_tx_hash, p_token);

  -- Pay 15% referral bonus on EVERY qualifying deposit (not just first)
  -- Check if this user has a referrer
  SELECT * INTO v_referral FROM referrals WHERE referred_id = p_profile_id LIMIT 1;
  IF FOUND THEN
    -- Check if we already paid a bonus for this specific deposit
    SELECT * INTO v_bonus_exists FROM deposit_referral_bonuses WHERE deposit_tx_hash = p_tx_hash;
    IF NOT FOUND THEN
      SELECT * INTO v_referrer FROM profiles WHERE id = v_referral.referrer_id FOR UPDATE;
      IF FOUND THEN
        v_referral_bonus := p_amount * 0.15;

        -- Credit referrer
        UPDATE profiles
        SET balance = balance + v_referral_bonus,
            withdrawable_balance = withdrawable_balance + v_referral_bonus
        WHERE id = v_referrer.id;

        -- Record the bonus transaction
        INSERT INTO transactions (profile_id, type, amount, status, description)
        VALUES (v_referrer.id, 'referral', v_referral_bonus, 'completed', '15% referral bonus from deposit');

        -- Track the bonus to prevent duplicates
        INSERT INTO deposit_referral_bonuses (deposit_tx_hash, referrer_id, referred_id, deposit_amount, bonus_amount)
        VALUES (p_tx_hash, v_referrer.id, p_profile_id, p_amount, v_referral_bonus);

        -- Mark the referral as having paid at least one bonus
        UPDATE referrals SET bonus_paid = true WHERE id = v_referral.id;
      END IF;
    END IF;
  END IF;

  RETURN jsonb_build_object('success', true, 'amount', p_amount, 'token', p_token);
END;
$function$;

-- New function: get_referral_stats — returns accurate referral counts and earnings
CREATE OR REPLACE FUNCTION public.get_referral_stats(
  p_profile_id uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $function$
DECLARE
  v_total_referrals integer;
  v_active_referrals integer;
  v_total_earnings numeric;
BEGIN
  -- Total: all users referred by this profile (counted once each)
  SELECT count(*) INTO v_total_referrals
  FROM referrals
  WHERE referrer_id = p_profile_id;

  -- Active: referred users who have made at least one verified deposit
  SELECT count(DISTINCT r.referred_id) INTO v_active_referrals
  FROM referrals r
  INNER JOIN deposit_verifications dv ON dv.profile_id = r.referred_id AND dv.credited = true
  WHERE r.referrer_id = p_profile_id;

  -- Total earnings: sum of all referral bonus transactions
  SELECT COALESCE(sum(abs(amount)), 0) INTO v_total_earnings
  FROM transactions
  WHERE profile_id = p_profile_id AND type = 'referral';

  RETURN jsonb_build_object(
    'total_referrals', v_total_referrals,
    'active_referrals', v_active_referrals,
    'total_earnings', v_total_earnings
  );
END;
$function$;

-- Drop unused functions
DROP FUNCTION IF EXISTS public.check_withdrawal_verification(uuid);
DROP FUNCTION IF EXISTS public.mark_withdrawal_verified(uuid, text);
