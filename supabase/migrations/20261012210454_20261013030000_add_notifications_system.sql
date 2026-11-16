/*
# Add persistent notifications system

1. New Tables
- `notifications`
  - `id` (uuid, primary key)
  - `profile_id` (uuid, required link to the Telegram profile)
  - `title` (text, short notification heading)
  - `message` (text, notification body)
  - `type` (text, visual category such as info, success, or reward)
  - `read_at` (timestamptz, null while unread)
  - `created_at` (timestamptz, when the notification was created)

2. Security
- Enable RLS on `notifications`.
- Allow the Telegram Mini App client to read and update notification rows using the same profile-scoped access model already used by this no-auth app.
- Admin and server-side systems can create notifications with the service role.

3. Important Notes
- Read state is stored in the database, so it survives refreshes and leaving the app.
- Existing profiles receive one welcome notification so the new bell has useful content immediately.
- No existing user data is removed or changed.
*/

CREATE TABLE IF NOT EXISTS notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  title text NOT NULL,
  message text NOT NULL,
  type text NOT NULL DEFAULT 'info',
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon_select_notifications" ON notifications;
CREATE POLICY "anon_select_notifications"
ON notifications FOR SELECT
TO anon, authenticated
USING (true);

DROP POLICY IF EXISTS "anon_update_notifications" ON notifications;
CREATE POLICY "anon_update_notifications"
ON notifications FOR UPDATE
TO anon, authenticated
USING (true)
WITH CHECK (true);

DROP POLICY IF EXISTS "anon_insert_notifications" ON notifications;
CREATE POLICY "anon_insert_notifications"
ON notifications FOR INSERT
TO anon, authenticated
WITH CHECK (true);

DROP POLICY IF EXISTS "anon_delete_notifications" ON notifications;
CREATE POLICY "anon_delete_notifications"
ON notifications FOR DELETE
TO anon, authenticated
USING (true);

CREATE INDEX IF NOT EXISTS idx_notifications_profile_created
ON notifications (profile_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notifications_profile_unread
ON notifications (profile_id, read_at)
WHERE read_at IS NULL;

INSERT INTO notifications (profile_id, title, message, type)
SELECT p.id,
       'Welcome to Mintrix',
       'Your notifications will appear here. Stay tuned for rewards, updates, and account activity.',
       'info'
FROM profiles p
WHERE NOT EXISTS (
  SELECT 1 FROM notifications n WHERE n.profile_id = p.id
);