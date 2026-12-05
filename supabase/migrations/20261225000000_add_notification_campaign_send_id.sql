/*
# Add idempotent send tracking for batched notification campaigns

1. Modified Tables
- `public.notification_campaigns`
  - Add `send_id` (nullable text) to uniquely identify a client-initiated broadcast send across retries.
  - Add partial unique index `idx_notification_campaigns_send_id` so retrying batch 1 never creates duplicate campaign rows.

2. Important Notes
- Purely additive and idempotent. Existing campaigns remain unchanged (`send_id` is NULL).
- Per-recipient deduplication uses `public.notifications.event_key` (`idx_notifications_event_key`) with deterministic `campaign:<campaign_id>:<profile_id>` keys.
*/

ALTER TABLE public.notification_campaigns
  ADD COLUMN IF NOT EXISTS send_id text;

CREATE UNIQUE INDEX IF NOT EXISTS idx_notification_campaigns_send_id
  ON public.notification_campaigns (send_id)
  WHERE send_id IS NOT NULL;
