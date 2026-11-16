/*
# Remove per-day unique constraint on spin_history

## What changed
The unique index `spin_history_profile_date_key` on `(profile_id, spin_date)`
prevented more than one spin record per user per day. With bonus spins now
supported, a user can legitimately spin multiple times on the same day, so
this constraint causes a "duplicate key value violates unique constraint" error.

## Fix
Drop the unique index. The non-unique index `spin_history_profile_time_idx`
on `(profile_id, spun_at DESC)` remains for efficient pagination.

## Security
No security changes.
*/

DROP INDEX IF EXISTS public.spin_history_profile_date_key;
