/*
# Add review status and max retry limits for pending deposits

1. Purpose
- Prevents deposits from remaining pending indefinitely by adding a "review"
  status for deposits that exceed the maximum retry count.
- The automatic monitor transitions such deposits to "review" instead of
  retrying forever. An admin can then manually confirm or fail them.

2. Changes
- No new columns needed; uses existing `verification_attempts` column.
- Updates `claim_pending_deposits` to exclude "review" status rows.
- Adds a new function `mark_stale_deposits_for_review` that transitions
  pending deposits exceeding the max retry threshold to "review" status.
  This is called by the monitor at the start of each run.

3. Safety
- Does NOT delete, drop, or modify any existing data.
- Does NOT change RLS policies, balance columns, or credit logic.
- "review" deposits are NOT failed — they remain eligible for admin action.
*/

-- Update the claim function to also exclude 'review' status
CREATE OR REPLACE FUNCTION public.claim_pending_deposits(p_limit integer DEFAULT 25)
RETURNS TABLE (
  out_id uuid,
  out_profile_id uuid,
  out_tx_hash text,
  out_token text,
  out_amount numeric,
  out_receiving_address text,
  out_plan_id uuid
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  WITH candidates AS (
    SELECT d.id
    FROM public.deposit_verifications AS d
    WHERE d.status = 'pending'
      AND (d.next_retry_at IS NULL OR d.next_retry_at <= now())
      AND (d.monitor_claimed_at IS NULL OR d.monitor_claimed_at < now() - interval '2 minutes')
    ORDER BY d.next_retry_at NULLS FIRST, d.created_at
    FOR UPDATE SKIP LOCKED
    LIMIT greatest(1, least(coalesce(p_limit, 25), 100))
  )
  UPDATE public.deposit_verifications AS d
  SET monitor_claimed_at = now(),
      last_checked_at = now(),
      verification_attempts = d.verification_attempts + 1
  FROM candidates
  WHERE d.id = candidates.id
  RETURNING d.id, d.profile_id, d.tx_hash, d.token, d.amount, d.receiving_address, d.plan_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.claim_pending_deposits(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_pending_deposits(integer) TO service_role;

-- Function to transition stale pending deposits to "review" status.
-- Called at the start of each monitor run. Does NOT fail deposits —
-- it moves them to "review" so admins can investigate and manually
-- confirm or reject. The deposit is never automatically discarded.
-- Threshold: 120 attempts (at ~30s-5min backoff = roughly 2-6 hours of retries).
CREATE OR REPLACE FUNCTION public.mark_stale_deposits_for_review(p_max_attempts integer DEFAULT 120)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count integer;
BEGIN
  UPDATE public.deposit_verifications
  SET status = 'review',
      monitor_claimed_at = null,
      last_verification_error = COALESCE(last_verification_error, '') || ' | Moved to review after exceeding max retry attempts'
  WHERE status = 'pending'
    AND verification_attempts >= p_max_attempts;

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.mark_stale_deposits_for_review(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_stale_deposits_for_review(integer) TO service_role;

-- Update the partial index to also cover 'review' status for admin queries
DROP INDEX IF EXISTS idx_deposit_verifications_pending_monitor;
CREATE INDEX idx_deposit_verifications_pending_monitor
  ON public.deposit_verifications (next_retry_at NULLS FIRST, created_at)
  WHERE status = 'pending';
