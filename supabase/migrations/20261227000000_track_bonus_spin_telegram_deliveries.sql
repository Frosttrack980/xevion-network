/*
# Track Bonus Spin Telegram Message Deliveries for Timezone Updates

## Summary
Adds `public.bonus_spin_telegram_deliveries` so Bonus Spins Telegram
notifications can be safely updated via Telegram's `editMessageText` API when
a recipient's device timezone changes on Mini App open, without altering
UTC expiry storage (`bonus_spin_grants.claim_deadline`, `expires_at`), claim
logic, expiry logic, or unrelated notifications.

## Security
- RLS enabled with `service_role`-only access (`REVOKE ALL` from `PUBLIC`,
  `anon`, `authenticated`).
- Enforces 1:1 tracking per `grant_id` (`UNIQUE (grant_id)`) and per
  `(telegram_chat_id, telegram_message_id)` to prevent duplicate sends and
  enforce ownership verification before editing.
*/

CREATE TABLE IF NOT EXISTS public.bonus_spin_telegram_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  grant_id uuid NOT NULL REFERENCES public.bonus_spin_grants(id) ON DELETE CASCADE,
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  tg_id bigint NOT NULL,
  telegram_chat_id bigint NOT NULL,
  telegram_message_id bigint NOT NULL,
  rendered_timezone text NOT NULL,
  claim_deadline timestamptz NULL,
  reply_markup jsonb NULL,
  edit_disabled boolean NOT NULL DEFAULT false,
  last_edit_error text NULL,
  last_edited_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT bonus_spin_telegram_deliveries_grant_unique UNIQUE (grant_id),
  CONSTRAINT bonus_spin_telegram_deliveries_chat_msg_unique UNIQUE (telegram_chat_id, telegram_message_id)
);

CREATE INDEX IF NOT EXISTS idx_bonus_spin_tg_deliveries_profile_active
  ON public.bonus_spin_telegram_deliveries (profile_id, claim_deadline)
  WHERE claim_deadline IS NOT NULL AND edit_disabled = false;

ALTER TABLE public.bonus_spin_telegram_deliveries ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE public.bonus_spin_telegram_deliveries FROM PUBLIC, anon, authenticated;
GRANT ALL PRIVILEGES ON TABLE public.bonus_spin_telegram_deliveries TO service_role;
