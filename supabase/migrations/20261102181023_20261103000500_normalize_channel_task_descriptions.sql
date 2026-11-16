/*
# Normalize channel task descriptions

1. Modified tasks
- Updates the Promotor channel task description to `Send a join request to the channel`.
- Updates the Advertisement Channel task description to `Send a join request to the channel`.
- Removes the final full stop from both descriptions exactly as requested.

2. Data safety
- No task titles, rewards, activation states, channel IDs, invite links, ordering, or verification rules are changed.
- The update targets only the two named channel tasks and is safe to re-run.

3. Security
- No tables, policies, grants, or server-side verification functions are changed.
*/

UPDATE public.tasks
SET description = 'Send a join request to the channel'
WHERE title IN ('Join our Promotor Channel', 'Join our Advertisement Channel');
