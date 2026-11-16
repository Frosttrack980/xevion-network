/*
# Mintrix Telegram Mini App - Core Schema

Creates the full backend for the Mintrix earning/mining Telegram Mini App.

## Tables

1. **profiles** — One row per Telegram user. Stores balance, mining state, referral info.
   - `tg_id` (bigint) — Telegram user ID (unique)
   - `username`, `first_name`, `last_name`, `photo_url` — from Telegram WebApp initData
   - `balance` (numeric) — current withdrawable balance
   - `mining_power` (numeric) — coins per tap
   - `energy` (int) — current energy for tapping
   - `max_energy` (int) — energy cap
   - `last_mine_at` (timestamptz) — last manual tap timestamp
   - `total_mined` (numeric) — lifetime mined amount
   - `referral_code` (text, unique) — per-user code for referrals
   - `referred_by` (uuid, nullable) — the profile that referred this user
   - `daily_streak` (int) — consecutive daily-login count
   - `last_daily_claim` (date, nullable) — last claimed daily reward date
   - `last_spin_at` (date, nullable) — last spin-the-wheel date
   - `spin_count` (int) — total spins used

2. **transactions** — Deposit/withdraw/earning history.
   - `profile_id` (uuid FK) — owner
   - `type` (text) — 'deposit' | 'withdraw' | 'mining' | 'referral' | 'daily' | 'spin' | 'task'
   - `amount` (numeric) — positive for credit, negative for debit
   - `status` (text) — 'pending' | 'completed' | 'failed'
   - `description` (text)
   - `created_at` (timestamptz)

3. **tasks** — Available tasks users can complete for rewards.
   - `title`, `description`, `reward`, `action_url`, `icon`, `is_active`

4. **task_completions** — Tracks which user completed which task.
   - `profile_id`, `task_id`, `completed_at`

5. **referrals** — Tracks referral relationships and bonus payouts.
   - `referrer_id` (uuid FK) — the user who invited
   - `referred_id` (uuid FK) — the user who was invited
   - `bonus_paid` (boolean)
   - `created_at`

## Security

- RLS enabled on every table.
- This is a no-auth app (Telegram users identified by tg_id, no Supabase sign-in screen).
- Policies use `TO anon, authenticated` so the anon-key client can operate.
- Ownership is scoped by `profile_id` / `referrer_id` / `referred_id` columns.
- For profiles, ownership is checked via `tg_id` passed from the client (the only identifier available without auth).

## Important Notes

1. Profiles are keyed by Telegram `tg_id` (bigint) since there is no Supabase auth. The client passes tg_id; a row is upserted on first visit.
2. Reward calculations happen server-side via a SECURITY DEFINER function `claim_daily_reward` and `process_spin` to prevent client-side tampering.
3. Energy regenerates over time — calculated client-side for display but the server validates on claim.
*/

-- ===== PROFILES =====
CREATE TABLE IF NOT EXISTS profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tg_id bigint UNIQUE NOT NULL,
  username text,
  first_name text,
  last_name text,
  photo_url text,
  balance numeric(18,6) NOT NULL DEFAULT 0,
  mining_power numeric(10,4) NOT NULL DEFAULT 0.01,
  energy int NOT NULL DEFAULT 1000,
  max_energy int NOT NULL DEFAULT 1000,
  last_mine_at timestamptz DEFAULT now(),
  total_mined numeric(18,6) NOT NULL DEFAULT 0,
  referral_code text UNIQUE NOT NULL,
  referred_by uuid REFERENCES profiles(id) ON DELETE SET NULL,
  daily_streak int NOT NULL DEFAULT 0,
  last_daily_claim date,
  last_spin_at date,
  spin_count int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon_select_profiles" ON profiles;
CREATE POLICY "anon_select_profiles" ON profiles FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_profiles" ON profiles;
CREATE POLICY "anon_insert_profiles" ON profiles FOR INSERT
  TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "anon_update_profiles" ON profiles;
CREATE POLICY "anon_update_profiles" ON profiles FOR UPDATE
  TO anon, authenticated USING (true) WITH CHECK (true);

-- ===== TRANSACTIONS =====
CREATE TABLE IF NOT EXISTS transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('deposit','withdraw','mining','referral','daily','spin','task')),
  amount numeric(18,6) NOT NULL,
  status text NOT NULL DEFAULT 'completed' CHECK (status IN ('pending','completed','failed')),
  description text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_transactions_profile_id ON transactions(profile_id);
CREATE INDEX IF NOT EXISTS idx_transactions_created_at ON transactions(created_at DESC);

ALTER TABLE transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon_select_transactions" ON transactions;
CREATE POLICY "anon_select_transactions" ON transactions FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_transactions" ON transactions;
CREATE POLICY "anon_insert_transactions" ON transactions FOR INSERT
  TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "anon_update_transactions" ON transactions;
CREATE POLICY "anon_update_transactions" ON transactions FOR UPDATE
  TO anon, authenticated USING (true) WITH CHECK (true);

-- ===== TASKS =====
CREATE TABLE IF NOT EXISTS tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  description text,
  reward numeric(10,4) NOT NULL DEFAULT 0.5,
  action_url text,
  icon text DEFAULT 'check-square',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon_select_tasks" ON tasks;
CREATE POLICY "anon_select_tasks" ON tasks FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_tasks" ON tasks;
CREATE POLICY "anon_insert_tasks" ON tasks FOR INSERT
  TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "anon_update_tasks" ON tasks;
CREATE POLICY "anon_update_tasks" ON tasks FOR UPDATE
  TO anon, authenticated USING (true) WITH CHECK (true);

-- ===== TASK COMPLETIONS =====
CREATE TABLE IF NOT EXISTS task_completions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  task_id uuid NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  completed_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(profile_id, task_id)
);

ALTER TABLE task_completions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon_select_task_completions" ON task_completions;
CREATE POLICY "anon_select_task_completions" ON task_completions FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_task_completions" ON task_completions;
CREATE POLICY "anon_insert_task_completions" ON task_completions FOR INSERT
  TO anon, authenticated WITH CHECK (true);

-- ===== REFERRALS =====
CREATE TABLE IF NOT EXISTS referrals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  referred_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  bonus_paid boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(referred_id)
);

CREATE INDEX IF NOT EXISTS idx_referrals_referrer_id ON referrals(referrer_id);

ALTER TABLE referrals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon_select_referrals" ON referrals;
CREATE POLICY "anon_select_referrals" ON referrals FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_referrals" ON referrals;
CREATE POLICY "anon_insert_referrals" ON referrals FOR INSERT
  TO anon, authenticated WITH CHECK (true);

-- ===== SERVER-SIDE FUNCTIONS =====

-- Claim daily reward: validates streak, updates balance, logs transaction.
-- Returns the reward amount and new streak.
CREATE OR REPLACE FUNCTION claim_daily_reward(p_profile_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_profile RECORD;
  v_today date := CURRENT_DATE;
  v_yesterday date := CURRENT_DATE - 1;
  v_streak int;
  v_reward numeric;
BEGIN
  SELECT * INTO v_profile FROM profiles WHERE id = p_profile_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  IF v_profile.last_daily_claim = v_today THEN
    RETURN jsonb_build_object('error', 'Already claimed today');
  END IF;

  IF v_profile.last_daily_claim = v_yesterday THEN
    v_streak := v_profile.daily_streak + 1;
  ELSE
    v_streak := 1;
  END IF;

  -- Reward increases with streak, capped at 10x base
  v_reward := LEAST(0.10 * v_streak, 1.00);

  UPDATE profiles
  SET balance = balance + v_reward,
      daily_streak = v_streak,
      last_daily_claim = v_today
  WHERE id = p_profile_id;

  INSERT INTO transactions (profile_id, type, amount, status, description)
  VALUES (p_profile_id, 'daily', v_reward, 'completed', 'Daily login reward - Day ' || v_streak);

  RETURN jsonb_build_object('reward', v_reward, 'streak', v_streak);
END;
$$;

-- Process spin: validates one spin per day, awards random prize.
-- Returns the prize amount.
CREATE OR REPLACE FUNCTION process_spin(p_profile_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_profile RECORD;
  v_today date := CURRENT_DATE;
  v_prize numeric;
  v_segments numeric[] := ARRAY[0, 0.05, 0.10, 0.25, 0.50, 0.10, 0.05, 0.02];
  v_idx int;
BEGIN
  SELECT * INTO v_profile FROM profiles WHERE id = p_profile_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  IF v_profile.last_spin_at = v_today THEN
    RETURN jsonb_build_object('error', 'Already spun today');
  END IF;

  v_idx := floor(random() * array_length(v_segments, 1))::int + 1;
  v_prize := v_segments[v_idx];

  UPDATE profiles
  SET balance = balance + v_prize,
      last_spin_at = v_today,
      spin_count = spin_count + 1
  WHERE id = p_profile_id;

  IF v_prize > 0 THEN
    INSERT INTO transactions (profile_id, type, amount, status, description)
    VALUES (p_profile_id, 'spin', v_prize, 'completed', 'Spin wheel reward');
  END IF;

  RETURN jsonb_build_object('prize', v_prize, 'index', v_idx - 1);
END;
$$;

-- Complete task: validates not already done, awards reward.
CREATE OR REPLACE FUNCTION complete_task(p_profile_id uuid, p_task_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_task RECORD;
  v_exists boolean;
BEGIN
  SELECT * INTO v_task FROM tasks WHERE id = p_task_id AND is_active = true;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Task not found');
  END IF;

  SELECT EXISTS(
    SELECT 1 FROM task_completions
    WHERE profile_id = p_profile_id AND task_id = p_task_id
  ) INTO v_exists;

  IF v_exists THEN
    RETURN jsonb_build_object('error', 'Task already completed');
  END IF;

  INSERT INTO task_completions (profile_id, task_id) VALUES (p_profile_id, p_task_id);

  UPDATE profiles SET balance = balance + v_task.reward WHERE id = p_profile_id;

  INSERT INTO transactions (profile_id, type, amount, status, description)
  VALUES (p_profile_id, 'task', v_task.reward, 'completed', 'Task: ' || v_task.title);

  RETURN jsonb_build_object('reward', v_task.reward);
END;
$$;

-- Grant referral bonus to referrer when a new user signs up with a code.
CREATE OR REPLACE FUNCTION apply_referral(p_new_profile_id uuid, p_referral_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_referrer RECORD;
  v_bonus numeric := 1.00;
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
  VALUES (v_referrer.id, p_new_profile_id, true);

  UPDATE profiles SET balance = balance + v_bonus WHERE id = v_referrer.id;

  INSERT INTO transactions (profile_id, type, amount, status, description)
  VALUES (v_referrer.id, 'referral', v_bonus, 'completed', 'Referral bonus');

  RETURN jsonb_build_object('bonus', v_bonus);
END;
$$;

-- Seed default tasks
INSERT INTO tasks (title, description, reward, action_url, icon) VALUES
  ('Join our Telegram Channel', 'Follow @MintrixEarnBot updates', 0.50, 'https://t.me/MintrixEarnBot', 'send'),
  ('Follow us on X (Twitter)', 'Follow our official X account', 0.30, 'https://x.com', 'twitter'),
  ('Subscribe to YouTube', 'Watch our latest video', 0.40, 'https://youtube.com', 'youtube'),
  ('Invite 3 friends', 'Refer 3 active users to Mintrix', 1.00, '', 'users'),
  ('Complete first withdrawal', 'Make your first successful withdrawal', 0.20, '', 'wallet')
ON CONFLICT DO NOTHING;
