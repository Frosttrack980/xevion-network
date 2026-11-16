-- Remove obsolete upgrades system (replaced by investment plans)
-- Safe to drop: no longer referenced by any application code

DROP FUNCTION IF EXISTS purchase_upgrade(p_profile_id uuid, p_upgrade_type text);
DROP TABLE IF EXISTS upgrades;
