/*
# Track announcement delivery channel

1. Modified Tables
- `notification_campaigns`
- Add `delivery_channel` to show whether an announcement was sent to both in-app and chat, or chat only.

2. Delivery Behavior
- Existing campaigns default to `both`.
- New chat-only campaigns are recorded as `chat` for clear admin history.

3. Security
- No new tables or policies are introduced.
- Existing campaign access controls remain unchanged.

4. Important Notes
- No existing campaign data is removed or changed.
*/

ALTER TABLE notification_campaigns
ADD COLUMN IF NOT EXISTS delivery_channel text NOT NULL DEFAULT 'both';

ALTER TABLE notification_campaigns
DROP CONSTRAINT IF EXISTS notification_campaigns_delivery_channel_check;

ALTER TABLE notification_campaigns
ADD CONSTRAINT notification_campaigns_delivery_channel_check
CHECK (delivery_channel IN ('both', 'chat'));