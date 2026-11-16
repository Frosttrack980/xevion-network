/*
# Preserve the reward amount for every task completion

1. Purpose
- Keep the exact MNX amount awarded when a user completes a task.
- Prevent historical task records from changing when an administrator edits the task's current reward.

2. Modified Tables
- `task_completions`
  - Adds nullable `reward` numeric column containing the amount awarded for that completion.
  - Existing rows are backfilled from their matching task transaction when available, with the task reward as a safe fallback.

3. Functions and Triggers
- Adds a trigger function that snapshots `tasks.reward` whenever a new completion is inserted.
- Updates `get_my_task_completions` to return the saved reward amount.

4. Security
- The trigger function runs with a fixed `public` search path.
- Existing access controls and completion rules remain unchanged.

5. Important Notes
- No rows are deleted and no existing balances or transactions are changed.
- Historical rewards are read from the transaction created at completion time, so users who received 0.5 MNX remain recorded as receiving 0.5 MNX even if the task now pays 5 MNX.
*/

ALTER TABLE public.task_completions
  ADD COLUMN IF NOT EXISTS reward numeric(20, 6);

UPDATE public.task_completions tc
SET reward = COALESCE(
  (
    SELECT tr.amount
    FROM public.transactions tr
    JOIN public.tasks t ON t.id = tc.task_id
    WHERE tr.profile_id = tc.profile_id
      AND tr.type = 'task'
      AND tr.description = 'Task: ' || t.title
      AND tr.created_at = tc.completed_at
    ORDER BY tr.created_at
    LIMIT 1
  ),
  (SELECT t.reward FROM public.tasks t WHERE t.id = tc.task_id)
)
WHERE tc.reward IS NULL;

CREATE OR REPLACE FUNCTION public.snapshot_task_completion_reward()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.reward IS NULL THEN
    SELECT reward INTO NEW.reward
    FROM public.tasks
    WHERE id = NEW.task_id;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS snapshot_task_completion_reward ON public.task_completions;
CREATE TRIGGER snapshot_task_completion_reward
BEFORE INSERT ON public.task_completions
FOR EACH ROW
EXECUTE FUNCTION public.snapshot_task_completion_reward();

DROP FUNCTION IF EXISTS public.get_my_task_completions(uuid, bigint);

CREATE FUNCTION public.get_my_task_completions(p_profile_id uuid, p_tg_id bigint)
RETURNS TABLE(
  out_id uuid,
  out_profile_id uuid,
  out_task_id uuid,
  out_completed_at timestamptz,
  out_verified_at timestamptz,
  out_channel_id text,
  out_reward numeric
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles pp
    WHERE pp.id = p_profile_id AND pp.tg_id = p_tg_id
  ) THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT tc.id, tc.profile_id, tc.task_id, tc.completed_at, tc.verified_at, tc.channel_id, tc.reward
  FROM public.task_completions tc
  WHERE tc.profile_id = p_profile_id;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.get_my_task_completions(uuid, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_task_completions(uuid, bigint) TO anon, authenticated, service_role;