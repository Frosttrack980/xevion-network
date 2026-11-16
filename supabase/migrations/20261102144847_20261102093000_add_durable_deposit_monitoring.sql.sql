/*
# Add durable TON deposit monitoring metadata and atomic claim function

1. Purpose
- Adds server-side monitoring fields to existing `deposit_verifications` rows so pending deposits can be retried after app closure, API outages, or edge-function restarts.
- Adds an atomic claim function using `FOR UPDATE SKIP LOCKED`, allowing multiple monitor invocations to process different deposits concurrently without taking the same deposit twice.

2. Modified Tables
- `deposit_verifications.monitor_claimed_at` (timestamptz, nullable): temporary worker lease for one monitoring attempt.
- `deposit_verifications.next_retry_at` (timestamptz, nullable): earliest time the row may be retried.
- `deposit_verifications.verification_attempts` (integer, not null, default 0): number of server monitor attempts.
- `deposit_verifications.last_verification_error` (text, nullable): internal diagnostic detail for the latest monitor attempt; it is not exposed to users.

3. New Database Function
- `claim_pending_deposits(integer)`: atomically claims eligible pending rows and returns only the fields required by the protected monitor worker.

4. Performance and Concurrency
- Adds a partial index for pending rows ordered by retry time.
- Uses row-level locks with `SKIP LOCKED`, so one slow user's transaction never blocks other users' deposits.
- Existing transaction uniqueness and `credit_verified_deposit` locking remain unchanged.

5. Security
- The claim function is `SECURITY DEFINER` with a fixed `search_path`.
- Execution is revoked from `PUBLIC`, `anon`, and `authenticated`; only `service_role` may claim monitoring work.
- No existing RLS policies, balances, wallets, or deposit records are deleted or replaced.

6. Recovery Notes
- A stale claim older than two minutes becomes eligible again after a worker restart or timeout.
- Pending deposits remain pending until the existing exact TON verification succeeds.
*/

ALTER TABLE public.deposit_verifications
  ADD COLUMN IF NOT EXISTS monitor_claimed_at timestamptz,
  ADD COLUMN IF NOT EXISTS next_retry_at timestamptz,
  ADD COLUMN IF NOT EXISTS verification_attempts integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_verification_error text;

CREATE INDEX IF NOT EXISTS idx_deposit_verifications_pending_monitor
  ON public.deposit_verifications (next_retry_at NULLS FIRST, created_at)
  WHERE status = 'pending';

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