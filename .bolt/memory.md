# Project memory

## Product intent & audience

- Telegram Mini App clone for **MintrixEarnBot**, built from reference screenshots.
- Mobile-first crypto/mining reward app embedded in Telegram.
- Core features: Dashboard, Mining, Referrals, Rewards, Swap MNX.
- Admin dashboard manages tasks including "Promotor Channel" join-request tasks.

## Brand personality & voice

- Crypto-native, energetic, neon-on-dark aesthetic.
- Concise, action-oriented UI copy (buttons like "Swap MNX", "Create invite link").

## Visual design & UX direction

- **Theme:** Dark navy background with neon accent colors (likely cyan/green).
- **Layout:** Mobile screen pattern; bottom navigation; card-based sections.
- **Stack:** Vite + React (JSX), Tailwind CSS, Lucide React icons.
- **Path alias:** `@/` maps to `src/` — use for all imports.
- **Icons:** Lucide React only for logos and UI icons.
- Do not install additional UI/icon packages unless explicitly requested.

## Decisions, constraints & rationale

- Vite build does **not** type-check; errors can pass build but crash at runtime.
- Wallet connection status provided via shared hook (same pattern across screens).
- Screens must import all referenced variables/hooks explicitly; no globals.
- Reference screenshots drive UI structure and visual fidelity.
- **Telegram invite-link generation:** Uses `createChatInviteLink` API with `creates_join_request: true`. Link stored on the task; reused while channel ID unchanged; regenerated when channel ID changes.
- **Bot permissions:** Bot must have "Invite users via link" right in the channel; admin screen surfaces this requirement if missing.
- **Join-request rewards:** Users submit joining requests (no direct join); rewarded immediately after Telegram confirms the join request.
- **No auto-approve/decline:** Bot never automatically approves or declines join requests.
- **Webhook:** `chat_join_request` updates included in webhook update types; message handling unchanged.
- **Webhook setup (`drop_pending_updates`):** Changed from `true` to `false`; Configure Telegram Bot no longer discards queued updates. Only that flag changed; secret-token check and all handlers (message commands, join-request reward path) remain intact.
- Admin Tasks tab has "Create invite link" button for join-request tasks lacking a link.
- User-side Tasks screen handles join-request tasks through existing verification path — no changes needed.

## Open questions & assumptions

- Exact color palette and typography scale not yet confirmed; inferred as neon-on-navy.
- Wallet hook API surface assumed stable across screens.
- Backend/API integration scope and endpoints not fully defined beyond task/invite-link functions.
- Live Telegram webhook settings cannot be read from app; admin must run "Configure Telegram bot" to confirm (now safe — pending updates preserved).
- Bot admin status on channel `-1004404231326` confirmed; "Invite users via link" permission unverified.
- Join requests sent *before* initial webhook subscription are not recoverable; affected users must re-request.