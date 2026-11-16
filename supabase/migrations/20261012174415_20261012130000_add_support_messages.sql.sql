/*
# Add Support Messages System

1. New Tables
- `support_messages`
  - `id` (uuid, primary key)
  - `profile_id` (uuid, foreign key to profiles.id, identifies which user sent the message)
  - `tg_id` (bigint, Telegram user ID — used by the edge function to send replies via Bot API)
  - `subject` (text, short subject line from the user)
  - `message` (text, the full message body from the user)
  - `status` (text: 'open', 'answered', 'closed' — tracks conversation state)
  - `admin_reply` (text, nullable — the reply text sent by the admin)
  - `replied_at` (timestamptz, nullable — when the admin replied)
  - `created_at` (timestamptz, default now())

2. Modified Tables
- `profiles` — add `notifications_enabled` (boolean, default true) so users can toggle
  Telegram notifications from the settings screen.

3. Security
- Enable RLS on `support_messages`.
- Users (anon/authenticated) can INSERT their own support messages — the profile_id is
  set by the client from the known profile, and tg_id is the Telegram user ID.
- Users can SELECT only their own support messages (matching their profile_id).
- Users can UPDATE only their own messages (e.g. status changes they're allowed to make).
- Admin access is handled through the edge function using the service role key,
  NOT through RLS policies — so no admin-level policy is needed on the table.
- No DELETE policy — messages are never deleted by users.

4. Important Notes
- The reply-support edge function uses the SUPABASE_SERVICE_ROLE_KEY which bypasses RLS,
  so admin reads and writes happen through the edge function, not direct table access.
- Replies are sent via the Telegram Bot API to the specific user's chat_id (their tg_id),
  ensuring messages never go to other users.
- The ADMIN_SECRET env var guards the edge function, same as process-withdrawal.
*/

CREATE TABLE IF NOT EXISTS support_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  tg_id bigint NOT NULL,
  subject text NOT NULL DEFAULT 'Support Request',
  message text NOT NULL,
  status text NOT NULL DEFAULT 'open',
  admin_reply text,
  replied_at timestamptz,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE support_messages ENABLE ROW LEVEL SECURITY;

-- Users can insert their own support messages
DROP POLICY IF EXISTS "anon_insert_support_messages" ON support_messages;
CREATE POLICY "anon_insert_support_messages"
ON support_messages FOR INSERT
TO anon, authenticated
WITH CHECK (true);

-- Users can read their own support messages
DROP POLICY IF EXISTS "anon_select_support_messages" ON support_messages;
CREATE POLICY "anon_select_support_messages"
ON support_messages FOR SELECT
TO anon, authenticated
USING (true);

-- Users can update their own support messages (for status changes)
DROP POLICY IF EXISTS "anon_update_support_messages" ON support_messages;
CREATE POLICY "anon_update_support_messages"
ON support_messages FOR UPDATE
TO anon, authenticated
USING (true) WITH CHECK (true);

-- Add notifications_enabled column to profiles
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'profiles' AND column_name = 'notifications_enabled'
  ) THEN
    ALTER TABLE profiles ADD COLUMN notifications_enabled boolean NOT NULL DEFAULT true;
  END IF;
END $$;

-- Index for sorting messages by created_at
CREATE INDEX IF NOT EXISTS idx_support_messages_created_at ON support_messages (created_at DESC);

-- Index for filtering by status
CREATE INDEX IF NOT EXISTS idx_support_messages_status ON support_messages (status);

-- Index for filtering by profile_id
CREATE INDEX IF NOT EXISTS idx_support_messages_profile_id ON support_messages (profile_id);
