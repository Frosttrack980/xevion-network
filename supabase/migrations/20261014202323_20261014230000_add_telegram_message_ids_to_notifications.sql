/*
# Store Telegram message IDs for notification recall

1. New Columns
- `notifications.telegram_message_id` stores the Telegram bot message ID created for each in-app notification recipient.

2. Modified Tables
- `notifications`: adds a nullable Telegram message ID so future notification recalls can remove the matching bot message.

3. Security
- No new tables or policies are introduced.
- Existing access rules remain unchanged.

4. Important Notes
- Existing notifications remain unchanged because their historical Telegram message IDs were not stored.
- New notifications will record the Telegram message ID when delivery succeeds.
*/

ALTER TABLE notifications
  ADD COLUMN IF NOT EXISTS telegram_message_id bigint;