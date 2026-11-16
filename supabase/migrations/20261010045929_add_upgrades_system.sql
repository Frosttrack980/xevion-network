/*
# Add mining upgrades system

Adds upgrade tracking and purchase function.
Upgrades increase mining power, max energy, and energy regen rate.
*/

CREATE TABLE IF NOT EXISTS upgrades (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  upgrade_type text NOT NULL CHECK (upgrade_type IN ('mining_power', 'max_energy', 'energy_regen')),
  level int NOT NULL DEFAULT 0,
  UNIQUE(profile_id, upgrade_type)
);

ALTER TABLE upgrades ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon_select_upgrades" ON upgrades;
CREATE POLICY "anon_select_upgrades" ON upgrades FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_upgrades" ON upgrades;
CREATE POLICY "anon_insert_upgrades" ON upgrades FOR INSERT
  TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "anon_update_upgrades" ON upgrades;
CREATE POLICY "anon_update_upgrades" ON upgrades FOR UPDATE
  TO anon, authenticated USING (true) WITH CHECK (true);

-- Purchase an upgrade: validates balance, deducts, applies effect.
-- Costs scale with current level: base_cost * (level + 1) * 1.5
CREATE OR REPLACE FUNCTION purchase_upgrade(
  p_profile_id uuid,
  p_upgrade_type text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_profile RECORD;
  v_upgrade RECORD;
  v_level int;
  v_cost numeric;
  v_base_cost numeric := 5.0;
BEGIN
  SELECT * INTO v_profile FROM profiles WHERE id = p_profile_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  SELECT * INTO v_upgrade FROM upgrades
  WHERE profile_id = p_profile_id AND upgrade_type = p_upgrade_type;

  v_level := COALESCE(v_upgrade.level, 0);
  v_cost := v_base_cost * (v_level + 1) * 1.5;

  IF v_profile.balance < v_cost THEN
    RETURN jsonb_build_object('error', 'Insufficient balance', 'cost', v_cost);
  END IF;

  -- Deduct balance
  UPDATE profiles SET balance = balance - v_cost WHERE id = p_profile_id;

  -- Upsert upgrade level
  INSERT INTO upgrades (profile_id, upgrade_type, level)
  VALUES (p_profile_id, p_upgrade_type, v_level + 1)
  ON CONFLICT (profile_id, upgrade_type)
  DO UPDATE SET level = upgrades.level + 1;

  -- Apply effect to profile
  IF p_upgrade_type = 'mining_power' THEN
    UPDATE profiles SET mining_power = mining_power + 0.01 WHERE id = p_profile_id;
  ELSIF p_upgrade_type = 'max_energy' THEN
    UPDATE profiles SET max_energy = max_energy + 200, energy = energy + 200 WHERE id = p_profile_id;
  ELSIF p_upgrade_type = 'energy_regen' THEN
    -- Energy regen is handled client-side; we just track the level
    NULL;
  END IF;

  INSERT INTO transactions (profile_id, type, amount, status, description)
  VALUES (p_profile_id, 'withdraw', -v_cost, 'completed',
    'Upgrade: ' || p_upgrade_type || ' Lv.' || (v_level + 1));

  RETURN jsonb_build_object('success', true, 'level', v_level + 1, 'cost', v_cost);
END;
$$;
