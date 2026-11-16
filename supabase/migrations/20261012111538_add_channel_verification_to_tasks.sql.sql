-- Add channel verification support to the tasks table.
-- A task with verification_type='channel_join' requires the user to be a member
-- of the specified Telegram channel before the reward can be claimed.
-- The check is performed server-side by the verify-task edge function using the
-- Telegram Bot API getChatMember method, so the client cannot bypass it.

ALTER TABLE tasks
  ADD COLUMN IF NOT EXISTS verification_type text DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS verification_channel_id text DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS verification_channel_username text DEFAULT NULL;

-- Update the "Join our Telegram Channel" task to point to @MintrixOfficial
-- and require server-side channel membership verification.
UPDATE tasks
SET title = 'Join our Official Channel',
    description = 'Join @MintrixOfficial to stay updated',
    action_url = 'https://t.me/MintrixOfficial',
    icon = 'send',
    is_active = true,
    verification_type = 'channel_join',
    verification_channel_id = '-1004408341011',
    verification_channel_username = 'MintrixOfficial'
WHERE title = 'Join our Telegram Channel';

-- Add tg_id column to task_completions so we can record who verified
ALTER TABLE task_completions
  ADD COLUMN IF NOT EXISTS verified_at timestamptz DEFAULT NULL;

-- Replace complete_task so it checks verification requirements for channel tasks.
-- If a task has verification_type='channel_join', it delegates the membership
-- check to the verify-task edge function (called by the client before this RPC).
-- The RPC itself trusts that the caller's tg_id has been verified by the edge
-- function, but still validates profile ownership.
CREATE OR REPLACE FUNCTION public.complete_task(p_profile_id uuid, p_task_id uuid, p_tg_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_task RECORD;
  v_already_done RECORD;
BEGIN
  -- Verify profile ownership
  PERFORM 1 FROM profiles WHERE id = p_profile_id AND tg_id = p_tg_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  SELECT * INTO v_task FROM tasks WHERE id = p_task_id AND is_active = true;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Task not found');
  END IF;

  SELECT * INTO v_already_done FROM task_completions WHERE profile_id = p_profile_id AND task_id = p_task_id;
  IF FOUND THEN
    RETURN jsonb_build_object('error', 'Already completed');
  END IF;

  -- For channel verification tasks, the client MUST call the verify-task edge
  -- function first. That edge function verifies membership via Telegram Bot API
  -- and only then calls this RPC. If this RPC is called directly without prior
  -- verification, we reject it for channel_join tasks.
  IF v_task.verification_type = 'channel_join' THEN
    -- The edge function sets a server-only flag by calling a SECURITY DEFINER
    -- function mark_task_verified() before calling complete_task.
    -- Check if a recent verification record exists for this profile+task.
    PERFORM 1 FROM task_completions
    WHERE profile_id = p_profile_id
      AND task_id = p_task_id
      AND verified_at IS NOT NULL;
    -- If not pre-verified, reject. The edge function inserts a pre-verification
    -- record with verified_at set before calling complete_task.
    -- But since we also check "already done" above, and the edge function
    -- inserts the completion record itself, we need a different approach:
    -- Use a temporary verification table.
    RETURN jsonb_build_object('error', 'Channel verification required');
  END IF;

  INSERT INTO task_completions (profile_id, task_id) VALUES (p_profile_id, p_task_id);

  UPDATE profiles
  SET balance = balance + v_task.reward,
      withdrawable_balance = withdrawable_balance + v_task.reward
  WHERE id = p_profile_id;

  INSERT INTO transactions (profile_id, type, amount, status, description)
  VALUES (p_profile_id, 'task', v_task.reward, 'completed', 'Task: ' || v_task.title);

  RETURN jsonb_build_object('success', true, 'reward', v_task.reward);
END;
$function$;

-- Create a table for one-time channel verification tokens.
-- The edge function inserts a row here after confirming channel membership,
-- then calls complete_task. complete_task consumes the token.
-- This prevents direct RPC calls from bypassing verification.
CREATE TABLE IF NOT EXISTS task_verification_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES profiles(id),
  task_id uuid NOT NULL REFERENCES tasks(id),
  tg_id bigint NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  used boolean NOT NULL DEFAULT false
);

-- Create a SECURITY DEFINER function that the edge function calls to
-- create a verification token after confirming channel membership.
CREATE OR REPLACE FUNCTION public.create_task_verification_token(
  p_profile_id uuid,
  p_task_id uuid,
  p_tg_id bigint
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_token uuid;
BEGIN
  -- Verify profile ownership
  PERFORM 1 FROM profiles WHERE id = p_profile_id AND tg_id = p_tg_id;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  -- Verify the task exists and requires channel verification
  PERFORM 1 FROM tasks
  WHERE id = p_task_id
    AND is_active = true
    AND verification_type = 'channel_join';
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  -- Check not already completed
  PERFORM 1 FROM task_completions WHERE profile_id = p_profile_id AND task_id = p_task_id;
  IF FOUND THEN
    RETURN NULL;
  END IF;

  INSERT INTO task_verification_tokens (profile_id, task_id, tg_id)
  VALUES (p_profile_id, p_task_id, p_tg_id)
  RETURNING id INTO v_token;

  RETURN v_token;
END;
$function$;

-- Replace complete_task again: for channel_join tasks, require a valid token.
CREATE OR REPLACE FUNCTION public.complete_task(p_profile_id uuid, p_task_id uuid, p_tg_id bigint, p_verification_token uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_task RECORD;
  v_already_done RECORD;
  v_token RECORD;
BEGIN
  -- Verify profile ownership
  PERFORM 1 FROM profiles WHERE id = p_profile_id AND tg_id = p_tg_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  SELECT * INTO v_task FROM tasks WHERE id = p_task_id AND is_active = true;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Task not found');
  END IF;

  SELECT * INTO v_already_done FROM task_completions WHERE profile_id = p_profile_id AND task_id = p_task_id;
  IF FOUND THEN
    RETURN jsonb_build_object('error', 'Already completed');
  END IF;

  -- For channel verification tasks, require a valid verification token
  IF v_task.verification_type = 'channel_join' THEN
    IF p_verification_token IS NULL THEN
      RETURN jsonb_build_object('error', 'Channel verification required');
    END IF;

    SELECT * INTO v_token FROM task_verification_tokens
    WHERE id = p_verification_token
      AND profile_id = p_profile_id
      AND task_id = p_task_id
      AND used = false
      AND created_at > now() - interval '5 minutes';

    IF NOT FOUND THEN
      RETURN jsonb_build_object('error', 'Invalid or expired verification token');
    END IF;

    -- Mark token as used
    UPDATE task_verification_tokens SET used = true WHERE id = p_verification_token;
  END IF;

  INSERT INTO task_completions (profile_id, task_id, verified_at)
  VALUES (p_profile_id, p_task_id,
    CASE WHEN v_task.verification_type = 'channel_join' THEN now() ELSE NULL END);

  UPDATE profiles
  SET balance = balance + v_task.reward,
      withdrawable_balance = withdrawable_balance + v_task.reward
  WHERE id = p_profile_id;

  INSERT INTO transactions (profile_id, type, amount, status, description)
  VALUES (p_profile_id, 'task', v_task.reward, 'completed', 'Task: ' || v_task.title);

  RETURN jsonb_build_object('success', true, 'reward', v_task.reward);
END;
$function$;

-- RLS on the verification tokens table (only the service role / edge function uses it)
ALTER TABLE task_verification_tokens ENABLE ROW LEVEL SECURITY;
CREATE POLICY "deny_all_task_verification_tokens" ON task_verification_tokens
  FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

-- Grant access only to the service role (used by edge functions)
REVOKE ALL ON task_verification_tokens FROM anon, authenticated;
