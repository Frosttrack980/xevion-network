-- Lock down direct table access: the app uses SECURITY DEFINER functions for all mutations.
-- Revoke INSERT/UPDATE/DELETE from anon and authenticated on tables where mutations
-- should only go through RPC functions, not direct table access.
-- Keep SELECT where the frontend needs to read data, and keep INSERT on profiles
-- (for initial profile creation) and deposit_verifications (for deposit submission).

-- profiles: frontend needs SELECT and INSERT (create profile), but UPDATE/DELETE go through RPC
REVOKE UPDATE ON profiles FROM anon, authenticated;
REVOKE DELETE ON profiles FROM authenticated;
GRANT UPDATE (username, first_name, last_name, photo_url) ON profiles TO anon, authenticated;

-- transactions: only written by SECURITY DEFINER functions
REVOKE INSERT, UPDATE, DELETE ON transactions FROM anon, authenticated;

-- task_completions: only written by complete_task RPC
REVOKE INSERT, UPDATE, DELETE ON task_completions FROM anon, authenticated;

-- referrals: only written by apply_referral RPC
REVOKE INSERT, UPDATE, DELETE ON referrals FROM anon, authenticated;

-- user_plans: only written by purchase_plan RPC
REVOKE INSERT, UPDATE, DELETE ON user_plans FROM anon, authenticated;

-- wallet_connections: only written by connect_wallet RPC
REVOKE INSERT, UPDATE, DELETE ON wallet_connections FROM anon, authenticated;

-- withdrawal_requests: only written by request_withdrawal RPC
REVOKE INSERT, UPDATE, DELETE ON withdrawal_requests FROM anon, authenticated;

-- deposit_referral_bonuses: only written by credit_verified_deposit RPC
REVOKE INSERT, UPDATE, DELETE ON deposit_referral_bonuses FROM anon, authenticated;

-- investment_plans: read-only from frontend, admin manages via service role
REVOKE INSERT, UPDATE, DELETE ON investment_plans FROM anon, authenticated;

-- tasks: read-only from frontend, admin manages via service role
REVOKE INSERT, UPDATE, DELETE ON tasks FROM anon, authenticated;

-- spin_prizes: read-only from frontend
REVOKE INSERT, UPDATE, DELETE ON spin_prizes FROM anon, authenticated;

-- spin_plan_prizes: admin-only
REVOKE INSERT, UPDATE, DELETE ON spin_plan_prizes FROM anon, authenticated;

-- deposit_verifications: keep INSERT (frontend submits deposits), remove UPDATE/DELETE
REVOKE UPDATE, DELETE ON deposit_verifications FROM anon, authenticated;
