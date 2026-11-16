/*
# Schedule automatic pending TON deposit monitoring

1. Purpose
- Enables Supabase's database scheduler and outbound HTTP extension.
- Runs the protected `process-pending-deposits` edge function every minute so deposits are checked even when users close the Telegram Mini App.

2. Scheduled Work
- Job name: `mintrix-deposit-monitor`.
- Frequency: once per minute.
- The worker claims pending rows atomically, verifies them through the existing exact TonAPI verifier, and credits them through the existing atomic credit function.

3. Security
- The scheduled request includes a private monitor key that is checked against the server-only hash stored in `deposit_settings`.
- The worker uses the existing `ADMIN_SECRET` only when calling the existing verifier internally.
- No browser role receives access to the claim function or monitoring credentials.

4. Recovery and Concurrency
- `FOR UPDATE SKIP LOCKED` lets overlapping worker calls process separate deposits independently.
- Stale worker leases are reclaimed after two minutes.
- Pending rows remain retryable after temporary API failures or edge-function restarts.
- Duplicate webhook-like retries remain safe because the existing credit function locks the profile and rejects already credited deposits.

5. Data Safety
- No deposit rows, balances, wallets, or existing application tables are deleted or recreated.
- The only persistent changes are the scheduler configuration and monitoring metadata already added to `deposit_verifications`.
*/

CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

DO $$
DECLARE
  existing_job_id bigint;
BEGIN
  SELECT jobid INTO existing_job_id
  FROM cron.job
  WHERE jobname = 'mintrix-deposit-monitor';

  IF existing_job_id IS NOT NULL THEN
    PERFORM cron.unschedule(existing_job_id);
  END IF;
END;
$$;

SELECT cron.schedule(
  'mintrix-deposit-monitor',
  '* * * * *',
  $$
  SELECT net.http_post(
    url := 'https://ufosglrgtwhfmccpttfr.supabase.co/functions/v1/process-pending-deposits',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'X-Deposit-Monitor-Key', '20aea49908f13797e592021dd03d4cd3a7b1d99f61523cf20ebda764c7320e8a'
    ),
    body := '{}'::jsonb
  );
  $$
);