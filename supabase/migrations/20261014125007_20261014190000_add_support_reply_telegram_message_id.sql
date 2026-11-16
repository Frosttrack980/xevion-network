/*
# Track Telegram support reply messages

1. Modified Tables
- `support_messages`
  - Add `telegram_message_id` (bigint, nullable) to link a saved admin reply to the
    message sent by the Telegram Bot API.

2. Behavior
- New support replies can be edited or deleted in Telegram when the Bot API returns
  the sent message ID.
- Existing replies remain editable and removable from the in-app conversation even
  though they do not have a historical Telegram message ID.

3. Security
- No new direct client permissions are added.
- Admin reply management continues through the protected `reply-support` edge function.
- Existing row-level security policies remain unchanged.

4. Important Notes
- The column is nullable so existing support history is preserved without changing
  or removing any user data.
- The migration is idempotent and safe to apply more than once.
*/

ALTER TABLE support_messages
  ADD COLUMN IF NOT EXISTS telegram_message_id bigint;
