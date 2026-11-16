/*
# Revoke dangerous table privileges from anon and authenticated

## Plain-English purpose
A database-wide audit found that every public table still granted TRUNCATE, REFERENCES, and TRIGGER privileges to anonymous and signed-in app users. TRUNCATE bypasses row-level security entirely, so anyone with the anon API key could wipe an entire table with a single request. This removes those dangerous privileges from every public table, keeping only the minimum the app actually needs.

## Security changes
1. Revoke ALL privileges (TRUNCATE, REFERENCES, TRIGGER, and any leftover INSERT/UPDATE/DELETE) from `anon` and `authenticated` on tables the app never touches directly from the browser:
   - profiles, transactions, user_plans, wallet_connections, withdrawal_requests, referrals, task_completions, deposit_verifications, deposit_referral_bonuses, bonus_spin_grants, bonus_spin_grant_audit, notification_audit_log, notification_campaigns, swap_transactions
2. On tables the browser reads directly (public/shared data), keep only SELECT and revoke everything else:
   - tasks, investment_plans, spin_plan_prizes, swap_settings
3. On support_messages, keep only INSERT (the anon INSERT policy + the verified-RPC insert path) and revoke TRUNCATE/REFERENCES/TRIGGER.
4. service_role keeps ALL privileges on every table (used by protected edge functions and SECURITY DEFINER functions, bypasses RLS).
5. No rows are deleted or changed. No columns, tables, or functions are removed.
6. Profiles INSERT is now handled server-side by the verify-auth edge function using the service role key, so the frontend no longer needs direct INSERT access.
*/

-- Tables the browser never touches directly: revoke everything from anon/authenticated
REVOKE ALL PRIVILEGES ON TABLE public.profiles FROM anon, authenticated;
REVOKE ALL PRIVILEGES ON TABLE public.transactions FROM anon, authenticated;
REVOKE ALL PRIVILEGES ON TABLE public.user_plans FROM anon, authenticated;
REVOKE ALL PRIVILEGES ON TABLE public.wallet_connections FROM anon, authenticated;
REVOKE ALL PRIVILEGES ON TABLE public.withdrawal_requests FROM anon, authenticated;
REVOKE ALL PRIVILEGES ON TABLE public.referrals FROM anon, authenticated;
REVOKE ALL PRIVILEGES ON TABLE public.task_completions FROM anon, authenticated;
REVOKE ALL PRIVILEGES ON TABLE public.deposit_verifications FROM anon, authenticated;
REVOKE ALL PRIVILEGES ON TABLE public.deposit_referral_bonuses FROM anon, authenticated;
REVOKE ALL PRIVILEGES ON TABLE public.bonus_spin_grants FROM anon, authenticated;
REVOKE ALL PRIVILEGES ON TABLE public.bonus_spin_grant_audit FROM anon, authenticated;
REVOKE ALL PRIVILEGES ON TABLE public.notification_audit_log FROM anon, authenticated;
REVOKE ALL PRIVILEGES ON TABLE public.notification_campaigns FROM anon, authenticated;
REVOKE ALL PRIVILEGES ON TABLE public.swap_transactions FROM anon, authenticated;
REVOKE ALL PRIVILEGES ON TABLE public.notifications FROM anon, authenticated;

-- Public-read tables: keep SELECT only, revoke TRUNCATE/REFERENCES/TRIGGER and any writes
REVOKE TRUNCATE, REFERENCES, TRIGGER, INSERT, UPDATE, DELETE ON TABLE public.tasks FROM anon, authenticated;
REVOKE TRUNCATE, REFERENCES, TRIGGER, INSERT, UPDATE, DELETE ON TABLE public.investment_plans FROM anon, authenticated;
REVOKE TRUNCATE, REFERENCES, TRIGGER, INSERT, UPDATE, DELETE ON TABLE public.spin_plan_prizes FROM anon, authenticated;
REVOKE TRUNCATE, REFERENCES, TRIGGER, INSERT, UPDATE, DELETE ON TABLE public.swap_settings FROM anon, authenticated;

-- support_messages: keep INSERT (anon INSERT policy exists), revoke everything else
REVOKE TRUNCATE, REFERENCES, TRIGGER, SELECT, UPDATE, DELETE ON TABLE public.support_messages FROM anon, authenticated;

-- Ensure service_role retains full access on all affected tables
GRANT ALL PRIVILEGES ON TABLE public.profiles TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.transactions TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.user_plans TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.wallet_connections TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.withdrawal_requests TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.referrals TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.task_completions TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.deposit_verifications TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.deposit_referral_bonuses TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.bonus_spin_grants TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.bonus_spin_grant_audit TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.notification_audit_log TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.notification_campaigns TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.swap_transactions TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.notifications TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.tasks TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.investment_plans TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.spin_plan_prizes TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.swap_settings TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.support_messages TO service_role;

-- Drop the now-unnecessary anon INSERT policy on profiles (creation moved server-side)
DROP POLICY IF EXISTS "anon_insert_profiles" ON public.profiles;
