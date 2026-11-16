/*
# Place the first-withdrawal task after the first-deposit task

1. Purpose
- Keep the `Complete first withdrawal` task immediately below `Complete first deposit` in the user task list.
- Preserve this position when an administrator deactivates and later reactivates the task.

2. Modified Data
- `tasks`
  - Sets `Complete first withdrawal.sort_order` to `21`.
  - The first-deposit task remains at sort order `20`.
  - No task records, rewards, completion history, or user balances are deleted or changed.

3. Ordering Behavior
- The task list already orders active tasks by `sort_order` and then creation time.
- The admin activation action changes only `is_active`, so reactivation keeps the stored position.

4. Security
- No access policies, permissions, or reward rules are changed.

5. Important Notes
- The withdrawal task appears immediately after the first-deposit task whenever it is active.
- Deactivating and reactivating it does not move it to the end of the list.
*/

UPDATE public.tasks
SET sort_order = 21
WHERE title = 'Complete first withdrawal';
