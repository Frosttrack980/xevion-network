/*
# XEVION NETWORK Independence & Branding Migration (Phase 1)

1. Purpose
- Forward-only SQL migration completing backend branding and infrastructure isolation
  for the independent XEVION NETWORK Supabase database.
- Removes remaining AUREVIX / Mintrix user-facing notification copy, task placeholder
  text, deposit placeholder address, and vault secret names from active database objects.

2. Database Changes
- `public.deposit_settings`:
  - Preserves least-privilege column-level SELECT (`id, ton_receiving_address, updated_at, updated_by`).
  - Resets any legacy placeholder or Mintrix TON receiving address (`REPLACE_WITH_AUREVIX_TON_ADDRESS`
    or `UQC7glmir0F6g6CTttN3SrPpHLmY6bP3VBY0JqtiRpeZYB0E`) to `'REPLACE_WITH_XEVION_TON_ADDRESS'`.
  - Clears any leaked legacy Mintrix `monitor_key_hash`.
- `public.tasks`:
  - Deactivates and clears any residual legacy Mintrix or AUREVIX channel IDs/URLs.
  - Updates active/placeholder task titles and descriptions from `Mintrix` / `AUREVIX` to `XEVION`.
- `public.create_welcome_notification()`:
  - Updates welcome notification title from `'Welcome to Mintrix'` to `'Welcome to XEVION'`.
  - Maintains `REVOKE ALL ... FROM PUBLIC, anon, authenticated;`.
- `public.request_withdrawal(uuid, numeric, text, bigint)`:
  - Preserves the exact 5-step requirement priority order from `20261222000000`
    (`MINIMUM_WITHDRAWAL` -> `FREE_MEMBER_BLOCKED` -> `TASK_COMPLETION_REQUIRED` ->
    `TASK_UPGRADE_REQUIRED` -> `NEXT_PLAN_UPGRADE_REQUIRED`), UTC daily limit, balance checks,
    and `service_role`-only execution lock.
  - Updates withdrawal notification signature from `'— AUREVIX Team'` to `'— XEVION Team'`.
- `public.process_withdrawal_admin(uuid, text, text, text)`:
  - Preserves full admin withdrawal state machine (`approve`, `reject`, `paid`, `undo_paid`,
    `correct_hash`) and `service_role`-only execution lock from `20261203000000`.
  - Updates rejection copy from `'Contact AUREVIX Support if you need assistance.'` to
    `'Contact XEVION Support if you need assistance.'`.
- `public.invoke_deposit_monitor()` & `cron.job`:
  - Reads exclusively `xevion_deposit_monitor_url` and `xevion_deposit_monitor_key` from
    `vault.decrypted_secrets` (no fallback to `aurevix_*`).
  - Rejects blank, placeholder (`REPLACE_WITH_%`, `YOUR_%`), non-`process-pending-deposits`,
    or `aurevix`-containing URLs before calling `net.http_post`.
  - Unschedules any `mintrix-deposit-monitor`, `aurevix-deposit-monitor`, or prior
    `xevion-deposit-monitor` cron jobs and schedules `'xevion-deposit-monitor'`.

3. Preserved Compatibility Contracts
- Existing database column names (`eligible_mnx`, `mnx_to_ton_rate`, `ton_to_mnx_rate`,
  `swap_fee_mnx`), RPC names (`swap_mnx_ton`), swap direction strings (`mnx_to_ton`,
  `ton_to_mnx`), and `transactions.token = 'MNX'` remain unchanged.

4. Provisioning Note (run manually in XEVION Supabase SQL Editor after Phase 2 provisioning)
-- SELECT vault.create_secret('https://<XEVION_PROJECT_REF>.supabase.co/functions/v1/process-pending-deposits', 'xevion_deposit_monitor_url');
-- SELECT vault.create_secret('<NEW_RANDOM_DEPOSIT_MONITOR_SECRET>', 'xevion_deposit_monitor_key');
-- UPDATE public.deposit_settings
--   SET ton_receiving_address = '<YOUR_XEVION_TON_ADDRESS>',
--       monitor_key_hash = encode(extensions.digest('<NEW_RANDOM_DEPOSIT_MONITOR_SECRET>', 'sha256'), 'hex'),
--       updated_at = now(),
--       updated_by = 'xevion-setup'
--   WHERE id = 1;
*/

-- 1. Deposit settings isolation & legacy placeholder cleanup
REVOKE ALL ON public.deposit_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT (id, ton_receiving_address, updated_at, updated_by) ON public.deposit_settings TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.deposit_settings TO service_role;

UPDATE public.deposit_settings
SET ton_receiving_address = 'REPLACE_WITH_XEVION_TON_ADDRESS',
    updated_at = now(),
    updated_by = 'xevion-isolation'
WHERE id = 1
  AND ton_receiving_address IN (
    'REPLACE_WITH_AUREVIX_TON_ADDRESS',
    'UQC7glmir0F6g6CTttN3SrPpHLmY6bP3VBY0JqtiRpeZYB0E'
  );

UPDATE public.deposit_settings
SET monitor_key_hash = NULL
WHERE id = 1
  AND monitor_key_hash = 'efc7d4a31c58dda19b4fc0f295a848388a11257f9a6c4edb8eb6a10dfe2a683d';

-- 2. Scrub any residual Mintrix or AUREVIX task channel targets & copy
UPDATE public.tasks
SET is_active = false,
    verification_channel_id = NULL,
    verification_channel_username = NULL,
    action_url = NULL
WHERE verification_channel_id IN ('-1003940059021', '-1004404231326')
   OR verification_channel_username ILIKE '%Mintrix%'
   OR verification_channel_username ILIKE '%aurevix%'
   OR action_url ILIKE '%Mintrix%'
   OR action_url ILIKE '%aurevix%';

UPDATE public.tasks
SET title = replace(replace(title, 'Mintrix', 'XEVION'), 'AUREVIX', 'XEVION'),
    description = replace(replace(description, 'Mintrix', 'XEVION'), 'AUREVIX', 'XEVION')
WHERE title ILIKE '%Mintrix%'
   OR title ILIKE '%AUREVIX%'
   OR description ILIKE '%Mintrix%'
   OR description ILIKE '%AUREVIX%';

-- 3. Update welcome notification trigger function to XEVION
CREATE OR REPLACE FUNCTION public.create_welcome_notification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.notifications (profile_id, title, message, type)
  VALUES (
    NEW.id,
    'Welcome to XEVION',
    'Your notifications will appear here. Stay tuned for rewards, updates, and account activity.',
    'info'
  );
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.create_welcome_notification() FROM PUBLIC, anon, authenticated;

-- 4. Update request_withdrawal with '— XEVION Team' signature (preserving 5-step priority order)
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

  -- Priority 3: Fixed Task Completion Requirement enforcement when enabled by Admin.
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

  -- Priority 4: Task Upgrade Requirement enforcement when enabled by Admin.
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

  -- Priority 5: Plan Upgrade Requirement enforcement when enabled by Admin.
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
    'Your withdrawal request has been submitted successfully and is awaiting review by our team.' || E'\n\n' || '⏳ Your withdrawal is expected to be processed within 24 hours.' || E'\n\n' || '📩 We''ll notify you once your payment has been sent.' || E'\n' || '— XEVION Team',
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

-- 5. Update process_withdrawal_admin with XEVION Support copy (preserving service_role-only lock)
CREATE OR REPLACE FUNCTION public.process_withdrawal_admin(
  p_request_id uuid,
  p_action text,
  p_admin_note text DEFAULT NULL,
  p_tx_hash text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_request RECORD;
  v_profile RECORD;
  v_amount_text text;
  v_hash text;
  v_tg_msg_id bigint;
BEGIN
  SELECT * INTO v_request
  FROM withdrawal_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Withdrawal request not found');
  END IF;

  IF p_action = 'undo_paid' THEN
    IF v_request.status != 'paid' THEN
      RETURN jsonb_build_object('error', 'Only paid requests can be undone', 'status', v_request.status);
    END IF;
    UPDATE withdrawal_requests
    SET status = 'approved', tx_hash = NULL,
        admin_note = COALESCE(NULLIF(btrim(p_admin_note), ''), admin_note),
        processed_at = now()
    WHERE id = p_request_id;
    UPDATE transactions
    SET status = 'pending', tx_hash = NULL,
        admin_note = COALESCE(NULLIF(btrim(p_admin_note), ''), admin_note)
    WHERE profile_id = v_request.profile_id
      AND type = 'withdraw'
      AND amount = -v_request.amount
      AND status = 'paid';
    UPDATE notifications
    SET title = 'Withdrawal Payment Reverted',
        message = 'Your withdrawal payment is being reviewed again. We will notify you after it is processed.',
        type = 'info'
    WHERE event_key = 'withdrawal:' || p_request_id::text || ':paid';
    RETURN jsonb_build_object('success', true, 'status', 'approved');
  END IF;

  IF p_action = 'correct_hash' THEN
    IF v_request.status != 'paid' THEN
      RETURN jsonb_build_object('error', 'Only paid requests can have their transaction hash corrected', 'status', v_request.status);
    END IF;
    v_hash := NULLIF(btrim(p_tx_hash), '');
    IF v_hash IS NULL THEN
      RETURN jsonb_build_object('error', 'Transaction hash required when correcting a paid withdrawal');
    END IF;
    UPDATE withdrawal_requests
    SET tx_hash = v_hash,
        admin_note = COALESCE(NULLIF(btrim(p_admin_note), ''), admin_note),
        processed_at = now()
    WHERE id = p_request_id;
    UPDATE transactions
    SET tx_hash = v_hash,
        admin_note = COALESCE(NULLIF(btrim(p_admin_note), ''), admin_note)
    WHERE profile_id = v_request.profile_id
      AND type = 'withdraw'
      AND amount = -v_request.amount
      AND status = 'paid';
    RETURN jsonb_build_object('success', true, 'status', 'paid');
  END IF;

  IF v_request.status != 'pending' AND v_request.status != 'approved' AND v_request.status != 'rejected' THEN
    RETURN jsonb_build_object('error', 'Request already processed', 'status', v_request.status);
  END IF;

  IF p_action = 'approve' THEN
    IF v_request.status = 'rejected' THEN
      SELECT * INTO v_profile
      FROM profiles
      WHERE id = v_request.profile_id
      FOR UPDATE;
      IF v_profile.eligible_ton < v_request.amount THEN
        RETURN jsonb_build_object('error', 'User has insufficient eligible TON balance to re-approve', 'eligible_ton', v_profile.eligible_ton);
      END IF;
      UPDATE profiles
      SET ton_balance = ton_balance - v_request.amount,
          eligible_ton = eligible_ton - v_request.amount
      WHERE id = v_request.profile_id;
      UPDATE transactions
      SET status = 'pending', admin_note = NULL
      WHERE profile_id = v_request.profile_id
        AND type = 'withdraw'
        AND amount = -v_request.amount
        AND status = 'rejected';
      SELECT telegram_message_id INTO v_tg_msg_id
      FROM withdrawal_telegram_deliveries
      WHERE event_key = 'withdrawal:' || p_request_id::text || ':reject';
      DELETE FROM notifications
      WHERE event_key = 'withdrawal:' || p_request_id::text || ':rejected';
      DELETE FROM withdrawal_telegram_deliveries
      WHERE event_key = 'withdrawal:' || p_request_id::text || ':reject';
    END IF;
    UPDATE withdrawal_requests
    SET status = 'approved', admin_note = p_admin_note, processed_at = now()
    WHERE id = p_request_id;
    DELETE FROM notifications
    WHERE event_key = 'withdrawal:' || p_request_id::text || ':received';
    v_amount_text := to_char(v_request.amount, 'FM999999990.000000');
    INSERT INTO notifications (profile_id, title, message, type, event_key, withdrawal_request_id)
    VALUES (
      v_request.profile_id,
      'Withdrawal Request Approved',
      'Your withdrawal request for ' || v_amount_text || ' TON has been approved and is being prepared for payment.',
      'info', 'withdrawal:' || p_request_id::text || ':approved', p_request_id
    )
    ON CONFLICT (event_key) WHERE event_key IS NOT NULL DO UPDATE
    SET profile_id = EXCLUDED.profile_id, title = EXCLUDED.title, message = EXCLUDED.message,
        type = EXCLUDED.type, withdrawal_request_id = EXCLUDED.withdrawal_request_id,
        read_at = NULL, recalled_at = NULL, created_at = now();
    RETURN jsonb_build_object('success', true, 'status', 'approved', 'telegram_message_id', v_tg_msg_id);

  ELSIF p_action = 'reject' THEN
    SELECT * INTO v_profile
    FROM profiles
    WHERE id = v_request.profile_id
    FOR UPDATE;
    SELECT telegram_message_id INTO v_tg_msg_id
    FROM withdrawal_telegram_deliveries
    WHERE event_key = 'withdrawal:' || p_request_id::text || ':approved';
    DELETE FROM withdrawal_telegram_deliveries
    WHERE event_key = 'withdrawal:' || p_request_id::text || ':approved';
    DELETE FROM notifications
    WHERE event_key IN (
      'withdrawal:' || p_request_id::text || ':received',
      'withdrawal:' || p_request_id::text || ':approved'
    );
    IF v_request.status != 'rejected' THEN
      UPDATE profiles
      SET ton_balance = ton_balance + v_request.amount,
          eligible_ton = eligible_ton + v_request.amount
      WHERE id = v_request.profile_id;
      UPDATE transactions
      SET status = 'rejected', admin_note = p_admin_note
      WHERE profile_id = v_request.profile_id
        AND type = 'withdraw'
        AND amount = -v_request.amount
        AND status = 'pending';
    END IF;
    UPDATE withdrawal_requests
    SET status = 'rejected', admin_note = p_admin_note, processed_at = now()
    WHERE id = p_request_id;
    v_amount_text := to_char(v_request.amount, 'FM999999990.000000');
    INSERT INTO notifications (profile_id, title, message, type, event_key, withdrawal_request_id)
    VALUES (
      v_request.profile_id,
      'Withdrawal Request Declined',
      'Your withdrawal request for ' || v_amount_text || ' TON was declined after review. Contact XEVION Support if you need assistance.',
      'info', 'withdrawal:' || p_request_id::text || ':rejected', p_request_id
    )
    ON CONFLICT (event_key) WHERE event_key IS NOT NULL DO UPDATE
    SET profile_id = EXCLUDED.profile_id, title = EXCLUDED.title, message = EXCLUDED.message,
        type = EXCLUDED.type, withdrawal_request_id = EXCLUDED.withdrawal_request_id,
        read_at = NULL, recalled_at = NULL, created_at = now();
    RETURN jsonb_build_object('success', true, 'status', 'rejected', 'approved_telegram_message_id', v_tg_msg_id);

  ELSIF p_action = 'paid' THEN
    v_hash := NULLIF(btrim(p_tx_hash), '');
    IF v_hash IS NULL THEN
      RETURN jsonb_build_object('error', 'Transaction hash required when marking as paid');
    END IF;
    UPDATE withdrawal_requests
    SET status = 'paid', admin_note = p_admin_note, tx_hash = v_hash, processed_at = now()
    WHERE id = p_request_id;
    UPDATE transactions
    SET status = 'paid', tx_hash = v_hash, admin_note = p_admin_note
    WHERE profile_id = v_request.profile_id
      AND type = 'withdraw'
      AND amount = -v_request.amount
      AND status = 'pending';
    DELETE FROM notifications
    WHERE event_key IN (
      'withdrawal:' || p_request_id::text || ':received',
      'withdrawal:' || p_request_id::text || ':approved'
    );
    v_amount_text := to_char(v_request.amount, 'FM999999990.000000');
    INSERT INTO notifications (profile_id, title, message, type, event_key, withdrawal_request_id)
    VALUES (
      v_request.profile_id,
      'Withdrawal Payment Successful',
      'Your withdrawal payment has been sent. Check your wallet for the transaction details.',
      'success', 'withdrawal:' || p_request_id::text || ':paid', p_request_id
    )
    ON CONFLICT (event_key) WHERE event_key IS NOT NULL DO UPDATE
    SET title = EXCLUDED.title, message = EXCLUDED.message, type = EXCLUDED.type,
        withdrawal_request_id = EXCLUDED.withdrawal_request_id, recalled_at = NULL,
        read_at = NULL, created_at = now();
    RETURN jsonb_build_object('success', true, 'status', 'paid');
  END IF;

  RETURN jsonb_build_object('error', 'Invalid action. Use approve, reject, paid, undo_paid, or correct_hash.');
END;
$function$;

REVOKE ALL ON FUNCTION public.process_withdrawal_admin(uuid, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_withdrawal_admin(uuid, text, text, text) TO service_role;

-- 6. Isolate deposit monitor Vault secrets & cron job strictly to XEVION
CREATE OR REPLACE FUNCTION public.invoke_deposit_monitor()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public, extensions'
AS $function$
DECLARE
  v_monitor_url text;
  v_monitor_key text;
  v_clean_url text;
  v_clean_key text;
BEGIN
  IF to_regclass('vault.decrypted_secrets') IS NULL THEN
    RETURN;
  END IF;

  SELECT decrypted_secret INTO v_monitor_url
  FROM vault.decrypted_secrets
  WHERE name = 'xevion_deposit_monitor_url'
  LIMIT 1;

  SELECT decrypted_secret INTO v_monitor_key
  FROM vault.decrypted_secrets
  WHERE name = 'xevion_deposit_monitor_key'
  LIMIT 1;

  v_clean_url := btrim(COALESCE(v_monitor_url, ''));
  v_clean_key := btrim(COALESCE(v_monitor_key, ''));

  IF v_clean_url = ''
     OR v_clean_url LIKE 'REPLACE_WITH_%'
     OR v_clean_url LIKE 'YOUR_%'
     OR v_clean_url ~* 'aurevix'
     OR v_clean_url !~* '^https://[a-z0-9-]+\.supabase\.co/functions/v1/process-pending-deposits$'
     OR v_clean_key = ''
     OR v_clean_key LIKE 'REPLACE_WITH_%'
     OR v_clean_key LIKE 'YOUR_%' THEN
    RETURN;
  END IF;

  PERFORM net.http_post(
    url := v_clean_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'X-Deposit-Monitor-Key', v_clean_key
    ),
    body := '{}'::jsonb
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.invoke_deposit_monitor() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.invoke_deposit_monitor() TO postgres, service_role;

DO $$
DECLARE
  existing_job_id bigint;
BEGIN
  IF to_regclass('cron.job') IS NOT NULL THEN
    FOR existing_job_id IN
      SELECT jobid FROM cron.job WHERE jobname IN ('mintrix-deposit-monitor', 'aurevix-deposit-monitor', 'xevion-deposit-monitor')
    LOOP
      PERFORM cron.unschedule(existing_job_id);
    END LOOP;
  END IF;
END;
$$;

SELECT cron.schedule(
  'xevion-deposit-monitor',
  '* * * * *',
  $$SELECT public.invoke_deposit_monitor();$$
);
