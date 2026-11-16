/*
# Add "Join our Promotor Channel" join-request task

1. New Tables
- `channel_join_requests`: one row per Telegram account and channel that sent a join request. Filled by the Telegram webhook when Telegram reports a join request. Never approved by the bot.

2. Modified Tables
- `task_completions`: new nullable `channel_id` column that stores which channel a join-request completion was for. Old completions keep NULL.
- `task_completions` unique rule changed from (profile, task) to (profile, task, channel), with NULLS NOT DISTINCT. This lets an admin change a task's channel and re-open it for everyone, while toggling a task off and on keeps existing completions.

3. Functions
- `complete_task`, `create_task_verification_token`: support the new `channel_join_request` type. Completion is blocked only when the same profile already completed the task for the current channel.
- `get_my_task_completions`: also returns the channel of each completion.

4. New Task
- "Join our Promotor Channel", 0.5 MNX, channel -1004404231326, active. Inserted only if no task with that title exists.

5. Security
- `channel_join_requests` has RLS enabled and no policies. Only the service role (edge functions) can read or write it.

6. Notes
- No data is dropped or changed. Existing completions keep their values.
*/

CREATE TABLE IF NOT EXISTS public.channel_join_requests (
  tg_id bigint NOT NULL,
  chat_id text NOT NULL,
  username text,
  requested_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tg_id, chat_id)
);

ALTER TABLE public.channel_join_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.channel_join_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.channel_join_requests TO service_role;

ALTER TABLE public.task_completions ADD COLUMN IF NOT EXISTS channel_id text;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.task_completions'::regclass
      AND conname = 'task_completions_profile_id_task_id_key'
  ) THEN
    ALTER TABLE public.task_completions DROP CONSTRAINT task_completions_profile_id_task_id_key;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.task_completions'::regclass
      AND conname = 'task_completions_profile_task_channel_key'
  ) THEN
    ALTER TABLE public.task_completions
      ADD CONSTRAINT task_completions_profile_task_channel_key
      UNIQUE NULLS NOT DISTINCT (profile_id, task_id, channel_id);
  END IF;
END $$;

INSERT INTO public.tasks (title, description, reward, action_url, icon, is_active, verification_type, verification_channel_id, sort_order)
SELECT 'Join our Promotor Channel', 'Send a join request to our Promotor channel', 0.5, NULL, 'users', true, 'channel_join_request', '-1004404231326', 15
WHERE NOT EXISTS (SELECT 1 FROM public.tasks WHERE title = 'Join our Promotor Channel');

CREATE OR REPLACE FUNCTION public.create_task_verification_token(p_profile_id uuid, p_task_id uuid, p_tg_id bigint)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
v_token uuid;
v_task public.tasks%ROWTYPE;
BEGIN
PERFORM 1 FROM profiles WHERE id = p_profile_id AND tg_id = p_tg_id;
IF NOT FOUND THEN
RETURN NULL;
END IF;

SELECT * INTO v_task FROM tasks
WHERE id = p_task_id
AND is_active = true
AND verification_type IN ('channel_join', 'channel_join_request');
IF NOT FOUND THEN
RETURN NULL;
END IF;

IF EXISTS (
SELECT 1 FROM task_completions
WHERE profile_id = p_profile_id
AND task_id = p_task_id
AND (v_task.verification_type = 'channel_join' OR channel_id = v_task.verification_channel_id)
) THEN
RETURN NULL;
END IF;

INSERT INTO task_verification_tokens (profile_id, task_id, tg_id)
VALUES (p_profile_id, p_task_id, p_tg_id)
RETURNING id INTO v_token;

RETURN v_token;
END;
$function$;

CREATE OR REPLACE FUNCTION public.complete_task(p_profile_id uuid, p_task_id uuid, p_tg_id bigint, p_verification_token uuid DEFAULT NULL::uuid)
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
WHERE profile_id = p_profile_id
AND task_id = p_task_id
AND (v_task.verification_type IS DISTINCT FROM 'channel_join_request' OR channel_id = v_task.verification_channel_id)
) THEN
RETURN jsonb_build_object('error', 'Already completed');
END IF;

IF v_task.verification_type IN ('channel_join', 'channel_join_request') THEN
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

INSERT INTO public.task_completions (profile_id, task_id, verified_at, channel_id)
VALUES (
p_profile_id,
p_task_id,
CASE WHEN v_task.verification_type IS NOT NULL THEN now() ELSE NULL END,
CASE WHEN v_task.verification_type = 'channel_join_request' THEN v_task.verification_channel_id ELSE NULL END
);

UPDATE public.profiles
SET balance = balance + v_task.reward,
withdrawable_balance = withdrawable_balance + v_task.reward,
eligible_mnx = eligible_mnx + v_task.reward
WHERE id = p_profile_id;

INSERT INTO public.transactions (profile_id, type, amount, status, description)
VALUES (p_profile_id, 'task', v_task.reward, 'completed', 'Task: ' || v_task.title);

RETURN jsonb_build_object('success', true, 'reward', v_task.reward);
EXCEPTION
WHEN unique_violation THEN
RETURN jsonb_build_object('error', 'Already completed');
END;
$function$;

DROP FUNCTION IF EXISTS public.get_my_task_completions(uuid, bigint);

CREATE FUNCTION public.get_my_task_completions(p_profile_id uuid, p_tg_id bigint)
 RETURNS TABLE(out_id uuid, out_profile_id uuid, out_task_id uuid, out_completed_at timestamp with time zone, out_verified_at timestamp with time zone, out_channel_id text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
IF NOT EXISTS (SELECT 1 FROM public.profiles pp WHERE pp.id = p_profile_id AND pp.tg_id = p_tg_id) THEN RETURN; END IF;
RETURN QUERY SELECT t.id, t.profile_id, t.task_id, t.completed_at, t.verified_at, t.channel_id
FROM public.task_completions t WHERE t.profile_id = p_profile_id;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.get_my_task_completions(uuid, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_task_completions(uuid, bigint) TO anon, authenticated, service_role;
