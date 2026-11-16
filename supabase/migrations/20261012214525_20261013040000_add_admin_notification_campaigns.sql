/*
# Add admin notification campaigns and audit history

1. New Tables
- `notification_campaigns`
  - Stores the message, category, target mode, recipient count, sender label, and lifecycle state for each admin announcement.
- `notification_audit_log`
  - Stores an admin-only history of sends, edits, and recalls, including the before and after message values.

2. Modified Tables
- `notifications`
  - Add `campaign_id` to link recipient inbox rows to their admin announcement.
  - Add `recalled_at` so recalled messages disappear from inboxes without destroying audit history.

3. Security
- Notifications are no longer readable or writable through anonymous direct table access.
- Campaign and audit tables have RLS enabled without public policies; only the protected admin edge function uses the service role.
- Recipient notifications are read and changed through server-side Telegram identity verification.

4. Important Notes
- Send, edit, and recall operations are recorded in the audit table.
- Recall hides notifications from recipients while preserving the campaign and audit record.
- No existing notification content is deleted.
*/

ALTER TABLE notifications
  ADD COLUMN IF NOT EXISTS campaign_id uuid,
  ADD COLUMN IF NOT EXISTS recalled_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_notifications_campaign_id
  ON notifications (campaign_id)
  WHERE campaign_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS notification_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  message text NOT NULL,
  type text NOT NULL DEFAULT 'info',
  target_type text NOT NULL CHECK (target_type IN ('all', 'specific')),
  target_profile_id uuid REFERENCES profiles(id) ON DELETE SET NULL,
  recipient_count integer NOT NULL DEFAULT 0,
  sender_label text NOT NULL DEFAULT 'Admin',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'recalled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS notification_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES notification_campaigns(id) ON DELETE CASCADE,
  action text NOT NULL CHECK (action IN ('sent', 'edited', 'recalled')),
  actor_label text NOT NULL DEFAULT 'Admin',
  old_title text,
  old_message text,
  new_title text,
  new_message text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE notification_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_audit_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon_select_notifications" ON notifications;
DROP POLICY IF EXISTS "anon_update_notifications" ON notifications;
DROP POLICY IF EXISTS "anon_insert_notifications" ON notifications;
DROP POLICY IF EXISTS "anon_delete_notifications" ON notifications;

CREATE INDEX IF NOT EXISTS idx_notification_campaigns_created_at
  ON notification_campaigns (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notification_audit_campaign_created
  ON notification_audit_log (campaign_id, created_at DESC);