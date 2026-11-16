/*
# Bonus Spins Lifecycle (Claim Deadline + Usage Expiry)

## Summary
Reworks the bonus spin grant system into a full lifecycle:
  granted -> claimed -> used (or expired / revoked).
Admins can now set, per grant:
  - claim_deadline: how long after granting the member has to CLAIM the bonus.
    NULL means no claim deadline (claimable forever).
  - usage_expiry: how long after CLAIMING the member has to USE the spins.
    NULL means no usage expiry (usable forever once claimed).
Members see a "Claim Bonus" button and must claim before the deadline.
Unclaimed bonuses expire automatically after the claim deadline.
Claimed spins expire automatically after the usage expiry.
Each bonus spin uses the existing Spin & Win probability configuration,
consumes exactly one spin, and credits any MNX reward server-side exactly once.

## Tables / Columns

### bonus_spin_grants (modified)
New columns:
- `claim_deadline` timestamptz — when the unclaimed grant expires (NULL = no deadline).
- `usage_expiry_seconds` int — seconds after claiming until unused spins expire (NULL = no expiry).
- `status` text NOT NULL DEFAULT 'granted' — CHECK in ('granted','claimed','expired','revoked').
- `claimed_at` timestamptz — when the member claimed the grant.
- `expires_at` timestamptz — usage expiry timestamp once claimed, or claim deadline for unclaimed.
- `used_count` int NOT NULL DEFAULT 0 — number of spins consumed from this grant.
Backfill: existing rows become `status='claimed'`, `used_count = amount - remaining`,
`expires_at = NULL` (no expiry for legacy grants), `claim_deadline = NULL`,
`usage_expiry_seconds = NULL`.

### bonus_spin_grant_audit (modified)
CHECK constraint expanded to include new actions:
  'grant','bulk_grant','revoke','revoke_partial','claim',
  'expire_claim_deadline','expire_usage','use','use_complete'.
New columns:
- `expires_at_after` timestamptz — snapshot of grant.expires_at after the event.

## Functions

### admin_grant_bonus_spins(p_profile_ids uuid[], p_amount int, p_claim_deadline_seconds int, p_usage_expiry_seconds int, p_reason text, p_actor text)
Service-role only. Creates a grant row per target with the supplied lifecycle.
profiles.bonus_spins is NOT incremented at grant time — only at claim time.
Writes 'grant'/'bulk_grant' audit rows.

### claim_bonus_spin_grant(p_profile_id uuid, p_tg_id bigint, p_grant_id uuid)
Callable by anon/authenticated. Verifies ownership (tg_id match), that the
grant is in 'granted' status, and that the claim deadline has not passed.
On success: sets status='claimed', claimed_at=now(), and computes
expires_at = now() + usage_expiry_seconds (NULL if no expiry). Increments
profiles.bonus_spins by the grant's remaining amount. Writes 'claim' audit row.
Returns jsonb with success, claimed_amount, expires_at.

### expire_bonus_spins(p_profile_id uuid, p_tg_id bigint)
Callable by anon/authenticated. Sweeps the caller's own grants:
- grants in 'granted' status past claim_deadline -> status='expired',
  audit 'expire_claim_deadline'.
- grants in 'claimed' status past expires_at -> status='expired',
  decrement profiles.bonus_spins by remaining, audit 'expire_usage'.
Returns jsonb with counts. Idempotent.

### process_spin(p_profile_id uuid, p_tg_id bigint) (updated)
Now consumes bonus spins from 'claimed', non-expired grant rows (oldest
expires_at first) before falling back to the daily free spin. Each bonus
spin decrements `remaining` and increments `used_count` on the chosen grant,
decrements profiles.bonus_spins, and writes a 'use' audit row (or
'use_complete' when remaining reaches 0). Prize selection, daily free-spin
limit, special spin access, and probability configuration are all preserved.
MNX reward crediting remains atomic inside this SECURITY DEFINER function.

### admin_revoke_bonus_spins(p_profile_id uuid, p_amount int, p_actor text) (updated)
Revokes up to p_amount unused bonus spins from a profile across both
'granted' (unclaimed) and 'claimed' (non-expired) grants, oldest first.
Decrements profiles.bonus_spins for claimed grants. Writes 'revoke'/'revoke_partial'
audit rows. Fully-revoked grants get status='revoked'.

### admin_list_bonus_spin_grants(p_profile_id uuid) (updated)
Returns all grant rows for a profile (with lifecycle fields) + current
profiles.bonus_spins balance.

### get_claimable_bonus_grants(p_profile_id uuid, p_tg_id bigint)
Callable by anon/authenticated. Returns the member's grants in 'granted'
status whose claim_deadline has not passed, with remaining > 0, plus
the profiles.bonus_spins balance and any claimed-not-expired grants.

## Security
- RLS stays enabled on both tables; no anon/authenticated table policies.
- claim_bonus_spins, expire_bonus_spins, get_claimable_bonus_grants are
  granted to anon, authenticated. They verify ownership via tg_id and
  only mutate the caller's own rows.
- admin_* functions remain service-role only (REVOKE from PUBLIC + anon/authenticated).
- profiles.bonus_spins is still only mutated inside SECURITY DEFINER functions.

## Important notes
- Standard Spin & Win probabilities, daily free spin, and special spin
  eligibility are all preserved.
- Existing profiles.bonus_spins values are preserved (legacy grants are
  backfilled as already-claimed with no usage expiry, so they remain usable).
- Bonus spins are stored separately from MNX balances and from the daily
  free spin. MNX rewards from bonus spins are credited exactly once inside
  process_spin, which is atomic per call.
- Duplicate claims are prevented by the status CHECK + row-level FOR UPDATE
  lock in claim_bonus_spin_grant.
*/

-- 1. Add lifecycle columns to bonus_spin_grants
ALTER TABLE public.bonus_spin_grants
  ADD COLUMN IF NOT EXISTS claim_deadline timestamptz,
  ADD COLUMN IF NOT EXISTS usage_expiry_seconds int,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'granted',
  ADD COLUMN IF NOT EXISTS claimed_at timestamptz,
  ADD COLUMN IF NOT EXISTS expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS used_count int NOT NULL DEFAULT 0;

ALTER TABLE public.bonus_spin_grants
  DROP CONSTRAINT IF EXISTS bonus_spin_grants_status_check;
ALTER TABLE public.bonus_spin_grants
  ADD CONSTRAINT bonus_spin_grants_status_check
  CHECK (status IN ('granted','claimed','expired','revoked'));

-- 2. Backfill existing rows as already-claimed, no expiry (preserves usability)
UPDATE public.bonus_spin_grants
  SET status = 'claimed',
      used_count = amount - remaining,
      claimed_at = granted_at,
      expires_at = NULL,
      claim_deadline = NULL,
      usage_expiry_seconds = NULL
  WHERE status = 'granted';

-- 3. Add expires_at index for expiry sweeps
CREATE INDEX IF NOT EXISTS idx_bonus_spin_grants_expires
  ON public.bonus_spin_grants (expires_at) WHERE expires_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_bonus_spin_grants_status
  ON public.bonus_spin_grants (profile_id, status);

-- 4. Expand audit actions + add expires_at_after column
ALTER TABLE public.bonus_spin_grant_audit
  DROP CONSTRAINT IF EXISTS bonus_spin_grant_audit_action_check;
ALTER TABLE public.bonus_spin_grant_audit
  ADD CONSTRAINT bonus_spin_grant_audit_action_check
  CHECK (action IN ('grant','bulk_grant','revoke','revoke_partial','claim','expire_claim_deadline','expire_usage','use','use_complete'));

ALTER TABLE public.bonus_spin_grant_audit
  ADD COLUMN IF NOT EXISTS expires_at_after timestamptz;

-- 5. admin_grant_bonus_spins with lifecycle params
CREATE OR REPLACE FUNCTION public.admin_grant_bonus_spins(
  p_profile_ids uuid[],
  p_amount int,
  p_claim_deadline_seconds int,
  p_usage_expiry_seconds int,
  p_reason text,
  p_actor text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_id uuid;
  v_count int := 0;
  v_skipped int := 0;
  v_grant_id uuid;
  v_is_bulk boolean;
  v_claim_deadline timestamptz;
  v_expires_at timestamptz;
BEGIN
  IF p_profile_ids IS NULL OR array_length(p_profile_ids, 1) IS NULL THEN
    RETURN jsonb_build_object('error', 'No profiles selected');
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RETURN jsonb_build_object('error', 'Amount must be a positive number');
  END IF;
  IF p_amount > 1000 THEN
    RETURN jsonb_build_object('error', 'Cannot grant more than 1000 spins per user per call');
  END IF;
  IF p_claim_deadline_seconds IS NOT NULL AND p_claim_deadline_seconds <= 0 THEN
    RETURN jsonb_build_object('error', 'Claim deadline must be positive or null');
  END IF;
  IF p_usage_expiry_seconds IS NOT NULL AND p_usage_expiry_seconds <= 0 THEN
    RETURN jsonb_build_object('error', 'Usage expiry must be positive or null');
  END IF;

  v_is_bulk := array_length(p_profile_ids, 1) > 1;
  v_claim_deadline := CASE WHEN p_claim_deadline_seconds IS NOT NULL THEN now() + (p_claim_deadline_seconds || ' seconds')::interval ELSE NULL END;
  -- expires_at for unclaimed grants tracks the claim deadline; updated at claim time.
  v_expires_at := v_claim_deadline;

  FOREACH v_id IN ARRAY p_profile_ids LOOP
    PERFORM 1 FROM public.profiles WHERE id = v_id;
    IF NOT FOUND THEN
      v_skipped := v_skipped + 1;
      CONTINUE;
    END IF;

    INSERT INTO public.bonus_spin_grants (profile_id, amount, remaining, reason, granted_by, claim_deadline, usage_expiry_seconds, status, expires_at)
    VALUES (v_id, p_amount, p_amount, p_reason, p_actor, v_claim_deadline, p_usage_expiry_seconds, 'granted', v_expires_at)
    RETURNING id INTO v_grant_id;

    INSERT INTO public.bonus_spin_grant_audit (grant_id, profile_id, action, amount, remaining_after, reason, actor, expires_at_after)
    VALUES (v_grant_id, v_id, CASE WHEN v_is_bulk THEN 'bulk_grant' ELSE 'grant' END, p_amount, p_amount, p_reason, p_actor, v_expires_at);

    v_count := v_count + 1;
  END LOOP;

  RETURN jsonb_build_object('success', true, 'granted_count', v_count, 'skipped_count', v_skipped);
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.admin_grant_bonus_spins(uuid[], int, int, int, text, text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.admin_grant_bonus_spins(uuid[], int, int, int, text, text) FROM anon, authenticated;

-- 6. claim_bonus_spin_grant (member-facing)
CREATE OR REPLACE FUNCTION public.claim_bonus_spin_grant(
  p_profile_id uuid,
  p_tg_id bigint,
  p_grant_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_grant public.bonus_spin_grants%ROWTYPE;
  v_amount int;
  v_expires_at timestamptz;
BEGIN
  SELECT * INTO v_grant FROM public.bonus_spin_grants WHERE id = p_grant_id AND profile_id = p_profile_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Grant not found');
  END IF;

  -- Verify ownership via tg_id
  PERFORM 1 FROM public.profiles WHERE id = p_profile_id AND tg_id = p_tg_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Not authorized');
  END IF;

  IF v_grant.status <> 'granted' THEN
    RETURN jsonb_build_object('error', 'Grant is not claimable');
  END IF;

  IF v_grant.claim_deadline IS NOT NULL AND now() > v_grant.claim_deadline THEN
    -- Auto-expire and report
    UPDATE public.bonus_spin_grants SET status = 'expired', expires_at = now()
      WHERE id = p_grant_id;
    INSERT INTO public.bonus_spin_grant_audit (grant_id, profile_id, action, amount, remaining_after, actor)
    VALUES (p_grant_id, p_profile_id, 'expire_claim_deadline', 0, v_grant.remaining, 'system');
    RETURN jsonb_build_object('error', 'Claim deadline has passed');
  END IF;

  v_amount := v_grant.remaining;
  v_expires_at := CASE WHEN v_grant.usage_expiry_seconds IS NOT NULL
    THEN now() + (v_grant.usage_expiry_seconds || ' seconds')::interval
    ELSE NULL END;

  UPDATE public.bonus_spin_grants
    SET status = 'claimed',
        claimed_at = now(),
        expires_at = v_expires_at
    WHERE id = p_grant_id;

  UPDATE public.profiles
    SET bonus_spins = bonus_spins + v_amount
    WHERE id = p_profile_id;

  INSERT INTO public.bonus_spin_grant_audit (grant_id, profile_id, action, amount, remaining_after, actor, expires_at_after)
  VALUES (p_grant_id, p_profile_id, 'claim', v_amount, v_amount, 'member', v_expires_at);

  RETURN jsonb_build_object('success', true, 'claimed_amount', v_amount, 'expires_at', v_expires_at);
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.claim_bonus_spin_grant(uuid, bigint, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.claim_bonus_spin_grant(uuid, bigint, uuid) TO anon, authenticated;

-- 7. expire_bonus_spins (member-facing sweep, idempotent)
CREATE OR REPLACE FUNCTION public.expire_bonus_spins(
  p_profile_id uuid,
  p_tg_id bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_expired_deadline int := 0;
  v_expired_usage int := 0;
  v_row RECORD;
  v_total_decrement int := 0;
BEGIN
  PERFORM 1 FROM public.profiles WHERE id = p_profile_id AND tg_id = p_tg_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Not authorized');
  END IF;

  -- Unclaimed grants past claim deadline
  FOR v_row IN
    SELECT id, remaining FROM public.bonus_spin_grants
    WHERE profile_id = p_profile_id AND status = 'granted'
      AND claim_deadline IS NOT NULL AND claim_deadline < now()
    FOR UPDATE
  LOOP
    UPDATE public.bonus_spin_grants SET status = 'expired', expires_at = now() WHERE id = v_row.id;
    INSERT INTO public.bonus_spin_grant_audit (grant_id, profile_id, action, amount, remaining_after, actor)
    VALUES (v_row.id, p_profile_id, 'expire_claim_deadline', 0, v_row.remaining, 'system');
    v_expired_deadline := v_expired_deadline + 1;
  END LOOP;

  -- Claimed grants past usage expiry
  FOR v_row IN
    SELECT id, remaining FROM public.bonus_spin_grants
    WHERE profile_id = p_profile_id AND status = 'claimed'
      AND expires_at IS NOT NULL AND expires_at < now()
    FOR UPDATE
  LOOP
    UPDATE public.bonus_spin_grants SET status = 'expired' WHERE id = v_row.id;
    INSERT INTO public.bonus_spin_grant_audit (grant_id, profile_id, action, amount, remaining_after, actor)
    VALUES (v_row.id, p_profile_id, 'expire_usage', v_row.remaining, 0, 'system');
    v_total_decrement := v_total_decrement + v_row.remaining;
    v_expired_usage := v_expired_usage + 1;
  END LOOP;

  IF v_total_decrement > 0 THEN
    UPDATE public.profiles
      SET bonus_spins = GREATEST(bonus_spins - v_total_decrement, 0)
      WHERE id = p_profile_id;
  END IF;

  RETURN jsonb_build_object('success', true, 'expired_deadline', v_expired_deadline, 'expired_usage', v_expired_usage);
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.expire_bonus_spins(uuid, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.expire_bonus_spins(uuid, bigint) TO anon, authenticated;

-- 8. get_claimable_bonus_grants (member-facing read)
CREATE OR REPLACE FUNCTION public.get_claimable_bonus_grants(
  p_profile_id uuid,
  p_tg_id bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_balance int;
  v_claimable jsonb;
  v_claimed jsonb;
BEGIN
  SELECT COALESCE(bonus_spins, 0) INTO v_balance FROM public.profiles WHERE id = p_profile_id AND tg_id = p_tg_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Not authorized');
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', g.id, 'amount', g.amount, 'remaining', g.remaining, 'reason', g.reason,
    'granted_at', g.granted_at, 'claim_deadline', g.claim_deadline
  ) ORDER BY g.granted_at ASC), '[]'::jsonb) INTO v_claimable
  FROM public.bonus_spin_grants g
  WHERE g.profile_id = p_profile_id AND g.status = 'granted'
    AND g.remaining > 0
    AND (g.claim_deadline IS NULL OR g.claim_deadline > now());

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', g.id, 'remaining', g.remaining, 'expires_at', g.expires_at
  ) ORDER BY g.expires_at ASC NULLS LAST), '[]'::jsonb) INTO v_claimed
  FROM public.bonus_spin_grants g
  WHERE g.profile_id = p_profile_id AND g.status = 'claimed'
    AND g.remaining > 0
    AND (g.expires_at IS NULL OR g.expires_at > now());

  RETURN jsonb_build_object('balance', v_balance, 'claimable', v_claimable, 'claimed', v_claimed);
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.get_claimable_bonus_grants(uuid, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_claimable_bonus_grants(uuid, bigint) TO anon, authenticated;

-- 9. process_spin updated to consume from claimed non-expired grants
CREATE OR REPLACE FUNCTION public.process_spin(p_profile_id uuid, p_tg_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_profile RECORD;
  v_today date := CURRENT_DATE;
  v_prize RECORD;
  v_total_weight numeric;
  v_roll numeric;
  v_cumulative numeric := 0;
  v_prize_index int := 0;
  v_has_bonus boolean := false;
  v_access public.special_spin_access%ROWTYPE;
  v_has_access boolean := false;
  v_config text := 'normal';
  v_prize_label text;
  v_grant public.bonus_spin_grants%ROWTYPE;
  v_grant_id uuid;
BEGIN
  SELECT * INTO v_profile FROM profiles WHERE id = p_profile_id AND tg_id = p_tg_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  -- First sweep this member's expired bonus grants so the balance is accurate
  PERFORM public.expire_bonus_spins(p_profile_id, p_tg_id);

  -- Re-read bonus balance after expiry sweep
  SELECT COALESCE(bonus_spins, 0) INTO v_has_bonus FROM profiles WHERE id = p_profile_id;
  IF v_profile.last_spin_at = v_today AND v_has_bonus <= 0 THEN
    RETURN jsonb_build_object('error', 'Already spun today');
  END IF;

  IF v_profile.last_spin_at = v_today AND v_has_bonus > 0 THEN
    v_has_bonus := true;
  ELSIF v_profile.last_spin_at <> v_today THEN
    v_has_bonus := false;
  END IF;

  -- Lock a claimed, non-expired grant with remaining spins when using a bonus
  IF v_has_bonus THEN
    SELECT * INTO v_grant FROM public.bonus_spin_grants
      WHERE profile_id = p_profile_id
        AND status = 'claimed'
        AND remaining > 0
        AND (expires_at IS NULL OR expires_at > now())
      ORDER BY expires_at ASC NULLS LAST, claimed_at ASC
      LIMIT 1
      FOR UPDATE;
    IF NOT FOUND THEN
      -- Stale balance; correct it and fall back to daily free spin if available
      UPDATE profiles SET bonus_spins = 0 WHERE id = p_profile_id AND bonus_spins > 0;
      IF v_profile.last_spin_at = v_today THEN
        RETURN jsonb_build_object('error', 'Already spun today');
      END IF;
      v_has_bonus := false;
    END IF;
  END IF;

  -- Check for special spin access
  SELECT * INTO v_access FROM public.special_spin_access WHERE profile_id = p_profile_id;
  IF FOUND AND v_access.enabled = true THEN
    v_has_access := true;
    IF v_access.eligible_25 AND v_access.eligible_50 THEN
      v_config := 'special_25_50';
    ELSIF v_access.eligible_25 THEN
      v_config := 'special_25';
    ELSIF v_access.eligible_50 THEN
      v_config := 'special_50';
    ELSE
      v_has_access := false;
      v_config := 'normal';
    END IF;
  END IF;

  IF v_config = 'special_25' THEN
    SELECT COALESCE(SUM(
      CASE prize_order WHEN 8 THEN 1.0000 WHEN 9 THEN 0.0100 ELSE probability END
    ), 0) INTO v_total_weight FROM spin_prizes WHERE is_active = true;
  ELSIF v_config = 'special_50' THEN
    SELECT COALESCE(SUM(
      CASE prize_order WHEN 9 THEN 1.0000 WHEN 8 THEN 0.0200 ELSE probability END
    ), 0) INTO v_total_weight FROM spin_prizes WHERE is_active = true;
  ELSIF v_config = 'special_25_50' THEN
    SELECT COALESCE(SUM(
      CASE prize_order WHEN 8 THEN 1.0000 WHEN 9 THEN 0.5000 ELSE probability END
    ), 0) INTO v_total_weight FROM spin_prizes WHERE is_active = true;
  ELSE
    SELECT COALESCE(SUM(probability), 0) INTO v_total_weight FROM spin_prizes WHERE is_active = true;
  END IF;

  IF v_total_weight <= 0 THEN
    RETURN jsonb_build_object('error', 'No prizes available');
  END IF;

  v_roll := random() * v_total_weight;
  v_cumulative := 0;

  FOR v_prize IN
    SELECT *,
      ROW_NUMBER() OVER (ORDER BY prize_order) - 1 as idx,
      CASE
        WHEN v_config = 'special_25' AND prize_order = 8 THEN 1.0000
        WHEN v_config = 'special_25' AND prize_order = 9 THEN 0.0100
        WHEN v_config = 'special_50' AND prize_order = 9 THEN 1.0000
        WHEN v_config = 'special_50' AND prize_order = 8 THEN 0.0200
        WHEN v_config = 'special_25_50' AND prize_order = 8 THEN 1.0000
        WHEN v_config = 'special_25_50' AND prize_order = 9 THEN 0.5000
        ELSE probability
      END AS effective_weight
    FROM spin_prizes WHERE is_active = true ORDER BY prize_order
  LOOP
    v_cumulative := v_cumulative + v_prize.effective_weight;
    IF v_roll < v_cumulative THEN
      v_prize_index := v_prize.idx;
      v_prize_label := v_prize.label;
      EXIT;
    END IF;
  END LOOP;

  IF v_prize.id IS NULL THEN
    SELECT *, ROW_NUMBER() OVER (ORDER BY prize_order) - 1 as idx
      INTO v_prize
      FROM spin_prizes WHERE is_active = true
      ORDER BY prize_order DESC LIMIT 1;
    v_prize_index := v_prize.idx;
    v_prize_label := v_prize.label;
  END IF;

  -- Consume the bonus spin from the locked grant, or mark the daily free spin
  IF v_has_bonus AND v_grant.id IS NOT NULL THEN
    v_grant_id := v_grant.id;
    UPDATE public.bonus_spin_grants
      SET remaining = remaining - 1,
          used_count = used_count + 1,
          status = CASE WHEN remaining - 1 = 0 THEN 'revoked' ELSE status END
      WHERE id = v_grant_id;
    -- 'use_complete' when this was the last remaining spin, else 'use'
    INSERT INTO public.bonus_spin_grant_audit (grant_id, profile_id, action, amount, remaining_after, actor)
    VALUES (v_grant_id, p_profile_id,
      CASE WHEN v_grant.remaining - 1 = 0 THEN 'use_complete' ELSE 'use' END,
      1, v_grant.remaining - 1, 'member');
    UPDATE profiles SET bonus_spins = GREATEST(bonus_spins - 1, 0) WHERE id = p_profile_id;
  ELSE
    UPDATE profiles SET last_spin_at = v_today, spin_count = spin_count + 1 WHERE id = p_profile_id;
  END IF;

  -- Credit the MNX reward exactly once
  UPDATE profiles
    SET balance = balance + v_prize.prize_value,
        withdrawable_balance = withdrawable_balance + v_prize.prize_value
    WHERE id = p_profile_id;

  INSERT INTO transactions (profile_id, type, amount, status, description)
  VALUES (p_profile_id, 'spin', v_prize.prize_value, 'completed', 'Spin & Win reward');

  INSERT INTO spin_history (profile_id, prize_amount, spin_date, reward_status, probability_config, prize_label)
  VALUES (p_profile_id, v_prize.prize_value, v_today, 'credited', v_config, v_prize_label);

  RETURN jsonb_build_object('success', true, 'prize', v_prize.prize_value, 'index', v_prize_index, 'used_bonus', v_has_bonus AND v_grant_id IS NOT NULL);
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.process_spin(uuid, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.process_spin(uuid, bigint) TO anon, authenticated;

-- 10. admin_revoke_bonus_spins updated for new lifecycle
CREATE OR REPLACE FUNCTION public.admin_revoke_bonus_spins(
  p_profile_id uuid,
  p_amount int,
  p_actor text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_target int;
  v_remaining_to_revoke int;
  v_row RECORD;
  v_take int;
  v_revoked int := 0;
  v_claimed_decrement int := 0;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RETURN jsonb_build_object('error', 'Amount must be a positive number');
  END IF;

  SELECT COALESCE(bonus_spins, 0) INTO v_target FROM public.profiles WHERE id = p_profile_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  -- Revoke from claimed (usable) grants first since those count toward the live balance,
  -- then from granted (unclaimed) grants.
  v_remaining_to_revoke := p_amount;

  FOR v_row IN
    SELECT id, remaining, status FROM public.bonus_spin_grants
    WHERE profile_id = p_profile_id
      AND status IN ('claimed','granted')
      AND remaining > 0
    ORDER BY (CASE status WHEN 'claimed' THEN 0 ELSE 1 END), expires_at ASC NULLS LAST, granted_at ASC
    FOR UPDATE
  LOOP
    EXIT WHEN v_remaining_to_revoke <= 0;
    v_take := LEAST(v_row.remaining, v_remaining_to_revoke);

    UPDATE public.bonus_spin_grants
      SET remaining = remaining - v_take,
          status = CASE WHEN remaining - v_take = 0 THEN 'revoked' ELSE status END,
          revoked_at = CASE WHEN remaining - v_take = 0 THEN now() ELSE revoked_at END,
          expires_at = CASE WHEN remaining - v_take = 0 THEN NULL ELSE expires_at END
      WHERE id = v_row.id;

    IF v_row.status = 'claimed' THEN
      v_claimed_decrement := v_claimed_decrement + v_take;
    END IF;

    INSERT INTO public.bonus_spin_grant_audit (grant_id, profile_id, action, amount, remaining_after, actor)
    VALUES (v_row.id, p_profile_id, CASE WHEN v_take = v_row.remaining THEN 'revoke' ELSE 'revoke_partial' END, v_take, v_row.remaining - v_take, p_actor);

    v_revoked := v_revoked + v_take;
    v_remaining_to_revoke := v_remaining_to_revoke - v_take;
  END LOOP;

  IF v_claimed_decrement > 0 THEN
    UPDATE public.profiles
      SET bonus_spins = GREATEST(bonus_spins - v_claimed_decrement, 0)
      WHERE id = p_profile_id;
  END IF;

  RETURN jsonb_build_object('success', true, 'revoked_count', v_revoked);
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.admin_revoke_bonus_spins(uuid, int, text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.admin_revoke_bonus_spins(uuid, int, text) FROM anon, authenticated;

-- 11. admin_list_bonus_spin_grants updated with lifecycle fields
CREATE OR REPLACE FUNCTION public.admin_list_bonus_spin_grants(
  p_profile_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_balance int;
  v_grants jsonb;
BEGIN
  SELECT COALESCE(bonus_spins, 0) INTO v_balance FROM public.profiles WHERE id = p_profile_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', g.id, 'amount', g.amount, 'remaining', g.remaining, 'reason', g.reason,
    'granted_by', g.granted_by, 'granted_at', g.granted_at, 'is_active', g.is_active,
    'status', g.status, 'claim_deadline', g.claim_deadline, 'usage_expiry_seconds', g.usage_expiry_seconds,
    'claimed_at', g.claimed_at, 'expires_at', g.expires_at, 'used_count', g.used_count
  ) ORDER BY g.granted_at DESC), '[]'::jsonb) INTO v_grants
  FROM public.bonus_spin_grants g
  WHERE g.profile_id = p_profile_id;

  RETURN jsonb_build_object('balance', v_balance, 'grants', v_grants);
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.admin_list_bonus_spin_grants(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.admin_list_bonus_spin_grants(uuid) FROM anon, authenticated;
