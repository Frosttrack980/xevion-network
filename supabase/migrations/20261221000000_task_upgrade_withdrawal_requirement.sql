/*
# Add Task Upgrade Requirement to Withdrawal Settings and Backend Enforcement

1. Purpose
- Adds `task_upgrade_requirement_enabled` (`boolean NOT NULL DEFAULT false`) to `public.withdrawal_settings`.
- Default is OFF (`false`) to preserve all existing withdrawal behavior.
- Preserves the existing fixed `Task Completion Requirement` (`task_completion_requirement_enabled` +
  `minimum_completed_tasks`) completely unchanged.
- When `task_upgrade_requirement_enabled = true`:
  - Applies only after Minimum Withdrawal, Deposit Requirement, Next Plan Upgrade Requirement,
    and fixed Task Completion Requirement are satisfied.
  - Queries eligible active tasks in `public.tasks` and actual completions in `public.task_completions`
    for `p_profile_id`.
  - Excludes `first_withdrawal` tasks from eligible tasks when the user has not yet received a
    `paid` withdrawal (and has not already completed it) to avoid a pre-withdrawal deadlock.
  - While `completed_eligible_tasks < total_eligible_tasks`, requires one additional completed
    task beyond the current completed count (`completed_eligible_tasks + 1`) and returns
    `TASK_UPGRADE_REQUIRED` with `completed_tasks`, `required_tasks`, and `total_eligible_tasks`.
  - Once all eligible tasks are completed (`completed_eligible_tasks >= total_eligible_tasks`),
    this requirement no longer blocks withdrawals.

2. Preservation & Security
- Preserves existing `withdrawal_settings` row (`id = 1`), `free_withdrawal_enabled`,
  `show_next_plan_upgrade_requirement`, `task_completion_requirement_enabled`,
  `minimum_completed_tasks`, `minimum_withdrawal_ton`, user balances, task records,
  mining plans, and `service_role`-only execute grant on `public.request_withdrawal`.
*/

ALTER TABLE public.withdrawal_settings
  ADD COLUMN IF NOT EXISTS task_upgrade_requirement_enabled boolean NOT NULL DEFAULT false;

UPDATE public.withdrawal_settings
SET task_upgrade_requirement_enabled = false
WHERE id = 1
  AND task_upgrade_requirement_enabled IS NULL;

CREATE OR REPLACE FUNCTION public.request_withdrawal(
  p_profile_id uuid,
  p_amount numeric,
  p_wallet text,
  p_tg_id bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_profile RECORD;
  v_today date := (now() AT TIME ZONE 'UTC')::date;
  v_today_count int;
  v_request_id uuid;
  v_wallet text := btrim(COALESCE(p_wallet, ''));
  v_global_free_withdrawal_enabled boolean;
  v_min_withdrawal numeric;
  v_require_next_plan_upgrade boolean := false;
  v_require_task_completion boolean := false;
  v_require_task_upgrade boolean := false;
  v_min_completed_tasks integer := 1;
  v_completed_tasks integer := 0;
  v_has_paid_withdrawal boolean := false;
  v_total_eligible_tasks integer := 0;
  v_completed_eligible_tasks integer := 0;
  v_current_plan_id uuid := NULL;
  v_current_plan_name text := NULL;
  v_current_plan_price numeric := 0;
  v_current_plan_sort integer := 0;
  v_current_plan_rate numeric := 0;
  v_current_plan_active boolean := false;
  v_next_plan_id uuid := NULL;
  v_next_plan_name text := NULL;
  v_next_plan_price numeric := NULL;
BEGIN
  IF p_amount IS NULL OR p_amount = 'NaN'::numeric OR p_amount = 'Infinity'::numeric OR p_amount <= 0 THEN
    RETURN jsonb_build_object('error', 'Amount must be positive');
  END IF;

  SELECT * INTO v_profile FROM profiles WHERE id = p_profile_id AND tg_id = p_tg_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  IF v_profile.is_banned THEN
    RETURN jsonb_build_object('error', 'Account is restricted');
  END IF;

  SELECT
    ws.free_withdrawal_enabled,
    ws.minimum_withdrawal_ton,
    COALESCE(ws.show_next_plan_upgrade_requirement, false),
    COALESCE(ws.task_completion_requirement_enabled, false),
    GREATEST(COALESCE(ws.minimum_completed_tasks, 1), 1),
    COALESCE(ws.task_upgrade_requirement_enabled, false)
  INTO
    v_global_free_withdrawal_enabled,
    v_min_withdrawal,
    v_require_next_plan_upgrade,
    v_require_task_completion,
    v_min_completed_tasks,
    v_require_task_upgrade
  FROM withdrawal_settings ws
  WHERE ws.id = 1;

  IF NOT FOUND OR v_min_withdrawal IS NULL OR v_min_withdrawal <= 0 THEN
    RAISE EXCEPTION 'Withdrawal settings unavailable';
  END IF;

  -- Priority 1: Minimum Withdrawal check.
  IF p_amount < v_min_withdrawal THEN
    RETURN jsonb_build_object('error', 'MINIMUM_WITHDRAWAL', 'min', v_min_withdrawal);
  END IF;

  -- Priority 2: Deposit Requirement check (per-user override takes precedence when non-null).
  IF COALESCE(v_profile.free_withdrawal_override, COALESCE(v_global_free_withdrawal_enabled, false)) IS NOT TRUE THEN
    IF v_profile.verified_deposit = false OR v_profile.total_deposited = 0 THEN
      RETURN jsonb_build_object('error', 'FREE_MEMBER_BLOCKED');
    END IF;
  END IF;

  -- Priority 3: Next Plan Upgrade Requirement enforcement when enabled by Admin.
  -- Users already on the highest active plan (no next higher plan) are never blocked.
  IF v_require_next_plan_upgrade IS TRUE THEN
    IF v_profile.plan_id IS NOT NULL THEN
      SELECT
        ip.id,
        ip.name,
        ip.price,
        COALESCE(ip.sort_order, 0),
        ip.mining_rate,
        COALESCE(ip.is_active, true)
      INTO
        v_current_plan_id,
        v_current_plan_name,
        v_current_plan_price,
        v_current_plan_sort,
        v_current_plan_rate,
        v_current_plan_active
      FROM public.investment_plans ip
      WHERE ip.id = v_profile.plan_id;
    END IF;

    IF v_current_plan_id IS NULL THEN
      SELECT
        ip.id,
        ip.name,
        ip.price,
        COALESCE(ip.sort_order, 0),
        ip.mining_rate,
        COALESCE(ip.is_active, true)
      INTO
        v_current_plan_id,
        v_current_plan_name,
        v_current_plan_price,
        v_current_plan_sort,
        v_current_plan_rate,
        v_current_plan_active
      FROM public.investment_plans ip
      WHERE COALESCE(ip.is_active, true) = true
        AND ip.price <= 0
      ORDER BY COALESCE(ip.sort_order, 0) ASC, ip.price ASC, ip.mining_rate ASC, ip.id ASC
      LIMIT 1;
    END IF;

    IF v_current_plan_id IS NOT NULL AND v_current_plan_active IS TRUE THEN
      SELECT ip.id, ip.name, ip.price
      INTO v_next_plan_id, v_next_plan_name, v_next_plan_price
      FROM public.investment_plans ip
      WHERE COALESCE(ip.is_active, true) = true
        AND ip.id <> v_current_plan_id
        AND ip.price > v_current_plan_price
        AND (
          COALESCE(ip.sort_order, 0) > v_current_plan_sort
          OR (
            COALESCE(ip.sort_order, 0) = v_current_plan_sort
            AND (
              ip.price > v_current_plan_price
              OR (ip.price = v_current_plan_price AND ip.mining_rate > v_current_plan_rate)
            )
          )
        )
      ORDER BY COALESCE(ip.sort_order, 0) ASC, ip.price ASC, ip.mining_rate ASC, ip.id ASC
      LIMIT 1;
    ELSE
      SELECT ip.id, ip.name, ip.price
      INTO v_next_plan_id, v_next_plan_name, v_next_plan_price
      FROM public.investment_plans ip
      WHERE COALESCE(ip.is_active, true) = true
        AND ip.price > COALESCE(v_current_plan_price, 0)
      ORDER BY COALESCE(ip.sort_order, 0) ASC, ip.price ASC, ip.mining_rate ASC, ip.id ASC
      LIMIT 1;
    END IF;

    IF v_next_plan_id IS NOT NULL THEN
      RETURN jsonb_build_object(
        'error', 'NEXT_PLAN_UPGRADE_REQUIRED',
        'current_plan_id', v_current_plan_id,
        'current_plan_name', v_current_plan_name,
        'next_plan_id', v_next_plan_id,
        'next_plan_name', v_next_plan_name,
        'next_plan_price', v_next_plan_price
      );
    END IF;
  END IF;

  -- Priority 4: Fixed Task Completion Requirement enforcement when enabled by Admin.
  -- Checks actual rows in public.task_completions for this profile.
  IF v_require_task_completion IS TRUE THEN
    SELECT COUNT(DISTINCT tc.task_id)::integer
    INTO v_completed_tasks
    FROM public.task_completions tc
    WHERE tc.profile_id = p_profile_id;

    IF COALESCE(v_completed_tasks, 0) < v_min_completed_tasks THEN
      RETURN jsonb_build_object(
        'error', 'TASK_COMPLETION_REQUIRED',
        'completed_tasks', COALESCE(v_completed_tasks, 0),
        'required_tasks', v_min_completed_tasks
      );
    END IF;
  END IF;

  -- Priority 5: Task Upgrade Requirement enforcement when enabled by Admin.
  -- Applies only after fixed Task Completion Requirement is satisfied.
  -- Requires one additional completed eligible task beyond the current completed count
  -- until all eligible tasks are completed.
  IF v_require_task_upgrade IS TRUE THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.withdrawal_requests wr
      WHERE wr.profile_id = p_profile_id
        AND wr.status = 'paid'
    ) INTO v_has_paid_withdrawal;

    SELECT
      COUNT(*)::integer,
      COUNT(*) FILTER (
        WHERE EXISTS (
          SELECT 1
          FROM public.task_completions tc
          WHERE tc.profile_id = p_profile_id
            AND tc.task_id = t.id
            AND (
              t.verification_type IS DISTINCT FROM 'channel_join_request'
              OR tc.channel_id IS NOT DISTINCT FROM t.verification_channel_id
            )
        )
      )::integer
    INTO v_total_eligible_tasks, v_completed_eligible_tasks
    FROM public.tasks t
    WHERE t.is_active = true
      AND (
        t.verification_type IS DISTINCT FROM 'first_withdrawal'
        OR v_has_paid_withdrawal IS TRUE
        OR EXISTS (
          SELECT 1
          FROM public.task_completions tc
          WHERE tc.profile_id = p_profile_id
            AND tc.task_id = t.id
        )
      );

    IF COALESCE(v_total_eligible_tasks, 0) > 0
      AND COALESCE(v_completed_eligible_tasks, 0) < v_total_eligible_tasks
    THEN
      RETURN jsonb_build_object(
        'error', 'TASK_UPGRADE_REQUIRED',
        'completed_tasks', COALESCE(v_completed_eligible_tasks, 0),
        'required_tasks', COALESCE(v_completed_eligible_tasks, 0) + 1,
        'total_eligible_tasks', v_total_eligible_tasks
      );
    END IF;
  END IF;

  IF v_wallet = '' THEN
    RETURN jsonb_build_object('error', 'Wallet address required');
  END IF;

  IF v_profile.wallet_address IS NULL OR v_wallet <> v_profile.wallet_address THEN
    RETURN jsonb_build_object('error', 'Wallet address must match your connected wallet');
  END IF;

  IF p_amount > v_profile.ton_balance OR p_amount > v_profile.eligible_ton THEN
    RETURN jsonb_build_object(
      'error', 'Amount exceeds withdrawable balance',
      'withdrawable', LEAST(v_profile.ton_balance, v_profile.eligible_ton)
    );
  END IF;

  SELECT COUNT(*) INTO v_today_count
  FROM withdrawal_requests
  WHERE profile_id = p_profile_id
    AND (created_at AT TIME ZONE 'UTC')::date = v_today
    AND status <> 'rejected';

  IF v_today_count >= 1 THEN
    RETURN jsonb_build_object('error', 'You can only make one withdrawal request per day');
  END IF;

  INSERT INTO withdrawal_requests (profile_id, amount, wallet_address, token, status)
  VALUES (p_profile_id, p_amount, v_wallet, 'TON', 'pending')
  RETURNING id INTO v_request_id;

  UPDATE profiles
  SET ton_balance = ton_balance - p_amount,
      eligible_ton = eligible_ton - p_amount
  WHERE id = p_profile_id;

  INSERT INTO transactions (profile_id, type, amount, status, description)
  VALUES (p_profile_id, 'withdraw', -p_amount, 'pending', 'Withdrawal request');

  INSERT INTO notifications (profile_id, title, message, type, event_key, withdrawal_request_id, delivery_channel)
  VALUES (
    p_profile_id,
    '📥 Withdrawal Request Received',
    'Your withdrawal request has been submitted successfully and is awaiting review by our team.' || E'\n\n' || '⏳ Your withdrawal is expected to be processed within 24 hours.' || E'\n\n' || '📩 We''ll notify you once your payment has been sent.' || E'\n' || '— AUREVIX Team',
    'withdrawal',
    'withdrawal:' || v_request_id::text || ':received',
    v_request_id,
    'both'
  )
  ON CONFLICT (event_key) WHERE event_key IS NOT NULL DO NOTHING;

  RETURN jsonb_build_object('success', true, 'request_id', v_request_id);
END;
$$;

REVOKE ALL ON FUNCTION public.request_withdrawal(uuid, numeric, text, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.request_withdrawal(uuid, numeric, text, bigint) TO service_role;
