/*
# Add chat-only announcement delivery

1. Modified Tables
- `notifications`
- Add `delivery_channel` to identify whether an announcement belongs in the in-app notification center and chat, or chat only.

2. Delivery Behavior
- Existing notifications default to `both`, preserving current behavior.
- New chat-only announcements use `chat` and remain available for Telegram message editing and recall without appearing in the in-app notification center.

3. Security
- No new tables or policies are introduced.
- Existing notification access policies remain unchanged.

4. Important Notes
- No existing notification content is removed or changed.
- The column is constrained to the supported delivery values.
*/

ALTER TABLE notifications
ADD COLUMN IF NOT EXISTS delivery_channel text NOT NULL DEFAULT 'both';

ALTER TABLE notifications
DROP CONSTRAINT IF EXISTS notifications_delivery_channel_check;

ALTER TABLE notifications
ADD CONSTRAINT notifications_delivery_channel_check
CHECK (delivery_channel IN ('both', 'chat'));

CREATE INDEX IF NOT EXISTS idx_notifications_delivery_channel
ON notifications (profile_id, delivery_channel, created_at DESC);