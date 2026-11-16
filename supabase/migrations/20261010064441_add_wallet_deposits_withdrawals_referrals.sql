/*
# Wallet connections, deposit verification, withdrawal requests, referral bonus update

## Summary
Adds TON wallet connection tracking, on-chain deposit verification with duplicate prevention,
withdrawal requests with admin processing controls, one-time withdrawal verification for free members,
and updates referral bonuses to 15% of the referral's deposit amount.

## New Tables
1. wallet_connections — Tracks connected TON wallet per user
2. deposit_verifications — On-chain deposit verification with duplicate prevention
3. withdrawal_requests — Withdrawal requests with admin processing (pending/approved/paid/rejected)

## Modified Tables
1. profiles — Added wallet_address, withdrawal_verified, verified_deposit columns
2. transactions — Added tx_hash, token, admin_note columns; expanded type/status constraints

## Modified Functions
1. claim_mining — Now requires wallet connection
2. request_withdrawal — Now checks withdrawal verification for free members
3. apply_referral — No longer pays flat bonus; relationship only (bonus on deposit)

## New Functions
1. connect_wallet — Upserts wallet connection
2. credit_verified_deposit — Atomic deposit credit + 15% referral bonus + duplicate prevention
3. check_withdrawal_verification — Checks if user needs 0.05 TON verification
4. mark_withdrawal_verified — Marks user verified after 0.05 TON payment
5. process_withdrawal_admin — Admin approve/reject/paid actions with refund on reject
*/

-- ===== ADD COLUMNS TO PROFILES =====
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS wallet_address text;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS withdrawal_verified boolean NOT NULL DEFAULT false;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS verified_deposit boolean NOT NULL DEFAULT false;

-- ===== ADD COLUMNS TO TRANSACTIONS =====
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS tx_hash text;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS token text;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS admin_note text;

ALTER TABLE transactions DROP CONSTRAINT IF EXISTS transactions_type_check;
ALTER TABLE transactions ADD CONSTRAINT transactions_type_check
  CHECK (type IN ('deposit','withdraw','mining','referral','daily','spin','task','verification'));

ALTER TABLE transactions DROP CONSTRAINT IF EXISTS transactions_status_check;
ALTER TABLE transactions ADD CONSTRAINT transactions_status_check
  CHECK (status IN ('pending','completed','failed','approved','paid','rejected'));

-- ===== WALLET CONNECTIONS TABLE =====
CREATE TABLE IF NOT EXISTS wallet_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  wallet_address text NOT NULL,
  wallet_type text NOT NULL DEFAULT 'ton',
  connected_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(profile_id)
);

ALTER TABLE wallet_connections ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon_select_wallet_connections" ON wallet_connections;
CREATE POLICY "anon_select_wallet_connections" ON wallet_connections
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_wallet_connections" ON wallet_connections;
CREATE POLICY "anon_insert_wallet_connections" ON wallet_connections
  FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "anon_update_wallet_connections" ON wallet_connections;
CREATE POLICY "anon_update_wallet_connections" ON wallet_connections
  FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "anon_delete_wallet_connections" ON wallet_connections;
CREATE POLICY "anon_delete_wallet_connections" ON wallet_connections
  FOR DELETE TO anon, authenticated USING (true);

-- ===== DEPOSIT VERIFICATIONS TABLE =====
CREATE TABLE IF NOT EXISTS deposit_verifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  tx_hash text UNIQUE NOT NULL,
  token text NOT NULL CHECK (token IN ('TON','USDT')),
  amount numeric(18,6) NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','failed')),
  receiving_address text NOT NULL,
  verified_at timestamptz,
  credited boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_deposit_verifications_profile_id ON deposit_verifications(profile_id);
CREATE INDEX IF NOT EXISTS idx_deposit_verifications_tx_hash ON deposit_verifications(tx_hash);

ALTER TABLE deposit_verifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon_select_deposit_verifications" ON deposit_verifications;
CREATE POLICY "anon_select_deposit_verifications" ON deposit_verifications
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_deposit_verifications" ON deposit_verifications;
CREATE POLICY "anon_insert_deposit_verifications" ON deposit_verifications
  FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "anon_update_deposit_verifications" ON deposit_verifications;
CREATE POLICY "anon_update_deposit_verifications" ON deposit_verifications
  FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

-- ===== WITHDRAWAL REQUESTS TABLE =====
CREATE TABLE IF NOT EXISTS withdrawal_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  amount numeric(18,6) NOT NULL,
  wallet_address text NOT NULL,
  token text NOT NULL DEFAULT 'TON' CHECK (token IN ('TON','USDT')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','paid','rejected')),
  admin_note text,
  processed_at timestamptz,
  tx_hash text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_withdrawal_requests_profile_id ON withdrawal_requests(profile_id);
CREATE INDEX IF NOT EXISTS idx_withdrawal_requests_status ON withdrawal_requests(status);

ALTER TABLE withdrawal_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon_select_withdrawal_requests" ON withdrawal_requests;
CREATE POLICY "anon_select_withdrawal_requests" ON withdrawal_requests
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_withdrawal_requests" ON withdrawal_requests;
CREATE POLICY "anon_insert_withdrawal_requests" ON withdrawal_requests
  FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "anon_update_withdrawal_requests" ON withdrawal_requests;
CREATE POLICY "anon_update_withdrawal_requests" ON withdrawal_requests
  FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

-- ===== CONNECT WALLET FUNCTION =====
CREATE OR REPLACE FUNCTION connect_wallet(
  p_profile_id uuid,
  p_wallet_address text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  INSERT INTO wallet_connections (profile_id, wallet_address, wallet_type)
  VALUES (p_profile_id, p_wallet_address, 'ton')
  ON CONFLICT (profile_id)
  DO UPDATE SET wallet_address = p_wallet_address, connected_at = now();

  UPDATE profiles SET wallet_address = p_wallet_address WHERE id = p_profile_id;

  RETURN jsonb_build_object('success', true);
END;
$$;

-- ===== UPDATE CLAIM_MINING: REQUIRE WALLET =====
CREATE OR REPLACE FUNCTION claim_mining(
  p_profile_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_profile RECORD;
  v_plan RECORD;
  v_elapsed_hours numeric;
  v_earned numeric;
  v_now timestamptz := now();
BEGIN
  SELECT * INTO v_profile FROM profiles WHERE id = p_profile_id FOR UPDATE;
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
  IF v_elapsed_hours > 24 THEN
    v_elapsed_hours := 24;
  END IF;

  v_earned := v_plan.mining_rate * v_elapsed_hours;

  IF v_earned > 0 THEN
    UPDATE profiles
    SET balance = balance + v_earned,
        total_mined = total_mined + v_earned,
        last_mine_at = v_now
    WHERE id = p_profile_id;

    RETURN jsonb_build_object('success', true, 'earned', v_earned, 'rate', v_plan.mining_rate);
  END IF;

  RETURN jsonb_build_object('success', true, 'earned', 0, 'rate', v_plan.mining_rate);
END;
$$;

-- ===== CREDIT VERIFIED DEPOSIT FUNCTION =====
CREATE OR REPLACE FUNCTION credit_verified_deposit(
  p_profile_id uuid,
  p_tx_hash text,
  p_token text,
  p_amount numeric,
  p_receiving_address text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_profile RECORD;
  v_referrer RECORD;
  v_existing RECORD;
  v_referral_bonus numeric;
  v_referral RECORD;
BEGIN
  SELECT * INTO v_existing FROM deposit_verifications WHERE tx_hash = p_tx_hash;
  IF FOUND AND v_existing.credited THEN
    RETURN jsonb_build_object('error', 'ALREADY_CREDITED', 'message', 'This transaction has already been credited');
  END IF;

  SELECT * INTO v_profile FROM profiles WHERE id = p_profile_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  IF v_existing IS NOT NULL THEN
    UPDATE deposit_verifications
    SET status = 'confirmed', verified_at = now(), credited = true
    WHERE id = v_existing.id;
  ELSE
    INSERT INTO deposit_verifications (profile_id, tx_hash, token, amount, status, receiving_address, verified_at, credited)
    VALUES (p_profile_id, p_tx_hash, p_token, p_amount, 'confirmed', p_receiving_address, now(), true);
  END IF;

  UPDATE profiles
  SET balance = balance + p_amount,
      total_deposited = total_deposited + p_amount,
      withdrawable_balance = withdrawable_balance + p_amount,
      verified_deposit = true
  WHERE id = p_profile_id;

  INSERT INTO transactions (profile_id, type, amount, status, description, tx_hash, token)
  VALUES (p_profile_id, 'deposit', p_amount, 'completed', 'Verified deposit via ' || p_token, p_tx_hash, p_token);

  -- Pay 15% referral bonus to referrer on first verified deposit
  SELECT * INTO v_referral FROM referrals WHERE referred_id = p_profile_id LIMIT 1;
  IF FOUND THEN
    SELECT * INTO v_referrer FROM profiles WHERE id = v_referral.referrer_id FOR UPDATE;
    IF FOUND AND NOT v_referral.bonus_paid THEN
      v_referral_bonus := p_amount * 0.15;

      UPDATE profiles
      SET balance = balance + v_referral_bonus,
          withdrawable_balance = withdrawable_balance + v_referral_bonus
      WHERE id = v_referrer.id;

      INSERT INTO transactions (profile_id, type, amount, status, description)
      VALUES (v_referrer.id, 'referral', v_referral_bonus, 'completed', '15% referral bonus from deposit');

      UPDATE referrals SET bonus_paid = true WHERE id = v_referral.id;
    END IF;
  END IF;

  RETURN jsonb_build_object('success', true, 'amount', p_amount, 'token', p_token);
END;
$$;

-- ===== CHECK WITHDRAWAL VERIFICATION FUNCTION =====
CREATE OR REPLACE FUNCTION check_withdrawal_verification(
  p_profile_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_profile RECORD;
BEGIN
  SELECT * INTO v_profile FROM profiles WHERE id = p_profile_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  IF v_profile.verified_deposit OR v_profile.total_deposited > 0 THEN
    RETURN jsonb_build_object('needs_verification', false, 'reason', 'verified_deposit');
  END IF;

  IF v_profile.withdrawal_verified THEN
    RETURN jsonb_build_object('needs_verification', false, 'reason', 'already_verified');
  END IF;

  RETURN jsonb_build_object('needs_verification', true, 'amount', 0.05, 'token', 'TON');
END;
$$;

-- ===== MARK WITHDRAWAL VERIFIED FUNCTION =====
CREATE OR REPLACE FUNCTION mark_withdrawal_verified(
  p_profile_id uuid,
  p_tx_hash text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_profile RECORD;
  v_existing RECORD;
BEGIN
  SELECT * INTO v_existing FROM transactions
  WHERE profile_id = p_profile_id AND type = 'verification' AND tx_hash = p_tx_hash;
  IF FOUND THEN
    RETURN jsonb_build_object('error', 'ALREADY_VERIFIED', 'message', 'Verification payment already processed');
  END IF;

  SELECT * INTO v_profile FROM profiles WHERE id = p_profile_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  IF v_profile.withdrawal_verified THEN
    RETURN jsonb_build_object('error', 'ALREADY_VERIFIED', 'message', 'User already verified');
  END IF;

  UPDATE profiles SET withdrawal_verified = true WHERE id = p_profile_id;

  INSERT INTO transactions (profile_id, type, amount, status, description, tx_hash, token)
  VALUES (p_profile_id, 'verification', -0.05, 'completed', 'One-time withdrawal verification (0.05 TON)', p_tx_hash, 'TON');

  RETURN jsonb_build_object('success', true);
END;
$$;

-- ===== UPDATE REQUEST_WITHDRAWAL FUNCTION =====
CREATE OR REPLACE FUNCTION request_withdrawal(
  p_profile_id uuid,
  p_amount numeric,
  p_wallet text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_profile RECORD;
  v_min_withdrawal numeric := 10.0;
BEGIN
  SELECT * INTO v_profile FROM profiles WHERE id = p_profile_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  IF v_profile.total_deposited = 0 AND NOT v_profile.verified_deposit THEN
    IF NOT v_profile.withdrawal_verified THEN
      RETURN jsonb_build_object(
        'error', 'VERIFICATION_REQUIRED',
        'message', 'One-time verification payment of 0.05 TON required before withdrawal',
        'verification_amount', 0.05
      );
    END IF;
  END IF;

  IF v_profile.total_deposited = 0 AND v_profile.withdrawable_balance < p_amount THEN
    RETURN jsonb_build_object(
      'error', 'Free members can only withdraw earnings from deposits or referrals. Make a deposit to unlock withdrawals.',
      'withdrawable', v_profile.withdrawable_balance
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
$$;

-- ===== ADMIN: PROCESS WITHDRAWAL FUNCTION =====
CREATE OR REPLACE FUNCTION process_withdrawal_admin(
  p_request_id uuid,
  p_action text,
  p_admin_note text DEFAULT NULL,
  p_tx_hash text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_request RECORD;
  v_profile RECORD;
BEGIN
  SELECT * INTO v_request FROM withdrawal_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Withdrawal request not found');
  END IF;

  IF v_request.status != 'pending' AND v_request.status != 'approved' THEN
    RETURN jsonb_build_object('error', 'Request already processed', 'status', v_request.status);
  END IF;

  IF p_action = 'approve' THEN
    UPDATE withdrawal_requests
    SET status = 'approved', admin_note = p_admin_note, processed_at = now()
    WHERE id = p_request_id;
    RETURN jsonb_build_object('success', true, 'status', 'approved');

  ELSIF p_action = 'reject' THEN
    SELECT * INTO v_profile FROM profiles WHERE id = v_request.profile_id FOR UPDATE;

    UPDATE profiles
    SET balance = balance + v_request.amount,
        withdrawable_balance = withdrawable_balance + v_request.amount
    WHERE id = v_request.profile_id;

    UPDATE withdrawal_requests
    SET status = 'rejected', admin_note = p_admin_note, processed_at = now()
    WHERE id = p_request_id;

    UPDATE transactions
    SET status = 'rejected', admin_note = p_admin_note
    WHERE profile_id = v_request.profile_id
      AND type = 'withdraw'
      AND amount = -v_request.amount
      AND status = 'pending';

    RETURN jsonb_build_object('success', true, 'status', 'rejected');

  ELSIF p_action = 'paid' THEN
    UPDATE withdrawal_requests
    SET status = 'paid', admin_note = p_admin_note, tx_hash = p_tx_hash, processed_at = now()
    WHERE id = p_request_id;

    UPDATE transactions
    SET status = 'paid', tx_hash = p_tx_hash, admin_note = p_admin_note
    WHERE profile_id = v_request.profile_id
      AND type = 'withdraw'
      AND amount = -v_request.amount
      AND status = 'pending';

    RETURN jsonb_build_object('success', true, 'status', 'paid');

  ELSE
    RETURN jsonb_build_object('error', 'Invalid action. Use approve, reject, or paid.');
  END IF;
END;
$$;

-- ===== UPDATE APPLY_REFERRAL: NO FLAT BONUS =====
CREATE OR REPLACE FUNCTION apply_referral(
  p_new_profile_id uuid,
  p_referral_code text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_referrer RECORD;
BEGIN
  IF p_referral_code IS NULL OR p_referral_code = '' THEN
    RETURN jsonb_build_object('error', 'No referral code');
  END IF;

  SELECT * INTO v_referrer FROM profiles WHERE referral_code = p_referral_code;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Invalid referral code');
  END IF;

  IF v_referrer.id = p_new_profile_id THEN
    RETURN jsonb_build_object('error', 'Cannot refer yourself');
  END IF;

  UPDATE profiles SET referred_by = v_referrer.id WHERE id = p_new_profile_id;

  INSERT INTO referrals (referrer_id, referred_id, bonus_paid)
  VALUES (v_referrer.id, p_new_profile_id, false)
  ON CONFLICT (referred_id) DO NOTHING;

  RETURN jsonb_build_object('success', true);
END;
$$;
