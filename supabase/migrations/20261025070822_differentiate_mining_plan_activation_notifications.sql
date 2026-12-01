/*
# Mining plan activation in-app notifications

## Summary
- Differentiates the in-app notification wording for the two mining-plan activation paths:
  1. On-chain TON payment verified (`credit_verified_deposit`):
     "Your "{plan_name}" mining plan is active. Your TON payment was verified successfully and mining has started."
  2. Existing TON balance purchase (`purchase_plan`):
     "Your "{plan_name}" mining plan is active and mining has started."
- Adds a new idempotent in-app notification to `purchase_plan` (previously sent no
  notification). The notification is inserted AFTER the profile balance update,
  user_plans row insert, and transaction record, so it only fires once the plan is
  successfully activated in the same transaction.
- Title remains "Mining Plan Activated" for both paths.

## Modified Functions
- `public.credit_verified_deposit` — updates only the plan-activation in-app
  message string. Telegram wording, transaction ordering, idempotency, and the
  custom-deposit path are unchanged.
- `public.purchase_plan` — appends an idempotent `INSERT INTO public.notifications`
  after the existing transaction record insert, so it only fires after the plan is
  successfully activated. No existing balance, plan, or transaction logic is changed.

## Security
- No tables, columns, RLS policies, or grants are changed.
- Both functions remain SECURITY DEFINER with `search_path=public`.

## Important Notes
1. Telegram notifications are NOT changed.
2. Custom TON deposit notifications are NOT changed.
3. Existing notification rows are preserved; new wording applies to future activations.
4. Both notification inserts are idempotent via `event_key` ON CONFLICT DO NOTHING.
5. The `purchase_plan` notification uses `delivery_channel = 'in_app'` so no
   Telegram message is sent for balance purchases (Telegram handling is untouched).
*/

-- 1) On-chain path: update the activation message to mention verified TON payment.
DO $$
DECLARE
  function_definition text;
  updated_definition text;
BEGIN
  SELECT pg_get_functiondef(p.oid)
  INTO function_definition
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.proname = 'credit_verified_deposit';

  IF function_definition IS NULL THEN
    RAISE EXCEPTION 'credit_verified_deposit function not found';
  END IF;

  updated_definition := replace(
    function_definition,
    '" mining plan is active and mining has started.'';',
    '" mining plan is active. Your TON payment was verified successfully and mining has started.'';'
  );

  IF updated_definition = function_definition THEN
    RAISE EXCEPTION 'Expected credit_verified_deposit mining plan text was not found';
  END IF;

  EXECUTE updated_definition;
END $$;

-- 2) Existing-balance path: add idempotent in-app notification after activation.
DO $$
DECLARE
  function_definition text;
  updated_definition text;
  old_clause text;
  old_clause_indented text;
  new_clause text;
  new_clause_indented text;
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

  old_clause := 'INSERT INTO public.transactions (profile_id, type, amount, status, description)
VALUES (p_profile_id, ''plan'', -v_price, ''completed'', ''Plan purchase: '' || v_plan.name);

RETURN jsonb_build_object(''success'', true, ''plan'', v_plan.name);';

  old_clause_indented := '  INSERT INTO public.transactions (profile_id, type, amount, status, description)
  VALUES (p_profile_id, ''plan'', -v_price, ''completed'', ''Plan purchase: '' || v_plan.name);

  RETURN jsonb_build_object(''success'', true, ''plan'', v_plan.name);';

  new_clause := 'INSERT INTO public.transactions (profile_id, type, amount, status, description)
VALUES (p_profile_id, ''plan'', -v_price, ''completed'', ''Plan purchase: '' || v_plan.name);

INSERT INTO public.notifications (profile_id, title, message, type, delivery_channel, event_key)
VALUES (
  p_profile_id,
  ''Mining Plan Activated'',
  ''Your "'' || v_plan.name || ''" mining plan is active and mining has started.'',
  ''success'',
  ''in_app'',
  ''plan_purchase:'' || p_profile_id::text || '':'' || p_plan_id::text || '':'' || extract(epoch from now())::bigint::text
)
ON CONFLICT (event_key) WHERE event_key IS NOT NULL DO NOTHING;

RETURN jsonb_build_object(''success'', true, ''plan'', v_plan.name);';

  new_clause_indented := '  INSERT INTO public.transactions (profile_id, type, amount, status, description)
  VALUES (p_profile_id, ''plan'', -v_price, ''completed'', ''Plan purchase: '' || v_plan.name);

  INSERT INTO public.notifications (profile_id, title, message, type, delivery_channel, event_key)
  VALUES (
    p_profile_id,
    ''Mining Plan Activated'',
    ''Your "'' || v_plan.name || ''" mining plan is active and mining has started.'',
    ''success'',
    ''in_app'',
    ''plan_purchase:'' || p_profile_id::text || '':'' || p_plan_id::text || '':'' || extract(epoch from now())::bigint::text
  )
  ON CONFLICT (event_key) WHERE event_key IS NOT NULL DO NOTHING;

  RETURN jsonb_build_object(''success'', true, ''plan'', v_plan.name);';

  IF position(old_clause IN function_definition) > 0 THEN
    updated_definition := replace(function_definition, old_clause, new_clause);
  ELSIF position(old_clause_indented IN function_definition) > 0 THEN
    updated_definition := replace(function_definition, old_clause_indented, new_clause_indented);
  ELSE
    RAISE EXCEPTION 'Expected purchase_plan return clause not found';
  END IF;

  EXECUTE updated_definition;
END $$;