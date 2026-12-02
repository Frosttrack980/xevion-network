/*
# Add normal referral milestone tasks (`referral_count`) & harden task completion verification

1. Purpose
- Support `verification_type = 'referral_count'` for normal referral milestone tasks where
  referred friends do NOT need to make a deposit. A referrer can claim the exact task reward
  only after reaching `verification_requirement` distinct referrals.
- Harden count-based checks (`referral_count`, `referral_deposit_count`, `swap_count`) so
  `verification_requirement` enforces at least 1 accomplishment (`GREATEST(COALESCE(..., 1), 1)`)
  and rejects unknown non-null `verification_type` values.
- Keep `public.complete_task(uuid, uuid, bigint, uuid)` locked down exclusively to `service_role`
  (called via verified Edge Functions).
*/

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

REVOKE ALL ON FUNCTION public.complete_task(uuid, uuid, bigint, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_task(uuid, uuid, bigint, uuid) TO service_role;
