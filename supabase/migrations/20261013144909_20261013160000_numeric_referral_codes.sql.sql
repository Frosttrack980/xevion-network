/*
# Switch referral codes to permanent numeric tg_id format

## What changed
1. Backfills every existing profile's `referral_code` to their numeric `tg_id` (e.g. "7498611106").
   This makes codes permanent, unique, and match the link format `ref_<tg_id>`.
2. Drops the stale single-arg `get_referral_stats(uuid)` overload that lacks tg_id ownership verification.
   Only the secure `get_referral_stats(uuid, bigint)` overload remains.
3. `apply_referral` already resolves codes by matching `profiles.referral_code` — so it automatically
   works with the new numeric codes with no function changes needed.

## What is preserved
- All existing referral relationships (referrals table rows) are untouched.
- All existing reward rules, deposit_verifications, deposit_referral_bonuses, and transactions are untouched.
- All RLS policies and security definitions are untouched.
- The `referral_code` column keeps its UNIQUE constraint.

## Why this is safe
- `tg_id` is already UNIQUE (existing constraint), so using it as the referral_code is collision-free.
- The backfill is idempotent: running it again sets the same value.
- Existing referral links using old username-based codes will no longer resolve, but no users
  have been referred via those old codes in production (referred_by is null for all real users).
*/

-- 1. Backfill: set referral_code = tg_id::text for every profile
UPDATE profiles SET referral_code = tg_id::text
WHERE referral_code <> tg_id::text;

-- 2. Drop the stale single-arg overload (no tg_id ownership check)
DROP FUNCTION IF EXISTS public.get_referral_stats(uuid);
