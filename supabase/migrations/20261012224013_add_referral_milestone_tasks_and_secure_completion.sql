/*
# Add referral milestone tasks and secure verified completion

1. Purpose
- Add configurable task ordering so the Tasks screen can place the first-deposit task immediately below the official-channel task.
- Add the requested Invite 25 Friends and Invite 100 Friends tasks.
- Ensure referral milestones count only unique referred profiles with a confirmed, credited, positive deposit.
- Ensure every task reward is granted server-side only after its requirement passes and only once per user.

2. Modified tables
- `tasks`
  - Adds `sort_order` for stable user-facing task order.
  - Adds two active referral milestone rows with editable `reward` values.
  - Updates descriptions and verification metadata for deposit and referral tasks.
- `referrals`
  - Existing unique `referred_id` constraint remains the one-referrer-per-user rule.
  - Referral application becomes idempotent and no longer pays a signup bonus.

3. Security changes
- Referral relationships can only be attached once to a profile and cannot self-refer.
- Referral task eligibility is calculated from `deposit_verifications` where the referred profile has a confirmed, credited, positive deposit.
- Task completion checks the caller-supplied Telegram ID against the profile, locks the task row during the check, enforces the existing unique completion constraint, and credits balance, withdrawable balance, and transaction history only after verification.
- Existing channel verification token checks remain required for channel tasks.

4. Important notes
- Rewards are stored in `tasks.reward`, so administrators can change the 25- and 100-referral reward values without changing the client.
- Existing completed tasks and user balances are not changed.
- No user data is deleted.
*/

ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 100;

UPDATE public.tasks
SET sort_order = CASE title
  WHEN 'Join our Official Channel' THEN 10
  WHEN 'Complete first deposit' THEN 20
  WHEN 'Follow us on X (Twitter)' THEN 30
  WHEN 'Subscribe to YouTube' THEN 40
  WHEN 'Invite 3 friends' THEN 50
  WHEN 'Invite 10 friends' THEN 60
  WHEN 'Invite 25 Friends' THEN 70
  WHEN 'Invite 50 friends' THEN 80
  WHEN 'Invite 100 Friends' THEN 90
  WHEN 'Complete first withdrawal' THEN 100
  ELSE sort_order
END;

UPDATE public.tasks
SET description = 'Complete and verify your first deposit',
    verification_type = 'first_deposit',
    verification_requirement = 1,
    sort_order = 20
WHERE title = 'Complete first deposit';

UPDATE public.tasks
SET description = 'Refer 3 friends who complete a confirmed deposit',
    verification_type = 'referral_deposit_count',
    verification_requirement = 3,
    sort_order = 50
WHERE title = 'Invite 3 friends';

UPDATE public.tasks
SET description = 'Refer 10 friends who complete a confirmed deposit',
    verification_type = 'referral_deposit_count',
    verification_requirement = 10,
    sort_order = 60
WHERE title = 'Invite 10 friends';

UPDATE public.tasks
SET description = 'Refer 50 friends who complete a confirmed deposit',
    verification_type = 'referral_deposit_count',
    verification_requirement = 50,
    sort_order = 80
WHERE title = 'Invite 50 friends';

INSERT INTO public.tasks (
  title, description, reward, action_url, icon, is_active,
  verification_type, verification_requirement, sort_order
)
VALUES
  (
    'Invite 25 Friends',
    'Refer 25 friends who complete a confirmed deposit',
    7.5000,
    '',
    'users',
    true,
    'referral_deposit_count',
    25,
    70
  ),
  (
    'Invite 100 Friends',
    'Refer 100 friends who complete a confirmed deposit',
    30.0000,
    '',
    'users',
    true,
    'referral_deposit_count',
    100,
    90
  )
ON CONFLICT DO NOTHING;

UPDATE public.tasks
SET reward = CASE title
  WHEN 'Invite 25 Friends' THEN 7.5000
  WHEN 'Invite 100 Friends' THEN 30.0000
  ELSE reward
END,
    is_active = true,
    verification_type = 'referral_deposit_count',
    verification_requirement = CASE title
      WHEN 'Invite 25 Friends' THEN 25
      WHEN 'Invite 100 Friends' THEN 100
      ELSE verification_requirement
    END,
    sort_order = CASE title
      WHEN 'Invite 25 Friends' THEN 70
      WHEN 'Invite 100 Friends' THEN 90
      ELSE sort_order
    END
WHERE title IN ('Invite 25 Friends', 'Invite 100 Friends');

CREATE INDEX IF NOT EXISTS idx_tasks_active_sort_order
  ON public.tasks (is_active, sort_order, created_at);

CREATE OR REPLACE FUNCTION public.apply_referral(
  p_new_profile_id uuid,
  p_referral_code text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_referrer_id uuid;
  v_existing_referrer uuid;
BEGIN
  IF p_referral_code IS NULL OR btrim(p_referral_code) = '' THEN
    RETURN jsonb_build_object('error', 'No referral code');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM profiles WHERE id = p_new_profile_id) THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  SELECT referred_by INTO v_existing_referrer
  FROM profiles
  WHERE id = p_new_profile_id
  FOR UPDATE;

  IF v_existing_referrer IS NOT NULL OR EXISTS (
    SELECT 1 FROM referrals WHERE referred_id = p_new_profile_id
  ) THEN
    RETURN jsonb_build_object('error', 'Referral already applied');
  END IF;

  SELECT id INTO v_referrer_id
  FROM profiles
  WHERE referral_code = btrim(p_referral_code)
    AND id <> p_new_profile_id;

  IF v_referrer_id IS NULL THEN
    RETURN jsonb_build_object('error', 'Invalid referral code');
  END IF;

  UPDATE profiles
  SET referred_by = v_referrer_id
  WHERE id = p_new_profile_id
    AND referred_by IS NULL;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Referral already applied');
  END IF;

  INSERT INTO referrals (referrer_id, referred_id, bonus_paid)
  VALUES (v_referrer_id, p_new_profile_id, false)
  ON CONFLICT (referred_id) DO NOTHING;

  RETURN jsonb_build_object('success', true);
END;
$function$;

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

ALTER FUNCTION public.apply_referral(uuid, text) SET search_path TO 'public';
ALTER FUNCTION public.complete_task(uuid, uuid, bigint) SET search_path TO 'public';
ALTER FUNCTION public.complete_task(uuid, uuid, bigint, uuid) SET search_path TO 'public';

REVOKE EXECUTE ON FUNCTION public.apply_referral(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.apply_referral(uuid, text) TO anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.complete_task(uuid, uuid, bigint) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.complete_task(uuid, uuid, bigint, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.complete_task(uuid, uuid, bigint) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_task(uuid, uuid, bigint, uuid) TO anon, authenticated;
