/*
# Require a paid withdrawal before awarding the first-withdrawal task reward

1. Purpose
- Prevent users from claiming the first-withdrawal task reward before a withdrawal has actually succeeded.
- Make the server-side task completion rule match the task's wording: "Complete first withdrawal".

2. Modified Data
- `tasks`
  - Sets the existing `Complete first withdrawal` task's `verification_type` to `first_withdrawal` when it is currently unset.
- Existing `task_completions`, balances, and transactions are preserved unchanged.

3. Function Changes
- Updates `public.complete_task(uuid, uuid, bigint, uuid)`.
- Requires at least one matching withdrawal request with `status = 'paid'` before completing a `first_withdrawal` task.
- The check is performed inside the security-definer function using the profile ID validated against the Telegram ID supplied to the function.

4. Security
- The reward gate is enforced on the server and cannot be bypassed by calling the RPC directly.
- Existing profile, duplicate-completion, channel, deposit, referral, and swap checks remain in place.
- Existing function execution grants are preserved by replacing the current function definition only.

5. Important Notes
- A withdrawal that is only pending, approved, or rejected does not qualify.
- Existing task completion records are not deleted or revoked by this change.
*/

UPDATE public.tasks
SET verification_type = 'first_withdrawal'
WHERE title = 'Complete first withdrawal'
  AND verification_type IS NULL;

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
