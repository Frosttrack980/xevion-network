/*
# AUREVIX Baseline Tasks, Read Permissions, and Admin Catalog Continuity

1. Purpose
- Ensure `public.tasks` always permits read-only `SELECT` from `anon` and `authenticated`
  (preserving write lockdown to `service_role`).
- Idempotently seed AUREVIX's standard non-channel reward tasks (`Complete first deposit`,
  `Complete first withdrawal`, `Complete 5 Swaps`, social links, and qualified referral
  milestones) whenever they are missing, without duplicating rows or overwriting admin edits.
- Ensure an inactive `channel_join` placeholder row (`Join our Official Channel`) exists if
  missing so Admin Settings -> Official Channel can configure the AUREVIX Telegram channel.
- Keep all legacy Mintrix channel handles/IDs scrubbed (`Mintrix` -> `AUREVIX`).
*/

ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS verification_type text DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS verification_channel_id text DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS verification_channel_username text DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS verification_requirement integer DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 100;

CREATE INDEX IF NOT EXISTS idx_tasks_active_sort_order
  ON public.tasks (is_active, sort_order, created_at);

ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon_select_tasks" ON public.tasks;
CREATE POLICY "anon_select_tasks" ON public.tasks
  FOR SELECT TO anon, authenticated USING (true);

REVOKE TRUNCATE, REFERENCES, TRIGGER, INSERT, UPDATE, DELETE ON TABLE public.tasks FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.tasks TO anon, authenticated;
GRANT ALL PRIVILEGES ON TABLE public.tasks TO service_role;

UPDATE public.tasks
SET title = replace(title, 'Mintrix', 'AUREVIX'),
    description = replace(description, 'Mintrix', 'AUREVIX')
WHERE title ILIKE '%Mintrix%'
   OR description ILIKE '%Mintrix%';

-- Ensure an editable Official Channel task exists (inactive until configured with AUREVIX channel ID/handle)
INSERT INTO public.tasks (
  title, description, reward, action_url, icon, is_active,
  verification_type, verification_channel_id, verification_channel_username, sort_order
)
SELECT
  'Join our Official Channel',
  'Join our official AUREVIX channel to stay updated',
  0.5000,
  NULL,
  'send',
  false,
  'channel_join',
  NULL,
  NULL,
  10
WHERE NOT EXISTS (
  SELECT 1 FROM public.tasks WHERE verification_type = 'channel_join'
);

-- Seed baseline AUREVIX tasks if missing (without altering existing admin-managed rows)
INSERT INTO public.tasks (
  title, description, reward, action_url, icon, is_active,
  verification_type, verification_requirement, sort_order
)
SELECT
  v.title,
  v.description,
  v.reward,
  v.action_url,
  v.icon,
  true,
  v.verification_type,
  v.verification_requirement,
  v.sort_order
FROM (
  VALUES
    ('Complete first deposit', 'Complete and verify your first deposit', 0.5000::numeric, '', 'wallet', 'first_deposit', 1, 20),
    ('Complete first withdrawal', 'Make your first successful withdrawal', 0.2000::numeric, '', 'wallet', 'first_withdrawal', 1, 21),
    ('Complete 5 Swaps', 'Complete 5 swaps to earn a one-time reward', 0.5000::numeric, '', 'repeat-2', 'swap_count', 5, 25),
    ('Follow us on X (Twitter)', 'Follow our official X account', 0.3000::numeric, 'https://x.com', 'twitter', NULL, NULL::integer, 30),
    ('Subscribe to YouTube', 'Watch our latest video', 0.4000::numeric, 'https://youtube.com', 'youtube', NULL, NULL::integer, 40),
    ('Invite 3 friends', 'Refer 3 friends who complete a confirmed deposit', 1.0000::numeric, '', 'users', 'referral_deposit_count', 3, 50),
    ('Invite 10 friends', 'Refer 10 friends who complete a confirmed deposit', 3.0000::numeric, '', 'users', 'referral_deposit_count', 10, 60),
    ('Invite 25 Friends', 'Refer 25 friends who complete a confirmed deposit', 7.5000::numeric, '', 'users', 'referral_deposit_count', 25, 70),
    ('Invite 50 friends', 'Refer 50 friends who complete a confirmed deposit', 15.0000::numeric, '', 'users', 'referral_deposit_count', 50, 80),
    ('Invite 100 Friends', 'Refer 100 friends who complete a confirmed deposit', 30.0000::numeric, '', 'users', 'referral_deposit_count', 100, 90)
) AS v(title, description, reward, action_url, icon, verification_type, verification_requirement, sort_order)
WHERE NOT EXISTS (
  SELECT 1
  FROM public.tasks t
  WHERE lower(t.title) = lower(v.title)
);
