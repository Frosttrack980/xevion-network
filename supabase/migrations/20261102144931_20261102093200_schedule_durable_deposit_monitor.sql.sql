/*
# Schedule automatic pending TON deposit monitoring

1. Purpose
- Enables Supabase's database scheduler and outbound HTTP extension.
- Runs the protected `process-pending-deposits` edge function every minute so deposits are checked even when users close the Telegram Mini App.

2. Scheduled Work
- Job name: `aurevix-deposit-monitor`.
- Frequency: once per minute.
- Invokes `public.invoke_deposit_monitor()`, which reads the endpoint URL and
  monitor secret from Supabase Vault (`aurevix_deposit_monitor_url` and
  `aurevix_deposit_monitor_key`) at runtime and skips safely until configured.

3. Security
- No URLs or monitor secrets are hardcoded in SQL migrations.
- `public.invoke_deposit_monitor()` is SECURITY DEFINER and revoked from
  PUBLIC, anon, and authenticated.
- `process-pending-deposits` checks `X-Deposit-Monitor-Key` against the
  server-side secret/hash using constant-time comparison.
*/

CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

CREATE OR REPLACE FUNCTION public.invoke_deposit_monitor()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public, extensions'
AS $function$
DECLARE
  v_monitor_url text;
  v_monitor_key text;
BEGIN
  IF to_regclass('vault.decrypted_secrets') IS NULL THEN
    RETURN;
  END IF;

  SELECT decrypted_secret INTO v_monitor_url
  FROM vault.decrypted_secrets
  WHERE name = 'aurevix_deposit_monitor_url'
  LIMIT 1;

  SELECT decrypted_secret INTO v_monitor_key
  FROM vault.decrypted_secrets
  WHERE name = 'aurevix_deposit_monitor_key'
  LIMIT 1;

  IF v_monitor_url IS NULL OR btrim(v_monitor_url) = ''
     OR v_monitor_url LIKE 'REPLACE_WITH_%'
     OR v_monitor_key IS NULL OR btrim(v_monitor_key) = ''
     OR v_monitor_key LIKE 'REPLACE_WITH_%' THEN
    RETURN;
  END IF;

  PERFORM net.http_post(
    url := btrim(v_monitor_url),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'X-Deposit-Monitor-Key', btrim(v_monitor_key)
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
  FOR existing_job_id IN
    SELECT jobid FROM cron.job WHERE jobname IN ('mintrix-deposit-monitor', 'aurevix-deposit-monitor')
  LOOP
    PERFORM cron.unschedule(existing_job_id);
  END LOOP;
END;
$$;

SELECT cron.schedule(
  'aurevix-deposit-monitor',
  '* * * * *',
  $$SELECT public.invoke_deposit_monitor();$$
);