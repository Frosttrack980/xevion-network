/*
# Update official Telegram channel verification ID

1. Purpose
- Point the existing official-channel task at the recreated Telegram channel.
- Preserve the current task title, description, username, action URL, reward, completion history, and all other task settings.

2. Modified Data
- `tasks.verification_channel_id`
  - Change the official channel task from the deleted channel ID to `-1003940059021`.
- `tasks.verification_channel_username`
  - Remains `MintrixOfficial`.
- `tasks.action_url`
  - Remains `https://t.me/MintrixOfficial`.
- `tasks.reward`
  - Remains `0.5000` MNX.

3. Security
- No tables, policies, grants, functions, or secrets are changed.
- The existing server-side Telegram membership verification continues to read the channel ID from the task row and authenticate the Telegram user before awarding the task.

4. Important Notes
- Only the single active `channel_join` task for `MintrixOfficial` is updated.
- Existing task completions and rewards are not deleted or recalculated.
- The Telegram bot must remain an administrator of the recreated channel for Telegram's `getChatMember` check to work.
*/

UPDATE public.tasks
SET verification_channel_id = '-1003940059021'
WHERE verification_type = 'channel_join'
  AND verification_channel_username = 'MintrixOfficial';