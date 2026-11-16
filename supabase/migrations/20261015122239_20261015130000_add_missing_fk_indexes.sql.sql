-- Add missing FK indexes for performance
-- These cover foreign key columns that the performance advisor flagged

CREATE INDEX IF NOT EXISTS idx_notification_campaigns_target_profile_id
  ON notification_campaigns(target_profile_id);

CREATE INDEX IF NOT EXISTS idx_profiles_referred_by
  ON profiles(referred_by);

CREATE INDEX IF NOT EXISTS idx_spin_plan_prizes_prize_id
  ON spin_plan_prizes(prize_id);

CREATE INDEX IF NOT EXISTS idx_task_verification_tokens_profile_id
  ON task_verification_tokens(profile_id);

CREATE INDEX IF NOT EXISTS idx_task_verification_tokens_task_id
  ON task_verification_tokens(task_id);

CREATE INDEX IF NOT EXISTS idx_user_plans_plan_id
  ON user_plans(plan_id);
