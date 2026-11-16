/*
# Add investment plans system + free/paid member tracking

- Adds investment_plans table (8-10 plans with mining rates)
- Adds user_plan_id, total_deposited, withdrawable_balance to profiles
- Free members can't withdraw free earnings; only referral/deposit-based earnings
- Mining becomes automatic based on active plan's mining rate
*/

-- Add new columns to profiles
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS plan_id uuid;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS total_deposited numeric DEFAULT 0;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS withdrawable_balance numeric DEFAULT 0;

-- Investment plans table
CREATE TABLE IF NOT EXISTS investment_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  description text NOT NULL,
  mining_rate numeric NOT NULL,          -- MNX per hour
  price numeric NOT NULL,                -- deposit required to activate
  daily_roi numeric NOT NULL DEFAULT 0,  -- percentage return per day
  duration_days int NOT NULL DEFAULT 0,  -- 0 = permanent
  is_active boolean DEFAULT true,
  sort_order int DEFAULT 0,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE investment_plans ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon_select_plans" ON investment_plans;
CREATE POLICY "anon_select_plans" ON investment_plans FOR SELECT
  TO anon, authenticated USING (true);

-- User plan purchases (active investments)
CREATE TABLE IF NOT EXISTS user_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  plan_id uuid NOT NULL REFERENCES investment_plans(id),
  amount_paid numeric NOT NULL,
  mining_rate numeric NOT NULL,          -- snapshot of plan rate at purchase
  started_at timestamptz DEFAULT now(),
  expires_at timestamptz,
  is_active boolean DEFAULT true,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE user_plans ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon_select_user_plans" ON user_plans;
CREATE POLICY "anon_select_user_plans" ON user_plans FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_user_plans" ON user_plans;
CREATE POLICY "anon_insert_user_plans" ON user_plans FOR INSERT
  TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "anon_update_user_plans" ON user_plans;
CREATE POLICY "anon_update_user_plans" ON user_plans FOR UPDATE
  TO anon, authenticated USING (true) WITH CHECK (true);

-- Add plan_id foreign key
ALTER TABLE profiles
  ADD CONSTRAINT fk_plan FOREIGN KEY (plan_id) REFERENCES investment_plans(id) ON DELETE SET NULL;

-- Insert 10 investment plans (sorted by price/rate)
INSERT INTO investment_plans (name, description, mining_rate, price, daily_roi, duration_days, sort_order) VALUES
  ('Free Plan', 'Basic auto-mining for all members', 0.01, 0, 0, 0, 0),
  ('Starter', 'Boost your mining speed 5x', 0.05, 5, 1.5, 30, 1),
  ('Bronze', 'Solid mining with daily ROI', 0.15, 15, 2.0, 30, 2),
  ('Silver', 'Faster mining + higher returns', 0.30, 30, 2.5, 45, 3),
  ('Gold', 'Premium mining speed', 0.60, 50, 3.0, 45, 4),
  ('Platinum', 'Elite tier with great ROI', 1.20, 100, 3.5, 60, 5),
  ('Diamond', 'Top-tier mining power', 2.50, 250, 4.0, 60, 6),
  ('Emerald', 'Ultra mining speed', 5.00, 500, 4.5, 90, 7),
  ('Ruby', 'Maximum mining potential', 10.00, 1000, 5.0, 90, 8),
  ('Whale', 'Ultimate whale-tier mining', 25.00, 5000, 6.0, 120, 9)
ON CONFLICT DO NOTHING;

-- Set all existing profiles to the Free Plan
UPDATE profiles SET plan_id = (SELECT id FROM investment_plans WHERE sort_order = 0 LIMIT 1)
WHERE plan_id IS NULL;

-- Function to purchase an investment plan
CREATE OR REPLACE FUNCTION purchase_plan(
  p_profile_id uuid,
  p_plan_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_profile RECORD;
  v_plan RECORD;
  v_expires_at timestamptz;
BEGIN
  SELECT * INTO v_profile FROM profiles WHERE id = p_profile_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  SELECT * INTO v_plan FROM investment_plans WHERE id = p_plan_id AND is_active = true;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Plan not found');
  END IF;

  -- Free plan: just assign
  IF v_plan.price = 0 THEN
    UPDATE profiles SET plan_id = p_plan_id WHERE id = p_profile_id;
    RETURN jsonb_build_object('success', true, 'plan', v_plan.name);
  END IF;

  -- Check sufficient balance
  IF v_profile.balance < v_plan.price THEN
    RETURN jsonb_build_object('error', 'Insufficient balance', 'required', v_plan.price);
  END IF;

  -- Deduct from balance
  UPDATE profiles
  SET balance = balance - v_plan.price,
      total_deposited = total_deposited + v_plan.price,
      plan_id = p_plan_id,
      withdrawable_balance = withdrawable_balance + v_plan.price
  WHERE id = p_profile_id;

  -- Set expiry
  IF v_plan.duration_days > 0 THEN
    v_expires_at := now() + (v_plan.duration_days || ' days')::interval;
  ELSE
    v_expires_at := NULL;
  END IF;

  -- Record the plan purchase
  INSERT INTO user_plans (profile_id, plan_id, amount_paid, mining_rate, expires_at)
  VALUES (p_profile_id, p_plan_id, v_plan.price, v_plan.mining_rate, v_expires_at);

  -- Transaction record
  INSERT INTO transactions (profile_id, type, amount, status, description)
  VALUES (p_profile_id, 'deposit', -v_plan.price, 'completed', 'Investment: ' || v_plan.name);

  RETURN jsonb_build_object('success', true, 'plan', v_plan.name);
END;
$$;

-- Function to claim mining earnings (called periodically by client)
-- Calculates earnings based on time elapsed * current plan mining rate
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

  -- Get current plan
  SELECT * INTO v_plan FROM investment_plans WHERE id = v_profile.plan_id AND is_active = true;
  IF NOT FOUND THEN
    -- Default to free plan
    SELECT * INTO v_plan FROM investment_plans WHERE sort_order = 0 LIMIT 1;
  END IF;

  -- Calculate elapsed hours since last mine
  v_elapsed_hours := EXTRACT(EPOCH FROM (v_now - COALESCE(v_profile.last_mine_at, v_profile.created_at))) / 3600.0;

  -- Cap at 24 hours of accumulated mining
  IF v_elapsed_hours > 24 THEN
    v_elapsed_hours := 24;
  END IF;

  -- Calculate earnings: rate per hour * hours elapsed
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

-- Function to process withdrawal with free-member restriction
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

  -- Free members (no deposit) can only withdraw their withdrawable_balance
  IF v_profile.total_deposited = 0 THEN
    IF v_profile.withdrawable_balance < p_amount THEN
      RETURN jsonb_build_object(
        'error', 'Free members can only withdraw earnings from deposits or referrals. Make a deposit to unlock withdrawals.',
        'withdrawable', v_profile.withdrawable_balance
      );
    END IF;
  END IF;

  -- Check minimum withdrawal
  IF p_amount < v_min_withdrawal THEN
    RETURN jsonb_build_object('error', 'Minimum withdrawal is 10 MNX', 'min', v_min_withdrawal);
  END IF;

  -- Check balance
  IF v_profile.balance < p_amount THEN
    RETURN jsonb_build_object('error', 'Insufficient balance');
  END IF;

  -- Process withdrawal
  UPDATE profiles
  SET balance = balance - p_amount,
      withdrawable_balance = GREATEST(withdrawable_balance - p_amount, 0)
  WHERE id = p_profile_id;

  INSERT INTO transactions (profile_id, type, amount, status, description)
  VALUES (p_profile_id, 'withdraw', -p_amount, 'pending', 'Withdrawal to ' || p_wallet);

  RETURN jsonb_build_object('success', true);
END;
$$;
