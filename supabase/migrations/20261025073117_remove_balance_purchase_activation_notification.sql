/*
# Remove balance-purchase mining activation notification

1. Purpose
- Stops the in-app “Mining Plan Activated” notification from being created when
  a user upgrades using their existing TON balance.

2. Modified Function
- `public.purchase_plan`
- Removes only the notification insert that was added for existing-balance plan
  purchases.
- Keeps plan validation, balance deduction, plan activation, user plan history,
  and transaction history unchanged.

3. Unchanged Behavior
- On-chain TON payment verification continues to create its requested
  “Mining Plan Activated” in-app notification.
- Telegram notifications are unchanged.
- Existing notification rows are preserved; this change affects future
  existing-balance purchases only.

4. Security
- No tables, columns, RLS policies, grants, function permissions, or
  authentication behavior are changed.
- The existing SECURITY DEFINER and `search_path=public` settings remain intact.

5. Important Notes
1. A balance-based upgrade still completes normally and starts mining.
2. It will no longer create the notification titled “Mining Plan Activated”.
3. No user data is deleted by this migration.
*/

DO $$
DECLARE
  function_definition text;
  updated_definition text;
  notification_block text;
BEGIN
  SELECT pg_get_functiondef(p.oid)
  INTO function_definition
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.proname = 'purchase_plan';

  IF function_definition IS NULL THEN
    RAISE EXCEPTION 'purchase_plan function not found';
  END IF;

  notification_block := 'INSERT INTO public\.notifications \(profile_id, title, message, type, delivery_channel, event_key\)\s*VALUES \(\s*p_profile_id,\s*''Mining Plan Activated'',\s*''Your "'' \|\| v_plan\.name \|\| ''" mining plan is active and mining has started\.'',\s*''success'',\s*''bot'',\s*''plan_purchase:'' \|\| p_profile_id::text \|\| '':'' \|\| p_plan_id::text \|\| '':'' \|\| extract\(epoch from now\(\)\)::bigint::text\s*\)\s*ON CONFLICT \(event_key\) WHERE event_key IS NOT NULL DO NOTHING;\s*';

  updated_definition := regexp_replace(function_definition, notification_block, '');

  IF updated_definition = function_definition THEN
    RAISE EXCEPTION 'Expected balance-purchase notification block was not found';
  END IF;

  EXECUTE updated_definition;
END $$;