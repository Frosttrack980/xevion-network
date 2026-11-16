-- Add missing indexes for foreign keys to improve query performance

CREATE INDEX IF NOT EXISTS idx_deposit_referral_bonuses_referred_id ON deposit_referral_bonuses(referred_id);
CREATE INDEX IF NOT EXISTS idx_deposit_referral_bonuses_referrer_id ON deposit_referral_bonuses(referrer_id);
CREATE INDEX IF NOT EXISTS idx_profiles_plan_id ON profiles(plan_id);
CREATE INDEX IF NOT EXISTS idx_referrals_referred_id ON referrals(referred_id);
CREATE INDEX IF NOT EXISTS idx_spin_history_profile_id ON spin_history(profile_id);
CREATE INDEX IF NOT EXISTS idx_task_completions_task_id ON task_completions(task_id);
CREATE INDEX IF NOT EXISTS idx_transactions_profile_id ON transactions(profile_id);
CREATE INDEX IF NOT EXISTS idx_user_plans_profile_id ON user_plans(profile_id);
CREATE INDEX IF NOT EXISTS idx_wallet_connections_profile_id ON wallet_connections(profile_id);
CREATE INDEX IF NOT EXISTS idx_withdrawal_requests_profile_id ON withdrawal_requests(profile_id);
CREATE INDEX IF NOT EXISTS idx_deposit_verifications_profile_id ON deposit_verifications(profile_id);
