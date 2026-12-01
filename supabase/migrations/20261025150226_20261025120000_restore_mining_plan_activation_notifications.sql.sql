/*
# Mining plan activation in-app notifications

## Summary
Restores and corrects the in-app "Mining Plan Activated" notifications that fire
after a mining plan is successfully activated. Two distinct activation paths each
get their own message:

1. On-chain TON payment verified (credit_verified_deposit):
   Title: Mining Plan Activated
   Message: Your "{plan_name}" mining plan is active. Your TON payment was
   verified successfully and mining has started.

2. Existing TON balance purchase (purchase_plan):
   Title: Mining Plan Activated
   Message: Your "{plan_name}" mining plan is active and mining has started.

## Modified Functions
- public.credit_verified_deposit
  - Replaces only the plan-activation in-app notification message string. The
    title stays "Mining Plan Activated". The notification is still inserted
    after blockchain verification, profile/plan updates, and the transaction
    record, in the same database transaction. Telegram wording, transaction
    ordering, idempotency, and the custom-deposit path are unchanged.

- public.purchase_plan
  - Re-adds the idempotent in-app notification insert AFTER the plan-activation
    transaction record, so it only fires once the plan is successfully activated
    within the same transaction. Uses delivery_channel = 'bot' (the supported
    in-app channel). No balance, plan, or transaction logic is changed.

## Security
- No tables, columns, RLS policies, grants, or function permissions are changed.
- Both functions remain SECURITY DEFINER with search_path = 'public'.

## Important Notes
1. Telegram notifications are NOT changed.
2. Custom TON deposit notifications are NOT changed.
3. Existing notification rows are preserved; new wording applies to future activations.
4. Both notification inserts are idempotent via event_key ON CONFLICT DO NOTHING.
5. The purchase_plan notification uses delivery_channel = 'bot' so no Telegram
   message is sent for balance-based upgrades (Telegram handling is untouched).
*/

-- 1) On-chain verified path: correct the activation message wording.
DO $$
DECLARE
  function_definition text;
  updated_definition text;
  old_text text;
  new_text text;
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

  old_text := 'Your payment has been verified on the TON blockchain and the "'' || v_plan_name || ''" mining plan is now active. Happy mining!';
  new_text := 'Your "'' || v_plan_name || ''" mining plan is active. Your TON payment was verified successfully and mining has started.';

  IF position(old_text IN function_definition) = 0 THEN
    RAISE EXCEPTION 'Expected credit_verified_deposit plan activation text was not found';
  END IF;

  updated_definition := replace(function_definition, old_text, new_text);
  EXECUTE updated_definition;
END $$;

-- 2) Existing-balance path: re-add the idempotent in-app notification after activation.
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
  ''bot'',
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
    ''bot'',
    ''plan_purchase:'' || p_profile_id::text || '':'' || p_plan_id::text || '':'' || extract(epoch from now())::bigint::text
  )
  ON CONFLICT (event_key) WHERE event_key IS NOT NULL DO NOTHING;

  RETURN jsonb_build_object(''success'', true, ''plan'', v_plan.name);';

  IF position(old_clause IN function_definition) > 0 THEN
    updated_definition := replace(function_definition, old_clause, new_clause);
  ELSIF position(old_clause_indented IN function_definition) > 0 THEN
    updated_definition := replace(function_definition, old_clause_indented, new_clause_indented);
  ELSE
    RAISE EXCEPTION 'Expected purchase_plan transaction/return clause not found';
  END IF;

  EXECUTE updated_definition;
END $$;
