/*
# Add five completed swaps task

1. Purpose
- Add a one-time task that rewards 0.5 MNX after a user completes five swaps.
- Keep eligibility and reward crediting entirely inside the existing server-side task completion function.

2. Modified tables
- `tasks`
  - Adds or updates the active `Complete 5 Swaps` task.
  - Uses `verification_type = 'swap_count'` and `verification_requirement = 5`.
  - Sets the reward to 0.5 MNX and places the task after the deposit task.

3. Security changes
- The task can only be completed when the caller's Telegram ID matches the profile.
- The server counts only completed swap transactions belonging to that profile.
- The existing unique completion constraint makes the reward one-time and prevents duplicate credits.
- No client-provided swap count is trusted.

4. Important notes
- Existing user data and completed tasks are unchanged.
- No tables or columns are deleted or renamed.
- The task is available to users who have already completed five swaps, as well as users who reach five swaps later.
*/

ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS verification_type text,
  ADD COLUMN IF NOT EXISTS verification_requirement integer,
  ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 100;

UPDATE public.tasks
SET title = 'Complete 5 Swaps',
    description = 'Complete 5 swaps to earn a one-time reward',
    reward = 0.5000,
    action_url = '',
    icon = 'repeat-2',
    is_active = true,
    verification_type = 'swap_count',
    verification_requirement = 5,
    sort_order = 25
WHERE title = 'Complete 5 Swaps';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.tasks WHERE title = 'Complete 5 Swaps'
  ) THEN
    INSERT INTO public.tasks (
      title, description, reward, action_url, icon, is_active,
      verification_type, verification_requirement, sort_order
    ) VALUES (
      'Complete 5 Swaps',
      'Complete 5 swaps to earn a one-time reward',
      0.5000,
      '',
      'repeat-2',
      true,
      'swap_count',
      5,
      25
    );
  END IF;
END $$;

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
  v_task public.tasks%ROWTYPE;
  v_token public.task_verification_tokens%ROWTYPE;
  v_qualified_referrals integer;
  v_completed_swaps integer;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = p_profile_id AND tg_id = p_tg_id
  ) THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  SELECT * INTO v_task
  FROM public.tasks
  WHERE id = p_task_id AND is_active = true
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Task not found');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.task_completions
    WHERE profile_id = p_profile_id AND task_id = p_task_id
  ) THEN
    RETURN jsonb_build_object('error', 'Already completed');
  END IF;

  IF v_task.verification_type = 'channel_join' THEN
    IF p_verification_token IS NULL THEN
      RETURN jsonb_build_object('error', 'Channel verification required');
    END IF;

    SELECT * INTO v_token
    FROM public.task_verification_tokens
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

    UPDATE public.task_verification_tokens
    SET used = true
    WHERE id = p_verification_token;
  ELSIF v_task.verification_type = 'first_deposit' THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.deposit_verifications
      WHERE profile_id = p_profile_id
        AND status = 'confirmed'
        AND credited = true
        AND amount > 0
    ) THEN
      RETURN jsonb_build_object('error', 'Complete and verify a deposit first');
    END IF;
  ELSIF v_task.verification_type = 'referral_deposit_count' THEN
    SELECT count(DISTINCT r.referred_id)::integer
    INTO v_qualified_referrals
    FROM public.referrals r
    INNER JOIN public.profiles referred_profile
      ON referred_profile.id = r.referred_id
    WHERE r.referrer_id = p_profile_id
      AND EXISTS (
        SELECT 1
        FROM public.deposit_verifications d
        WHERE d.profile_id = referred_profile.id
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
  ELSIF v_task.verification_type = 'swap_count' THEN
    SELECT count(*)::integer
    INTO v_completed_swaps
    FROM public.swap_transactions
    WHERE profile_id = p_profile_id
      AND status = 'completed';

    IF v_completed_swaps < COALESCE(v_task.verification_requirement, 0) THEN
      RETURN jsonb_build_object(
        'error', format(
          'Complete %s swaps to unlock this reward',
          v_task.verification_requirement
        ),
        'completed_swaps', v_completed_swaps,
        'required_swaps', v_task.verification_requirement
      );
    END IF;
  END IF;

  INSERT INTO public.task_completions (profile_id, task_id, verified_at)
  VALUES (
    p_profile_id,
    p_task_id,
    CASE WHEN v_task.verification_type IS NOT NULL THEN now() ELSE NULL END
  );

  UPDATE public.profiles
  SET balance = balance + v_task.reward,
      withdrawable_balance = withdrawable_balance + v_task.reward
  WHERE id = p_profile_id;

  INSERT INTO public.transactions (profile_id, type, amount, status, description)
  VALUES (p_profile_id, 'task', v_task.reward, 'completed', 'Task: ' || v_task.title);

  RETURN jsonb_build_object('success', true, 'reward', v_task.reward);
EXCEPTION
  WHEN unique_violation THEN
    RETURN jsonb_build_object('error', 'Already completed');
END;
$function$;

ALTER FUNCTION public.complete_task(uuid, uuid, bigint, uuid) SET search_path TO 'public';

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

ALTER FUNCTION public.complete_task(uuid, uuid, bigint) SET search_path TO 'public';

REVOKE EXECUTE ON FUNCTION public.complete_task(uuid, uuid, bigint) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.complete_task(uuid, uuid, bigint, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.complete_task(uuid, uuid, bigint) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_task(uuid, uuid, bigint, uuid) TO anon, authenticated;
