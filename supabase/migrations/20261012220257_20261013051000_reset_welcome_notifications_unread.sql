/*
# Reset welcome notifications to unread

1. Purpose
- Make the initial Mintrix welcome message unread for every existing profile.
- Preserve normal read behavior after the user opens or marks the welcome message as read.

2. Modified Data
- `notifications.read_at`
  - Set to null only for the notification titled `Welcome to Mintrix`.
  - No other notification types or messages are changed.

3. Important Notes
- This is a one-time alignment of existing profiles with the requirement that the initial welcome is unread.
- New profiles continue to receive an unread welcome notification from the profile-creation trigger.
*/

UPDATE public.notifications
SET read_at = NULL
WHERE title = 'Welcome to Mintrix';