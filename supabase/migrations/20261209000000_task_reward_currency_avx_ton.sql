/*
# Support AVX and TON reward currencies for tasks

1. Purpose
- Allow tasks to award either AVX (credited to `balance`, `withdrawable_balance`, `eligible_mnx`)
  or TON (credited to `ton_balance`, `eligible_ton`), without ever crediting the wrong balance or both.
- Preserve all existing tasks and completion records as AVX rewards by default.
- Snapshot `reward_currency` on `task_completions` alongside `reward` so editing a task later
  never alters historical completion records.
- Keep `complete_task` verification, security, and duplicate-claim protection intact.
*/

-- ============================================================
-- 1. Add reward_currency column to tasks (existing rows default to AVX)
-- ============================================================
ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS reward_currency text NOT NULL DEFAULT 'AVX';

UPDATE public.tasks
SET reward_currency = 'AVX'
WHERE reward_currency IS NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'tasks_reward_currency_check'
      AND conrelid = 'public.tasks'::regclass
  ) THEN
    ALTER TABLE public.tasks
      ADD CONSTRAINT tasks_reward_currency_check
      CHECK (reward_currency IN ('AVX', 'TON'));
  END IF;
END $$;

-- ============================================================
-- 2. Add & backfill reward_currency on task_completions
-- ============================================================
ALTER TABLE public.task_completions
  ADD COLUMN IF NOT EXISTS reward_currency text;

UPDATE public.task_completions tc
SET reward_currency = COALESCE(
  (
    SELECT CASE
      WHEN upper(tr.token) = 'TON' THEN 'TON'
      ELSE 'AVX'
    END
    FROM public.transactions tr
    JOIN public.tasks t ON t.id = tc.task_id
    WHERE tr.profile_id = tc.profile_id
      AND tr.type = 'task'
      AND tr.description = 'Task: ' || t.title
      AND tr.created_at = tc.completed_at
    ORDER BY tr.created_at
    LIMIT 1
  ),
  'AVX'
)
WHERE tc.reward_currency IS NULL;

ALTER TABLE public.task_completions
  ALTER COLUMN reward_currency SET DEFAULT 'AVX',
  ALTER COLUMN reward_currency SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'task_completions_reward_currency_check'
      AND conrelid = 'public.task_completions'::regclass
  ) THEN
    ALTER TABLE public.task_completions
      ADD CONSTRAINT task_completions_reward_currency_check
      CHECK (reward_currency IN ('AVX', 'TON'));
  END IF;
END $$;

-- ============================================================
-- 3. Snapshot both reward and reward_currency on task_completions insert
-- ============================================================
CREATE OR REPLACE FUNCTION public.snapshot_task_completion_reward()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_reward numeric;
  v_currency text;
BEGIN
  SELECT reward, COALESCE(reward_currency, 'AVX')
  INTO v_reward, v_currency
  FROM public.tasks
  WHERE id = NEW.task_id;

  IF NEW.reward IS NULL THEN
    NEW.reward := v_reward;
  END IF;

  IF NEW.reward_currency IS NULL THEN
    NEW.reward_currency := CASE
      WHEN upper(COALESCE(v_currency, 'AVX')) = 'TON' THEN 'TON'
      ELSE 'AVX'
    END;
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.snapshot_task_completion_reward() FROM PUBLIC, anon, authenticated;

-- ============================================================
-- 4. Return reward_currency from get_my_task_completions
-- ============================================================
DROP FUNCTION IF EXISTS public.get_my_task_completions(uuid, bigint);

CREATE FUNCTION public.get_my_task_completions(p_profile_id uuid, p_tg_id bigint)
RETURNS TABLE(
  out_id uuid,
  out_profile_id uuid,
  out_task_id uuid,
  out_completed_at timestamptz,
  out_verified_at timestamptz,
  out_channel_id text,
  out_reward numeric,
  out_reward_currency text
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
  SELECT
    tc.id,
    tc.profile_id,
    tc.task_id,
    tc.completed_at,
    tc.verified_at,
    tc.channel_id,
    tc.reward,
    COALESCE(tc.reward_currency, 'AVX')
  FROM public.task_completions tc
  WHERE tc.profile_id = p_profile_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_my_task_completions(uuid, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_task_completions(uuid, bigint) TO service_role;

-- ============================================================
-- 5. Update complete_task to credit AVX or TON balance exclusively
-- ============================================================
CREATE OR REPLACE FUNCTION public.complete_task(
  p_profile_id uuid,
  p_task_id uuid,
  p_tg_id bigint,
  p_verification_token uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_task public.tasks%ROWTYPE;
  v_token public.task_verification_tokens%ROWTYPE;
  v_required_count integer;
  v_total_referrals integer;
  v_qualified_referrals integer;
  v_completed_swaps integer;
  v_reward_currency text;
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

  ELSIF v_task.verification_type = 'first_withdrawal' THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.withdrawal_requests
      WHERE profile_id = p_profile_id
        AND status = 'paid'
    ) THEN
      RETURN jsonb_build_object('error', 'Complete a successful withdrawal first');
    END IF;

  ELSIF v_task.verification_type = 'referral_count' THEN
    v_required_count := GREATEST(COALESCE(v_task.verification_requirement, 1), 1);

    SELECT count(DISTINCT r.referred_id)::integer
    INTO v_total_referrals
    FROM public.referrals r
    INNER JOIN public.profiles referred_profile
      ON referred_profile.id = r.referred_id
    WHERE r.referrer_id = p_profile_id
      AND r.referred_id <> p_profile_id;

    IF v_total_referrals < v_required_count THEN
      RETURN jsonb_build_object(
        'error', format(
          'You need %s referrals to unlock this reward (%s/%s completed)',
          v_required_count,
          v_total_referrals,
          v_required_count
        ),
        'referrals_count', v_total_referrals,
        'required_referrals', v_required_count
      );
    END IF;

  ELSIF v_task.verification_type = 'referral_deposit_count' THEN
    v_required_count := GREATEST(COALESCE(v_task.verification_requirement, 1), 1);

    SELECT count(DISTINCT r.referred_id)::integer
    INTO v_qualified_referrals
    FROM public.referrals r
    INNER JOIN public.profiles referred_profile
      ON referred_profile.id = r.referred_id
    WHERE r.referrer_id = p_profile_id
      AND r.referred_id <> p_profile_id
      AND EXISTS (
        SELECT 1
        FROM public.deposit_verifications d
        WHERE d.profile_id = referred_profile.id
          AND d.status = 'confirmed'
          AND d.credited = true
          AND d.amount > 0
      );

    IF v_qualified_referrals < v_required_count THEN
      RETURN jsonb_build_object(
        'error', format(
          'You need %s qualified referrals who complete a verified deposit (%s/%s completed)',
          v_required_count,
          v_qualified_referrals,
          v_required_count
        ),
        'qualified_referrals', v_qualified_referrals,
        'required_referrals', v_required_count
      );
    END IF;

  ELSIF v_task.verification_type = 'swap_count' THEN
    v_required_count := GREATEST(COALESCE(v_task.verification_requirement, 1), 1);

    SELECT count(*)::integer
    INTO v_completed_swaps
    FROM public.swap_transactions
    WHERE profile_id = p_profile_id
      AND status = 'completed';

    IF v_completed_swaps < v_required_count THEN
      RETURN jsonb_build_object(
        'error', format(
          'Complete %s swaps to unlock this reward (%s/%s completed)',
          v_required_count,
          v_completed_swaps,
          v_required_count
        ),
        'completed_swaps', v_completed_swaps,
        'required_swaps', v_required_count
      );
    END IF;

  ELSIF v_task.verification_type IS NOT NULL THEN
    RETURN jsonb_build_object('error', 'Unsupported task verification type');
  END IF;

  v_reward_currency := CASE
    WHEN upper(COALESCE(v_task.reward_currency, 'AVX')) = 'TON' THEN 'TON'
    ELSE 'AVX'
  END;

  INSERT INTO public.task_completions (profile_id, task_id, verified_at, channel_id, reward, reward_currency)
  VALUES (
    p_profile_id,
    p_task_id,
    CASE WHEN v_task.verification_type IS NOT NULL THEN now() ELSE NULL END,
    CASE WHEN v_task.verification_type = 'channel_join_request' THEN v_task.verification_channel_id ELSE NULL END,
    v_task.reward,
    v_reward_currency
  );

  IF v_reward_currency = 'TON' THEN
    UPDATE public.profiles
    SET ton_balance = ton_balance + v_task.reward,
        eligible_ton = eligible_ton + v_task.reward
    WHERE id = p_profile_id;

    INSERT INTO public.transactions (profile_id, type, amount, status, description, token)
    VALUES (p_profile_id, 'task', v_task.reward, 'completed', 'Task: ' || v_task.title, 'TON');
  ELSE
    UPDATE public.profiles
    SET balance = balance + v_task.reward,
        withdrawable_balance = withdrawable_balance + v_task.reward,
        eligible_mnx = eligible_mnx + v_task.reward
    WHERE id = p_profile_id;

    INSERT INTO public.transactions (profile_id, type, amount, status, description, token)
    VALUES (p_profile_id, 'task', v_task.reward, 'completed', 'Task: ' || v_task.title, 'AVX');
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'reward', v_task.reward,
    'reward_currency', v_reward_currency
  );
EXCEPTION
  WHEN unique_violation THEN
    RETURN jsonb_build_object('error', 'Already completed');
END;
$function$;

REVOKE ALL ON FUNCTION public.complete_task(uuid, uuid, bigint, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_task(uuid, uuid, bigint, uuid) TO service_role;
