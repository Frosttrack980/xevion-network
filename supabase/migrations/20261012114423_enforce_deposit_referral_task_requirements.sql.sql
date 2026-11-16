/*
# Enforce deposit and qualified-referral task requirements

1. Purpose
- Prevent users from receiving deposit or referral task rewards before the required activity is genuinely completed.
- Keep all reward eligibility checks inside the database function, because browser-side checks can be bypassed.

2. Task metadata
- Adds `verification_requirement` to `tasks` for numeric requirements such as 3, 10, or 50 qualified referrals.
- Marks the existing deposit task as `first_deposit`.
- Marks the existing referral tasks as `referral_deposit_count` with their required counts.

3. Security changes
- Removes legacy `complete_task` overloads that could bypass task requirements.
- Keeps a Telegram-ID ownership check for every completion.
- Requires a confirmed, credited deposit for the first-deposit task.
- Counts only referred profiles with confirmed, credited deposits for referral task rewards.
- Preserves the existing one-time channel verification token requirement.

4. Compatibility
- The three-argument `complete_task` RPC remains available for ordinary tasks.
- The four-argument form is used for channel tasks and requires a valid verification token.
- Existing task completions and balances are not changed.
*/

ALTER TABLE tasks
  ADD COLUMN IF NOT EXISTS verification_requirement integer DEFAULT NULL;

UPDATE tasks
SET verification_type = 'referral_deposit_count',
    verification_requirement = CASE
      WHEN title = 'Invite 3 friends' THEN 3
      WHEN title = 'Invite 10 friends' THEN 10
      WHEN title = 'Invite 50 friends' THEN 50
      ELSE verification_requirement
    END
WHERE title IN ('Invite 3 friends', 'Invite 10 friends', 'Invite 50 friends');

UPDATE tasks
SET verification_type = 'first_deposit',
    verification_requirement = 1
WHERE title = 'Complete first deposit';

DROP FUNCTION IF EXISTS public.complete_task(uuid, uuid);
DROP FUNCTION IF EXISTS public.complete_task(uuid, uuid, bigint);
DROP FUNCTION IF EXISTS public.complete_task(uuid, uuid, bigint, uuid);

CREATE OR REPLACE FUNCTION public.complete_task(
  p_profile_id uuid,
  p_task_id uuid,
  p_tg_id bigint,
  p_verification_token uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_task RECORD;
  v_profile RECORD;
  v_token RECORD;
  v_qualified_referrals integer;
BEGIN
  SELECT * INTO v_profile
  FROM profiles
  WHERE id = p_profile_id AND tg_id = p_tg_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  SELECT * INTO v_task
  FROM tasks
  WHERE id = p_task_id AND is_active = true;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Task not found');
  END IF;

  IF EXISTS (
    SELECT 1 FROM task_completions
    WHERE profile_id = p_profile_id AND task_id = p_task_id
  ) THEN
    RETURN jsonb_build_object('error', 'Already completed');
  END IF;

  IF v_task.verification_type = 'channel_join' THEN
    IF p_verification_token IS NULL THEN
      RETURN jsonb_build_object('error', 'Channel verification required');
    END IF;

    SELECT * INTO v_token
    FROM task_verification_tokens
    WHERE id = p_verification_token
      AND profile_id = p_profile_id
      AND task_id = p_task_id
      AND tg_id = p_tg_id
      AND used = false
      AND created_at > now() - interval '5 minutes'
    FOR UPDATE;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('error', 'Invalid or expired verification token');
    END IF;

    UPDATE task_verification_tokens
    SET used = true
    WHERE id = p_verification_token;
  ELSIF v_task.verification_type = 'first_deposit' THEN
    IF NOT EXISTS (
      SELECT 1
      FROM deposit_verifications
      WHERE profile_id = p_profile_id
        AND status = 'confirmed'
        AND credited = true
        AND amount > 0
    ) THEN
      RETURN jsonb_build_object('error', 'Complete and verify a deposit first');
    END IF;
  ELSIF v_task.verification_type = 'referral_deposit_count' THEN
    SELECT count(*)::integer INTO v_qualified_referrals
    FROM referrals r
    WHERE r.referrer_id = p_profile_id
      AND EXISTS (
        SELECT 1
        FROM deposit_verifications d
        WHERE d.profile_id = r.referred_id
          AND d.status = 'confirmed'
          AND d.credited = true
          AND d.amount > 0
      );

    IF v_qualified_referrals < COALESCE(v_task.verification_requirement, 0) THEN
      RETURN jsonb_build_object(
        'error', format(
          'You need %s qualified referrals who complete a verified deposit',
          v_task.verification_requirement
        ),
        'qualified_referrals', v_qualified_referrals,
        'required_referrals', v_task.verification_requirement
      );
    END IF;
  END IF;

  INSERT INTO task_completions (profile_id, task_id, verified_at)
  VALUES (
    p_profile_id,
    p_task_id,
    CASE WHEN v_task.verification_type IS NOT NULL THEN now() ELSE NULL END
  );

  UPDATE profiles
  SET balance = balance + v_task.reward,
      withdrawable_balance = withdrawable_balance + v_task.reward
  WHERE id = p_profile_id;

  INSERT INTO transactions (profile_id, type, amount, status, description)
  VALUES (p_profile_id, 'task', v_task.reward, 'completed', 'Task: ' || v_task.title);

  RETURN jsonb_build_object('success', true, 'reward', v_task.reward);
END;
$function$;

CREATE OR REPLACE FUNCTION public.complete_task(
  p_profile_id uuid,
  p_task_id uuid,
  p_tg_id bigint
)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT public.complete_task(p_profile_id, p_task_id, p_tg_id, NULL::uuid);
$function$;

REVOKE EXECUTE ON FUNCTION public.complete_task(uuid, uuid, bigint, uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.complete_task(uuid, uuid, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_task(uuid, uuid, bigint, uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_task(uuid, uuid, bigint) TO anon, authenticated;
