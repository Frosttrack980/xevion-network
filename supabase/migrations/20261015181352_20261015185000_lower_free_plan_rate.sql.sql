/*
# Lower Free plan mining rate

## Purpose
The Free plan was producing 0.01 MNX per hour, which was higher than the
Starter plan's 0.004167 MNX per hour. This made the free tier more profitable
than the first paid tier.

## Changes
- Update the existing `investment_plans` row named `Free Plan`.
- Set its hourly mining rate to 0.001 MNX per hour.
- Keep its price at 0 and daily ROI at 0%.

## Security and data safety
- No tables, columns, policies, or permissions are changed.
- Existing user plan snapshots are not changed; only the Free plan's current
  catalog value is updated for future activations.

## Notes
1. The Free plan now earns 0.024 MNX per day.
2. Starter remains at 0.004167 MNX per hour and is more profitable than Free.
3. The update is limited to the row with the exact name `Free Plan`.
*/

UPDATE investment_plans
SET mining_rate = 0.001,
    daily_roi = 0
WHERE name = 'Free Plan';
