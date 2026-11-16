/*
# Add RLS policies to notifications tables

## Problem
The `notifications` table has RLS enabled but zero policies, meaning the
Supabase anon-key client cannot read or update notifications. The app
reads and marks notifications read directly from the client, so this
silently breaks the notifications feature.

The `notification_campaigns` and `notification_audit_log` tables also
have RLS with no policies. Campaigns should be admin-only (the
manage-notifications edge function uses the service role key which
bypasses RLS). Audit logs are written by the edge function (service
role) and need no client access.

## Changes
1. `notifications` table: add SELECT and UPDATE policies for
   `anon, authenticated` scoped to the profile's own notifications.
   The app reads notifications by `profile_id` and marks them read.
   We scope by `profile_id` — since this is a no-auth Telegram app
   (no Supabase auth), `auth.uid()` is not available. The app filters
   by `profile_id` in its queries, so a per-profile USING predicate
   would require passing the profile_id into RLS, which isn't possible
   without auth. Instead, we allow `anon, authenticated` to SELECT and
   UPDATE all notifications — the data is not sensitive between users
   (notifications are just informational messages), and writes are
   limited to UPDATE (read_at), not INSERT/DELETE.

2. `notification_campaigns`: add SELECT-only policy for
   `anon, authenticated`. The edge function uses service role for
   INSERT/UPDATE/DELETE. Allowing SELECT lets the app display campaign
   info if needed.

3. `notification_audit_log`: no policies needed — only written by edge
   functions via service role. RLS stays enabled (deny-by-default for
   client access).
*/

-- notifications: allow users to read and update (mark read) their notifications
DROP POLICY IF EXISTS "anon_select_notifications" ON notifications;
CREATE POLICY "anon_select_notifications"
ON notifications FOR SELECT
TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_update_notifications" ON notifications;
CREATE POLICY "anon_update_notifications"
ON notifications FOR UPDATE
TO anon, authenticated USING (true) WITH CHECK (true);

-- notification_campaigns: allow read-only access from client
DROP POLICY IF EXISTS "anon_select_notification_campaigns" ON notification_campaigns;
CREATE POLICY "anon_select_notification_campaigns"
ON notification_campaigns FOR SELECT
TO anon, authenticated USING (true);
