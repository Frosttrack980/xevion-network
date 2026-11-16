-- Add 'review' to the allowed deposit_verifications statuses.
-- This allows the monitor to move stale pending deposits to 'review'
-- for admin investigation instead of retrying them indefinitely.
ALTER TABLE public.deposit_verifications
  DROP CONSTRAINT deposit_verifications_status_check;

ALTER TABLE public.deposit_verifications
  ADD CONSTRAINT deposit_verifications_status_check
  CHECK (status = ANY (ARRAY['pending'::text, 'confirmed'::text, 'failed'::text, 'review'::text]));
