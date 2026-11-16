/*
# Allow in-app bot-only notification delivery

1. Modified Tables
- `notifications`
  - Update the delivery channel constraint to allow `bot`, meaning the notification appears in the in-app bot inbox without Telegram delivery.
- `notification_campaigns`
  - Update the delivery channel constraint to allow `bot`, so campaign history can record in-app bot-only announcements.

2. Delivery Behavior
- Existing `both` and `chat` values remain valid and unchanged.
- New `bot` values are accepted for in-app-only announcements.

3. Security
- No new tables, columns, grants, or policies are introduced.
- Existing row-level security and service-side admin checks remain unchanged.

4. Important Notes
- No existing rows are removed or modified.
- The constraints are replaced in place so the already-deployed notification service can save the new delivery option.
*/

ALTER TABLE notifications
DROP CONSTRAINT IF EXISTS notifications_delivery_channel_check;

ALTER TABLE notifications
ADD CONSTRAINT notifications_delivery_channel_check
CHECK (delivery_channel IN ('both', 'bot', 'chat'));

ALTER TABLE notification_campaigns
DROP CONSTRAINT IF EXISTS notification_campaigns_delivery_channel_check;

ALTER TABLE notification_campaigns
ADD CONSTRAINT notification_campaigns_delivery_channel_check
CHECK (delivery_channel IN ('both', 'bot', 'chat'));