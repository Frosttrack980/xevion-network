/*
# Restore Original Mining Plan Icons

1. Root Cause Fixed
- Migration `20261213000000_admin_mining_plan_icon_and_preservation.sql` used
  `ADD COLUMN IF NOT EXISTS icon text DEFAULT 'pickaxe'`. In PostgreSQL, adding a
  column with a non-null DEFAULT populates every existing row with `'pickaxe'`,
  which prevented the subsequent `WHERE icon IS NULL OR btrim(icon) = ''` backfill
  from assigning each tier's original icon.

2. Changes
- Drops the `'pickaxe'` column default on `public.investment_plans.icon` so plans
  never silently default to `'pickaxe'`.
- Restores each original plan's original icon (`Free Plan` -> `pickaxe`,
  `Starter` -> `rocket`, `Bronze` -> `award`, `Silver` -> `star`,
  `Gold` -> `crown`, `Platinum` -> `sparkles`, `Diamond` -> `diamond`,
  `Emerald` -> `gem`, `Ruby` -> `gem`, `Whale` -> `crown`) only when `icon` is
  currently NULL, blank, or stuck on the erroneous `'pickaxe'` default for a
  non-Free tier.
- Preserves any custom non-pickaxe icon explicitly saved in Admin, and does not
  modify plan names, descriptions, prices, mining rates, daily ROI, status, or
  any user plans/balances.
*/

ALTER TABLE public.investment_plans
  ALTER COLUMN icon DROP DEFAULT;

UPDATE public.investment_plans
SET icon = CASE
  WHEN name = 'Free Plan' OR sort_order = 0 THEN 'pickaxe'
  WHEN name = 'Starter' OR sort_order = 1 THEN 'rocket'
  WHEN name = 'Bronze' OR sort_order = 2 THEN 'award'
  WHEN name = 'Silver' OR sort_order = 3 THEN 'star'
  WHEN name = 'Gold' OR sort_order = 4 THEN 'crown'
  WHEN name = 'Platinum' OR sort_order = 5 THEN 'sparkles'
  WHEN name = 'Diamond' OR sort_order = 6 THEN 'diamond'
  WHEN name = 'Emerald' OR sort_order = 7 THEN 'gem'
  WHEN name = 'Ruby' OR sort_order = 8 THEN 'gem'
  WHEN name = 'Whale' OR sort_order = 9 THEN 'crown'
  ELSE NULLIF(btrim(icon), '')
END
WHERE icon IS NULL
   OR btrim(icon) = ''
   OR (
     btrim(icon) = 'pickaxe'
     AND name <> 'Free Plan'
     AND COALESCE(sort_order, -1) <> 0
   );
