# Project memory

## Product intent & audience

- **XEVION NETWORK** (`POWER. MINE. EVOLVE.`) Telegram Mini App — independent futuristic cloud-computing & digital-finance platform (`@XevionNetworkBot` / `@XevionNetwork`).
- Mobile-first + desktop-ready Mini App embedded in Telegram.
- Core navigation screens: Command, Node, Vault, Arena, Network, Convert (plus Deposit, Withdraw, Notifications, Settings, FAQ, Support, Streak Vault, Pulse Wheel, and Admin Console).
- Admin dashboard manages tasks including join-request tasks, deposit verification, withdrawals, notifications, and Pulse Wheel bonus spins.

## Brand personality & voice

- Obsidian Carbon & Graphite surfaces with Volt-Teal controlled accent and Mineral Alabaster text.
- Concise, technical, action-oriented UI copy (buttons like "Open XEVION", "Convert AVX", "Create invite link").

## Visual design & UX direction

- **Theme:** Dark-first Obsidian Carbon (`#06090D`) and Graphite (`#0B1017`) with Volt-Teal (`#19E6D0`) accents and full Light Mode support.
- **Typography:** Bricolage Grotesque (display), Plus Jakarta Sans (body), JetBrains Mono (numeric/hashes).
- **Stack:** Vite + React (TypeScript), Tailwind CSS, Lucide React icons + bespoke SVG telemetry visualizations (`OrbitalComputeCore`, `EvolutionArcGauge`, `VaultAllocationBar`, `SyndicateMeshVisual`).
- **Path alias:** `@/` maps to `src/` — use for all imports.
- Do not install additional UI/icon packages unless explicitly requested.

## Decisions, constraints & rationale

- Vite build does **not** type-check; always run `bun run typecheck`, `bun run lint`, `bun test`, and `bun run build`.
- Wallet connection status provided via shared `useWallet` hook.
- Screens must import all referenced variables/hooks explicitly; no globals.
- **Telegram invite-link generation:** Uses `createChatInviteLink` API with `creates_join_request: true`. Link stored on the task; reused while channel ID unchanged; regenerated when channel ID changes.
- **Bot permissions:** Bot must have "Invite users via link" right in the channel; admin screen surfaces this requirement if missing.
- **Join-request rewards:** Users submit joining requests (no direct join); rewarded immediately after Telegram confirms the join request.
- **No auto-approve/decline:** Bot never automatically approves or declines join requests.
- **Webhook:** `chat_join_request` updates included in webhook update types; message handling uses XEVION welcome and `Open XEVION` Mini App actions.
- **Webhook setup (`drop_pending_updates`):** Set to `false`; Configure Telegram Bot preserves queued updates. Secret-token check and all handlers remain intact.
- Admin Tasks tab has "Create invite link" button for join-request tasks lacking a link.
- User-side Arena screen handles join-request tasks through existing verification path.

## Open questions & assumptions

- Production infrastructure provisioning (dedicated XEVION Supabase project, Cloudflare Pages `xevion-network`, Telegram bot token/webhook, receiving TON wallet, and TonConnect final domain) is tracked for Phase 2.
- Wallet hook API surface assumed stable across screens.
- Live Telegram webhook settings cannot be read from app; admin must run "Configure Telegram bot" after provisioning (safe — pending updates preserved).
- Join requests sent *before* initial webhook subscription are not recoverable; affected users must re-request.