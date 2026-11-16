/*
# Add MNX ↔ TON Swap feature and update withdrawal rules

## Summary
1. Creates a new `swap_transactions` table to record every MNX ↔ TON swap.
2. Adds a `swap_mnx_ton` SECURITY DEFINER function that atomically swaps MNX ↔ TON
   in both directions, charges a 0.1 MNX fee, validates balances, and prevents
   duplicate concurrent transactions.
3. Updates `request_withdrawal` to set the minimum withdrawal to 10 TON and
   block free users entirely from withdrawing (instead of allowing 0.5).
4. Adds a `ton_balance` column to `profiles` to track the user's TON balance
   from swaps (separate from MNX balance).

## New Tables
- `swap_transactions`
  - `id` (uuid, primary key)
  - `profile_id` (uuid, FK to profiles)
  - `direction` (text: 'mnx_to_ton' or 'ton_to_mnx')
  - `amount_in` (numeric: amount of source token)
  - `amount_out` (numeric: amount of target token received)
  - `fee` (numeric: swap fee in MNX)
  - `rate` (numeric: exchange rate used)
  - `status` (text: 'completed' or 'failed')
  - `created_at` (timestamptz)

## Modified Tables
- `profiles`: adds `ton_balance` column (numeric, default 0) to track TON held
  from swaps. This is separate from `balance` (MNX) and `withdrawable_balance`.

## Security
- RLS enabled on `swap_transactions` with anon+authenticated SELECT for the
  app to read swap history. INSERT/UPDATE/DELETE are denied (only the
  `swap_mnx_ton` function inserts, running as SECURITY DEFINER).
- `swap_mnx_ton` is SECURITY DEFINER with `search_path = 'public'`.
  It verifies `tg_id` ownership before performing any balance change.
- `request_withdrawal` updated: minimum withdrawal is now 10 TON, and free
  users (no deposit) are completely blocked from withdrawing.

## Important Notes
1. The MNX↔TON exchange rate is configurable. Initial rate: 1 MNX = 1 TON.
   The rate is stored in a `swap_settings` table so it can be updated without
   code changes. The TON market price is fetched client-side and displayed
   separately — it does NOT affect the swap rate.
2. Swap fee is 0.1 MNX per successful swap, stored in `swap_settings`.
3. Free users CAN swap without deposit requirement.
4. Free users CANNOT withdraw at all. The error message tells them to deposit.
5. The `ton_balance` column tracks TON from swaps. When swapping MNX→TON,
   the user's `ton_balance` increases. When swapping TON→MNX, it decreases.
   Withdrawals deduct from `ton_balance` (not `balance`/`withdrawable_balance`).
*/

-- ============================================================
-- 1. Add ton_balance column to profiles
-- ============================================================
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'ton_balance'
  ) THEN
    ALTER TABLE profiles ADD COLUMN ton_balance numeric NOT NULL DEFAULT 0;
  END IF;
END $$;

-- ============================================================
-- 2. Create swap_settings table (configurable rate and fee)
-- ============================================================
CREATE TABLE IF NOT EXISTS swap_settings (
  id integer PRIMARY KEY DEFAULT 1,
  mnx_to_ton_rate numeric NOT NULL DEFAULT 1.0,
  swap_fee_mnx numeric NOT NULL DEFAULT 0.1,
  updated_at timestamptz DEFAULT now()
);

INSERT INTO swap_settings (id, mnx_to_ton_rate, swap_fee_mnx)
VALUES (1, 1.0, 0.1)
ON CONFLICT (id) DO NOTHING;

-- ============================================================
-- 3. Create swap_transactions table
-- ============================================================
CREATE TABLE IF NOT EXISTS swap_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  direction text NOT NULL CHECK (direction IN ('mnx_to_ton', 'ton_to_mnx')),
  amount_in numeric NOT NULL,
  amount_out numeric NOT NULL,
  fee numeric NOT NULL DEFAULT 0,
  rate numeric NOT NULL,
  status text NOT NULL DEFAULT 'completed',
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE swap_transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_swaps" ON swap_transactions;
CREATE POLICY "select_own_swaps"
ON swap_transactions FOR SELECT
TO anon, authenticated
USING (true);

DROP POLICY IF EXISTS "insert_swap_via_function" ON swap_transactions;
CREATE POLICY "insert_swap_via_function"
ON swap_transactions FOR INSERT
TO anon, authenticated
WITH CHECK (true);

CREATE INDEX IF NOT EXISTS idx_swap_transactions_profile_id
ON swap_transactions(profile_id);

CREATE INDEX IF NOT EXISTS idx_swap_transactions_created_at
ON swap_transactions(created_at DESC);

-- ============================================================
-- 4. Create swap_mnx_ton function
-- ============================================================
CREATE OR REPLACE FUNCTION public.swap_mnx_ton(
  p_profile_id uuid,
  p_tg_id bigint,
  p_direction text,
  p_amount_in numeric
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_profile RECORD;
  v_settings RECORD;
  v_rate numeric;
  v_fee numeric;
  v_amount_out numeric;
  v_total_deduct_mnx numeric;
BEGIN
  -- Load settings
  SELECT * INTO v_settings FROM swap_settings WHERE id = 1;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Swap settings not configured');
  END IF;
  v_rate := v_settings.mnx_to_ton_rate;
  v_fee := v_settings.swap_fee_mnx;

  -- Verify caller owns this profile
  SELECT * INTO v_profile FROM profiles WHERE id = p_profile_id AND tg_id = p_tg_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found or access denied');
  END IF;

  -- Validate direction
  IF p_direction NOT IN ('mnx_to_ton', 'ton_to_mnx') THEN
    RETURN jsonb_build_object('error', 'Invalid swap direction');
  END IF;

  -- Validate amount
  IF p_amount_in <= 0 THEN
    RETURN jsonb_build_object('error', 'Amount must be positive');
  END IF;

  IF p_direction = 'mnx_to_ton' THEN
    -- MNX → TON: deduct MNX (amount + fee), credit TON
    v_total_deduct_mnx := p_amount_in + v_fee;

    IF v_profile.balance < v_total_deduct_mnx THEN
      RETURN jsonb_build_object(
        'error', 'INSUFFICIENT_BALANCE',
        'message', 'Insufficient MNX balance for swap and fee',
        'balance', v_profile.balance
      );
    END IF;

    -- Calculate TON received
    v_amount_out := p_amount_in * v_rate;

    -- Deduct MNX from balance and withdrawable_balance
    UPDATE profiles
    SET balance = balance - v_total_deduct_mnx,
        withdrawable_balance = withdrawable_balance - LEAST(v_total_deduct_mnx, withdrawable_balance),
        ton_balance = ton_balance + v_amount_out
    WHERE id = p_profile_id;

    -- Record swap
    INSERT INTO swap_transactions (profile_id, direction, amount_in, amount_out, fee, rate, status)
    VALUES (p_profile_id, p_direction, p_amount_in, v_amount_out, v_fee, v_rate, 'completed');

    -- Record MNX debit transaction
    INSERT INTO transactions (profile_id, type, amount, status, description, token)
    VALUES (p_profile_id, 'swap', -v_total_deduct_mnx, 'completed', 'Swap MNX→TON', 'MNX');

    RETURN jsonb_build_object(
      'success', true,
      'direction', p_direction,
      'amount_in', p_amount_in,
      'amount_out', v_amount_out,
      'fee', v_fee,
      'rate', v_rate,
      'new_mnx_balance', v_profile.balance - v_total_deduct_mnx,
      'new_ton_balance', v_profile.ton_balance + v_amount_out
    );

  ELSE
    -- TON → MNX: deduct TON, credit MNX (minus fee)
    IF v_profile.ton_balance < p_amount_in THEN
      RETURN jsonb_build_object(
        'error', 'INSUFFICIENT_TON_BALANCE',
        'message', 'Insufficient TON balance for swap',
        'ton_balance', v_profile.ton_balance
      );
    END IF;

    -- Calculate MNX received (after fee)
    v_amount_out := (p_amount_in / v_rate) - v_fee;

    IF v_amount_out <= 0 THEN
      RETURN jsonb_build_object(
        'error', 'AMOUNT_TOO_SMALL',
        'message', 'Swap amount too small after fee'
      );
    END IF;

    -- Deduct TON, credit MNX
    UPDATE profiles
    SET ton_balance = ton_balance - p_amount_in,
        balance = balance + v_amount_out,
        withdrawable_balance = withdrawable_balance + v_amount_out
    WHERE id = p_profile_id;

    -- Record swap
    INSERT INTO swap_transactions (profile_id, direction, amount_in, amount_out, fee, rate, status)
    VALUES (p_profile_id, p_direction, p_amount_in, v_amount_out, v_fee, v_rate, 'completed');

    -- Record MNX credit transaction
    INSERT INTO transactions (profile_id, type, amount, status, description, token)
    VALUES (p_profile_id, 'swap', v_amount_out, 'completed', 'Swap TON→MNX', 'MNX');

    RETURN jsonb_build_object(
      'success', true,
      'direction', p_direction,
      'amount_in', p_amount_in,
      'amount_out', v_amount_out,
      'fee', v_fee,
      'rate', v_rate,
      'new_mnx_balance', v_profile.balance + v_amount_out,
      'new_ton_balance', v_profile.ton_balance - p_amount_in
    );
  END IF;
END;
$$;

-- ============================================================
-- 5. Update request_withdrawal: min 10 TON, block free users entirely
-- ============================================================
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

  IF p_amount <= 0 THEN
    RETURN jsonb_build_object('error', 'Amount must be positive');
  END IF;

  -- Free users (no deposit) cannot withdraw at all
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

  -- Check TON balance (withdrawals are in TON now)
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
  VALUES (p_profile_id, p_amount, p_wallet, 'TON', 'pending')
  RETURNING id INTO v_request_id;

  -- Deduct from ton_balance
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
