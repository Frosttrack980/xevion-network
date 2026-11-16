/*
# Make all mining plans permanent

1. Purpose
- Remove expiration periods from every mining plan.
- Ensure existing and future plan purchases remain active without a time limit.

2. Modified tables
- `investment_plans.duration_days`
  - Set to `0` for every existing plan. The column is retained for compatibility with existing data and code, but it no longer represents a user-visible plan duration.
- `user_plans.expires_at`
  - Set to `NULL` for every existing purchase so previously purchased plans do not expire.

3. Purchase behavior
- The currently deployed `purchase_plan(uuid, uuid, bigint)` function already inserts new purchases without an expiry timestamp.
- New purchases therefore remain permanent, and this migration removes legacy expiry timestamps from earlier purchases.

4. Security and data safety
- No tables, rows, accounts, balances, mining rates, or plan prices are deleted.
- No permissions or RLS policies are changed.
- Existing plan purchase history is preserved; only expiration metadata is cleared.

5. Important notes
- The application no longer displays plan duration in the Mining or Admin screens.
- Plan upgrades remain governed by the existing higher-tier-only rules.
*/

UPDATE public.investment_plans
SET duration_days = 0
WHERE duration_days <> 0;

UPDATE public.user_plans
SET expires_at = NULL
WHERE expires_at IS NOT NULL;