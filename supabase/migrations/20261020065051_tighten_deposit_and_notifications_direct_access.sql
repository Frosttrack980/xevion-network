/*
# Tighten direct table access for deposit_verifications and notifications

## Summary
Removes the ability for any anon-key caller to insert arbitrary deposit_verifications
rows or to update any notifications row via the Supabase Data API. Both operations
now happen exclusively through edge functions using the service role key, which
bypasses RLS and is never exposed to the browser.

## Modified Tables
- `public.deposit_verifications`
  - Drops the `anon_insert_deposit_verifications` INSERT policy.
  - Revokes INSERT from `anon` and `authenticated`.
  - SELECT remains open so users can read their own deposit history filtered by
    `profile_id` on the client (the table holds no other-user-readable sensitive
    data beyond deposit amounts, which are already client-filtered).
- `public.notifications`
  - Drops the `anon_update_notifications_own` UPDATE policy.
  - Revokes UPDATE from `anon` and `authenticated`.
  - All notification mutations (mark-read, read-all, recall) continue to go through
    the `manage-notifications` edge function, which verifies Telegram initData and
    uses the service role key.

## Security
- Closes the HIGH-severity findings where any anon-key caller could insert fake
  deposit rows for arbitrary profile_ids or edit any user's notification content.
- No new policies are added; the removed policies were `WITH CHECK (true)` and
  provided no authorization, only an insertion/update path that bypassed identity
  verification.

## Important Notes
1. The `verify-deposit` edge function already inserts deposit_verifications rows
   with the service role client, so this change does not break deposit submission.
2. The `manage-notifications` edge function already updates notifications with the
   service role client, so marking notifications read still works.
3. No data is deleted or rewritten; only permissions are narrowed.
*/

DROP POLICY IF EXISTS "anon_insert_deposit_verifications" ON public.deposit_verifications;
REVOKE INSERT ON public.deposit_verifications FROM anon, authenticated;

DROP POLICY IF EXISTS "anon_update_notifications_own" ON public.notifications;
REVOKE UPDATE ON public.notifications FROM anon, authenticated;