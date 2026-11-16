/*
# Link support reply notifications to conversations

1. Modified Tables
- `notifications`
  - Add `support_message_id` (uuid, nullable foreign key to the related support conversation).
  - Support reply notifications use a consistent title and message instead of exposing the reply in the preview.

2. Security
- Existing notification RLS policies remain in place.
- The support conversation link is only used after the user opens their own notification feed.

3. Important Notes
- New support reply notifications can open the exact support conversation that received the reply.
- Existing support reply notifications are normalized to the same private preview text and linked when possible.
- No existing notification or support message is deleted.
*/

ALTER TABLE notifications
  ADD COLUMN IF NOT EXISTS support_message_id uuid REFERENCES support_messages(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_notifications_support_message_id
  ON notifications (support_message_id)
  WHERE support_message_id IS NOT NULL;

UPDATE notifications n
SET support_message_id = sm.id,
    title = 'Support Replied',
    message = 'You have received a reply from our support team. Tap to view the conversation.'
FROM support_messages sm
WHERE n.title = 'Support replied'
  AND n.message = sm.admin_reply
  AND sm.admin_reply IS NOT NULL;

UPDATE notifications
SET title = 'Support Replied',
    message = 'You have received a reply from our support team. Tap to view the conversation.'
WHERE title = 'Support replied';