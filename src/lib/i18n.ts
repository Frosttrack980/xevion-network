import { getOfficialChannelHandle } from './config';
import { hi, faqsHi } from './locales/hi';
import { id, faqsId } from './locales/id';
import { ptBR, faqsPtBR } from './locales/ptBR';
import { fr, faqsFr } from './locales/fr';
import { vi, faqsVi } from './locales/vi';
import { de, faqsDe } from './locales/de';
import { uk, faqsUk } from './locales/uk';
import { tr, faqsTr } from './locales/tr';
import { bn, faqsBn } from './locales/bn';

export type LangCode =
  | 'en'
  | 'ru'
  | 'es'
  | 'hi'
  | 'id'
  | 'pt-BR'
  | 'fr'
  | 'vi'
  | 'de'
  | 'uk'
  | 'tr'
  | 'bn';

const OFFICIAL_CHANNEL = getOfficialChannelHandle();

export type Translations = {
  // General
  loading: string;
  back: string;
  done: string;
  cancel: string;
  close: string;
  yes: string;
  no: string;
  on: string;
  off: string;
  loading_dots: string;
  confirm: string;
  // Bottom Nav
  nav_home: string;
  nav_mine: string;
  nav_earn: string;
  nav_tasks: string;
  nav_friends: string;
  // Dashboard
  total_balance: string;
  auto_mining_at: string;
  deposit: string;
  withdraw: string;
  mined: string;
  streak: string;
  status_paid: string;
  status_free: string;
  paid_member: string;
  free_member: string;
  membership: string;
  membership_status: string;
  quick_actions: string;
  recent_activity: string;
  view_all: string;
  no_transactions: string;
  start_mining: string;
  faq: string;
  support: string;
  // Mining
  auto_mining: string;
  mining_runs_247: string;
  total_mined: string;
  mnx_per_hour: string;
  plan: string;
  mining_plans: string;
  upgrade_faster: string;
  active: string;
  locked: string;
  free: string;
  mining_desc: string;
  connect_wallet: string;
  connect_wallet_desc: string;
  connect_ton_wallet: string;
  activated_plan: string;
  failed_activate: string;
  loading_plans: string;
  plans_load_error: string;
  no_plans_title: string;
  no_plans_desc: string;
  // Settings
  settings: string;
  account: string;
  username: string;
  balance: string;
  referral_code: string;
  preferences: string;
  notifications: string;
  notifications_desc: string;
  mark_all_read: string;
  no_notifications: string;
  notifications_load_error: string;
  try_again: string;
  sound_effects: string;
  dark_mode: string;
  language: string;
  contact_support: string;
  wallet_connected: string;
  disconnect_wallet: string;
  member_since: string;
  version: string;
  appearance: string;
  light_mode: string;
  system_default: string;
  join_channel: string;
  not_set: string;
  // Deposit
  deposit_title: string;
  current_balance: string;
  mining_at: string;
  wallet_connected_label: string;
  disconnect: string;
  mining_plans_tab: string;
  custom_amount_tab: string;
  daily_roi: string;
  status: string;
  connect_wallet_deposit: string;
  deposit_confirmed: string;
  deposit_confirmed_desc: string;
  plan_now_active: string;
  deposit_pending: string;
  deposit_pending_desc: string;
  ok_wait: string;
  amount: string;
  network: string;
  ton_blockchain: string;
  verification: string;
  on_chain_auto: string;
  sending_transaction: string;
  connect_wallet_first: string;
  select_amount: string;
  deposits_verified_auto: string;
  deposit_history: string;
  minimum_deposit: string;
  confirmed: string;
  failed: string;
  pending: string;
  status_review: string;
  tx_already_submitted: string;
  tx_cancelled: string;
  tx_failed: string;
  enter_amount: string;
  min_custom_deposit: string;
  deposit_history_load_error: string;
  deposit_settings_unavailable: string;
  // Withdraw
  withdraw_title: string;
  withdrawable_balance: string;
  withdrawable_earnings: string;
  your_wallet: string;
  request_withdrawal: string;
  withdrawal_history: string;
  withdrawal_no_history: string;
  enter_ton_address: string;
  invalid_ton_address: string;
  min_withdrawal: string;
  min_withdrawal_unavailable: string;
  deposit_required_withdraw: string;
  exceeds_withdrawable: string;
  wd_err_amount_invalid: string;
  wd_err_wallet_mismatch: string;
  wd_err_daily_limit: string;
  wd_err_telegram: string;
  wd_err_identity: string;
  wd_err_unavailable: string;
  wd_err_failed: string;
  wd_err_unconfirmed: string;
  wd_err_history: string;
  withdrawal_requested: string;
  withdrawal_requested_desc: string;
  withdrawal_requested_desc_timing: string;
  confirm_withdrawal: string;
  address: string;
  processing: string;
  manual_24h: string;
  withdraw_max: string;
  withdraw_max_ton: string;
  ton_wallet_address: string;
  processing_dots: string;
  withdrawals_manual_note: string;
  withdrawal_timing_note: string;
  next_plan_upgrade_title: string;
  next_plan_upgrade_desc: string;
  next_plan_upgrade_desc_no_current: string;
  task_completion_required_title: string;
  task_completion_required_desc_one: string;
  task_completion_required_desc: string;
  task_upgrade_required_title: string;
  task_upgrade_required_desc_one: string;
  task_upgrade_required_desc: string;
  approved: string;
  paid: string;
  rejected: string;
  // Earnings
  earnings_title: string;
  total_mined_label: string;
  total_deposited: string;
  total_withdrawn: string;
  all_transactions: string;
  total_earned: string;
  withdrawn: string;
  loading_transactions: string;
  failed_load: string;
  no_transactions_found: string;
  // Referrals
  referrals_title: string;
  your_referral_link: string;
  copy_link: string;
  active_referrals: string;
  total_referrals: string;
  referral_earnings: string;
  invite_friend: string;
  invite_friends_desc: string;
  deposit_bonus: string;
  bonus_desc: string;
  copied: string;
  copy: string;
  share: string;
  your_code: string;
  invited_friends: string;
  no_referrals: string;
  share_to_earn: string;
  anonymous: string;
  inactive: string;
  bonus: string;
  share_text: string;
  referral_wallet_requirement_title: string;
  referral_wallet_requirement_notice: string;
  // Tasks
  tasks_title: string;
  completed: string;
  claim: string;
  tasks_completed: string;
  available: string;
  tasks_desc: string;
  loading_tasks: string;
  requires_deposit: string;
  requires_withdrawal: string;
  requires_swaps: string;
  requires_normal_referrals: string;
  requires_referrals: string;
  referral_wallet_required_task_hint: string;
  task_progress: string;
  task_ready_to_claim: string;
  task_visit_to_unlock: string;
  verifying: string;
  join_verify: string;
  verify: string;
  return_to_app_verify: string;
  go: string;
  not_joined: string;
  verification_failed: string;
  telegram_required: string;
  failed_complete: string;
  earned_mnx: string;
  task_earned: string;
  no_tasks_title: string;
  no_tasks_desc: string;
  tasks_load_error: string;
  retry: string;
  // Spin
  spin_title: string;
  spins_remaining: string;
  spin_now: string;
  spin_history: string;
  one_free_spin: string;
  total_spins: string;
  bonus_spins: string;
  bonus_spin: string;
  spin_label: string;
  congratulations: string;
  won_mnx: string;
  spinning: string;
  come_back_tomorrow: string;
  spin_now_bonus: string;
  claim_bonus: string;
  claim_deadline_remaining: string;
  bonus_claimed_success: string;
  bonus_expired: string;
  bonus_expires_in: string;
  bonus_no_claims_available: string;
  claiming_bonus: string;
  possible_prizes: string;
  latest_spins: string;
  loading_history: string;
  no_spin_history: string;
  credited: string;
  load_more: string;
  failed_spin: string;
  // Rewards
  daily_reward: string;
  claim_daily: string;
  streak_bonus: string;
  daily_rewards: string;
  login_every_day: string;
  day_streak: string;
  claimed_today: string;
  claiming: string;
  reward_claimed: string;
  how_it_works: string;
  claim_build_streak: string;
  rewards_increase: string;
  miss_day_reset: string;
  cycle_repeats: string;
  failed_claim: string;
  // FAQ / Support
  faq_title: string;
  support_title: string;
  send_message: string;
  official_channel: string;
  support_team: string;
  email_support: string;
  send_a_message: string;
  subject_optional: string;
  describe_issue: string;
  message_sent: string;
  sending: string;
  support_response_time: string;
  your_messages: string;
  support_reply: string;
  status_waiting: string;
  status_answered: string;
  status_closed: string;
  confirm_send: string;
  confirm_send_desc: string;
  // Language picker
  select_language: string;
  // Theme picker
  select_theme: string;
  wallet_in_use: string;
  connect_wallet_to_mine: string;
  reconnect_wallet: string;
  reconnect_wallet_desc: string;
  // Swap
  swap_title: string;
  swap_mnx_ton: string;
  swap_direction: string;
  swap_from: string;
  swap_to: string;
  swap_rate: string;
  swap_fee: string;
  swap_receive: string;
  swap_execute: string;
  swap_insufficient: string;
  swap_insufficient_ton: string;
  swap_success: string;
  swap_failed: string;
  swap_history: string;
  swap_no_history: string;
  swap_mnx_to_ton: string;
  swap_ton_to_mnx: string;
  swap_confirm: string;
  swap_confirm_desc: string;
  swap_switch: string;
  swap_amount: string;
  swap_estimated: string;
  swap_you_receive: string;
  ton_market_price: string;
  mnx_exchange_rate: string;
  ton_balance: string;
  swap_max: string;
  swap_header_title: string;
  swap_header_subtitle: string;
  swap_ton_balance: string;
  swap_mnx_balance: string;
  swap_you_pay: string;
  swap_available: string;
  swap_max_btn: string;
  swap_exchange_rate: string;
  swap_swap_fee: string;
  swap_you_will_receive: string;
  swap_you_will_pay: string;
  swap_total_debited: string;
  swap_review: string;
  swap_status_completed: string;
  swap_status_failed: string;
  swap_loading_rate: string;
  swap_loading: string;
  swap_min_error: string;
  swap_max_error: string;
  swap_disabled_title: string;
  swap_disabled_notice: string;
  swap_price_error: string;
  swap_history_refresh: string;
  swap_history_error: string;
  swap_history_paid: string;
  swap_history_received: string;
  swap_history_rate: string;
  swap_history_fee: string;
  swap_history_ref: string;
  swap_history_copied: string;
  swap_history_showing: string;
  swap_history_prev: string;
  swap_history_next: string;
  free_user_withdraw_blocked: string;
  rewards_history: string;
  rewards_latest_claims: string;
  rewards_no_history: string;
  rewards_daily_reward: string;
  rewards_loading: string;
  rewards_load_more: string;
  // Shell, Units & App-wide Helpers
  brand_tagline: string;
  open_in_telegram: string;
  open_bot: string;
  demo_mode_banner: string;
  avx_per_hr: string;
  avx_per_daily: string;
  day_short: string;
  bonus_spins_unit: string;
  spin_wheel_aria: string;
  only_ton_withdrawable: string;
  deposit_address_unconfigured: string;
  referral_link_unavailable: string;
  support_request_default: string;
  // Notifications & Withdrawal Chat
  view_more: string;
  bonus_spins_available_title: string;
  new_support_reply_title: string;
  already_claimed_bonus: string;
  bonus_period_expired: string;
  open_conversation: string;
  claim_bonus_spins: string;
  view_withdrawal_details: string;
  wd_status_pending: string;
  wd_status_approved: string;
  wd_status_paid: string;
  wd_status_declined: string;
  wd_notif_pending: string;
  wd_notif_approved: string;
  wd_notif_paid: string;
  wd_notif_declined: string;
  wd_chat_title_pending: string;
  wd_chat_title_approved: string;
  wd_chat_title_paid: string;
  wd_chat_title_declined: string;
  wd_chat_title_default: string;
  wd_chat_pending_1: string;
  wd_chat_pending_2: string;
  wd_chat_pending_3: string;
  wd_chat_approved_1: string;
  wd_chat_approved_2: string;
  wd_chat_approved_3: string;
  wd_chat_declined_1: string;
  wd_chat_declined_2: string;
  wd_chat_paid_1: string;
  wd_chat_paid_2: string;
  wd_chat_paid_3: string;
  wd_chat_paid_4: string;
  wd_chat_default_1: string;
  wd_chat_default_2: string;
  support_chat_1: string;
  support_chat_2: string;
  support_chat_3: string;
  // Transaction Types, Statuses & Descriptions
  tx_type_all: string;
  tx_type_mining: string;
  tx_type_deposit: string;
  tx_type_plan: string;
  tx_type_swap: string;
  tx_type_withdraw: string;
  tx_type_referral: string;
  tx_type_daily: string;
  tx_type_spin: string;
  tx_type_task: string;
  tx_status_completed: string;
  tx_status_pending: string;
  tx_status_approved: string;
  tx_status_paid: string;
  tx_status_rejected: string;
  tx_status_failed: string;
  tx_desc_daily_login: string;
  tx_desc_daily_day: string;
  tx_desc_mining: string;
  tx_desc_lucky_spin: string;
  tx_desc_bonus_spin: string;
  tx_desc_plan_purchase: string;
  tx_desc_withdrawal_request: string;
  tx_desc_deposit_confirmed: string;
  tx_desc_referral_bonus: string;
  tx_desc_task_completed: string;
  tx_desc_verification: string;
  // Common Dynamic Notifications & Default Tasks
  notif_welcome_title: string;
  notif_welcome_body: string;
  notif_plan_activated_title: string;
  notif_plan_activated_body: string;
  notif_deposit_confirmed_title: string;
  notif_deposit_confirmed_body: string;
  notif_referral_reward_title: string;
  notif_referral_reward_body: string;
  notif_bonus_spins_title: string;
  notif_bonus_spins_body: string;
  notif_bonus_spins_deadline_body: string;
  notif_bonus_spins_anytime_body: string;
  notif_support_reply_title: string;
  task_join_announcements_title: string;
  task_join_announcements_desc: string;
  task_follow_x_title: string;
  task_follow_x_desc: string;
  // Error & Countdown Helpers
  err_telegram_feature: string;
  err_unknown: string;
  err_insufficient_balance: string;
  err_insufficient_demo: string;
  err_already_claimed_today: string;
  err_wallet_connect: string;
  err_wallet_disconnect: string;
  err_wallet_reconnect: string;
  err_verification_unavailable: string;
  err_verification_timeout: string;
  err_account_banned: string;
  err_load_failed: string;
  err_request_timeout: string;
  err_send_message: string;
  countdown_d_h: string;
  countdown_h_m: string;
  countdown_m: string;
};

export const languages: { code: LangCode; label: string; nativeLabel: string; flag: string; rtl: boolean }[] = [
  { code: 'en', label: 'English', nativeLabel: 'English', flag: '🇬🇧', rtl: false },
  { code: 'ru', label: 'Russian', nativeLabel: 'Русский', flag: '🇷🇺', rtl: false },
  { code: 'es', label: 'Spanish', nativeLabel: 'Español', flag: '🇪🇸', rtl: false },
  { code: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी', flag: '🇮🇳', rtl: false },
  { code: 'id', label: 'Indonesian', nativeLabel: 'Bahasa Indonesia', flag: '🇮🇩', rtl: false },
  { code: 'pt-BR', label: 'Portuguese (Brazil)', nativeLabel: 'Português (Brasil)', flag: '🇧🇷', rtl: false },
  { code: 'fr', label: 'French', nativeLabel: 'Français', flag: '🇫🇷', rtl: false },
  { code: 'vi', label: 'Vietnamese', nativeLabel: 'Tiếng Việt', flag: '🇻🇳', rtl: false },
  { code: 'de', label: 'German', nativeLabel: 'Deutsch', flag: '🇩🇪', rtl: false },
  { code: 'uk', label: 'Ukrainian', nativeLabel: 'Українська', flag: '🇺🇦', rtl: false },
  { code: 'tr', label: 'Turkish', nativeLabel: 'Türkçe', flag: '🇹🇷', rtl: false },
  { code: 'bn', label: 'Bengali', nativeLabel: 'বাংলা', flag: '🇧🇩', rtl: false },
];

const en: Translations = {
  loading: 'Loading AUREVIX...',
  back: 'Back',
  done: 'Done',
  cancel: 'Cancel',
  close: 'Close',
  yes: 'Yes',
  no: 'No',
  on: 'On',
  off: 'Off',
  loading_dots: 'Loading...',
  confirm: 'Confirm',
  nav_home: 'Home',
  nav_mine: 'Mine',
  nav_earn: 'Earn',
  nav_tasks: 'Tasks',
  nav_friends: 'Friends',
  total_balance: 'Total Balance',
  auto_mining_at: 'Auto-mining at',
  deposit: 'Deposit',
  withdraw: 'Withdraw',
  mined: 'Mined',
  streak: 'Streak',
  status_paid: 'Paid',
  status_free: 'Free',
  paid_member: 'Paid Member',
  free_member: 'Free Member',
  membership: 'Membership',
  membership_status: 'Membership Status',
  quick_actions: 'Quick Actions',
  recent_activity: 'Recent Activity',
  view_all: 'View all',
  no_transactions: 'No transactions yet',
  start_mining: 'Start mining to earn rewards!',
  faq: 'FAQ',
  support: 'Support',
  auto_mining: 'Auto Mining',
  mining_runs_247: 'Mining runs automatically 24/7',
  total_mined: 'Total Mined',
  mnx_per_hour: 'AVX/Hour',
  plan: 'Plan',
  mining_plans: 'Mining Plans',
  upgrade_faster: 'Upgrade to mine faster',
  active: 'Active',
  locked: 'Locked',
  free: 'Free',
  mining_desc: 'Mining runs automatically based on your plan\'s rate. Upgrade your plan to increase your mining speed and daily ROI.',
  connect_wallet: 'Connect Your Wallet',
  connect_wallet_desc: 'You need to connect your TON wallet before you can start mining. This links your on-chain identity to your AUREVIX account.',
  connect_ton_wallet: 'Connect TON Wallet',
  activated_plan: 'Activated {plan}!',
  failed_activate: 'Failed to activate plan',
  loading_plans: 'Loading mining plans...',
  plans_load_error: 'Could not load mining plans. Please try again.',
  no_plans_title: 'No mining plans available',
  no_plans_desc: 'Check back soon for updated mining tiers.',
  settings: 'Settings',
  account: 'Account',
  username: 'Username',
  balance: 'Balance',
  referral_code: 'Referral Code',
  preferences: 'Preferences',
  notifications: 'Notifications',
  notifications_desc: 'Stay updated on rewards and account activity',
  mark_all_read: 'Mark all read',
  no_notifications: 'No notifications yet',
  notifications_load_error: 'Could not load notifications.',
  try_again: 'Try again',
  sound_effects: 'Sound Effects',
  dark_mode: 'Dark Mode',
  language: 'Language',
  contact_support: 'Contact Support',
  wallet_connected: 'TON Wallet Connected',
  disconnect_wallet: 'Disconnect Wallet',
  member_since: 'Member since',
  version: 'Version',
  appearance: 'Appearance',
  light_mode: 'Light Mode',
  system_default: 'System Default',
  join_channel: `Join ${OFFICIAL_CHANNEL}`,
  not_set: 'Not set',
  deposit_title: 'Deposit',
  current_balance: 'Current Balance',
  mining_at: 'Mining at',
  wallet_connected_label: 'Wallet Connected',
  disconnect: 'Disconnect Wallet',
  mining_plans_tab: 'Mining Plans',
  custom_amount_tab: 'Custom Amount',
  daily_roi: 'daily',
  status: 'Status',
  connect_wallet_deposit: 'Connect TON Wallet to Deposit',
  deposit_confirmed: 'Deposit Confirmed!',
  deposit_confirmed_desc: 'Your {amount} TON deposit was verified on-chain and credited to your balance.',
  plan_now_active: 'Your {plan} mining plan is now active.',
  deposit_pending: 'Deposit Pending',
  deposit_pending_desc: 'Your transaction was submitted. We\'re verifying it on the blockchain — this usually takes 1–3 minutes...',
  ok_wait: 'OK, I\'ll Wait',
  amount: 'Amount',
  network: 'Network',
  ton_blockchain: 'TON Blockchain',
  verification: 'Verification',
  on_chain_auto: 'On-chain (automatic)',
  sending_transaction: 'Sending Transaction...',
  connect_wallet_first: 'Connect Wallet First',
  select_amount: 'Select Amount',
  deposits_verified_auto: 'Deposits are verified on the TON blockchain automatically.',
  deposit_history: 'Deposit History',
  minimum_deposit: 'Minimum deposit: {amount} TON',
  confirmed: 'Confirmed',
  failed: 'Failed',
  pending: 'Pending',
  status_review: 'Under Review',
  tx_already_submitted: 'This transaction was already submitted.',
  tx_cancelled: 'Transaction cancelled or failed. Please try again.',
  tx_failed: 'Transaction failed. Please try again.',
  enter_amount: 'Enter an amount',
  min_custom_deposit: 'Minimum custom deposit is {amount} TON',
  deposit_history_load_error: 'Could not load deposit history. Please try again.',
  deposit_settings_unavailable: 'Deposit settings are temporarily unavailable. Please try again.',
  withdraw_title: 'Withdraw',
  withdrawable_balance: 'Withdrawable Balance',
  withdrawable_earnings: 'Withdrawable Earnings',
  your_wallet: 'Your wallet address',
  request_withdrawal: 'Request Withdrawal',
  withdrawal_history: 'Withdrawal History',
  withdrawal_no_history: 'No withdrawal requests yet',
  enter_ton_address: 'Enter your TON wallet address',
  invalid_ton_address: 'Invalid TON address. Enter a correct address.',
  min_withdrawal: 'Minimum withdrawal is {amount} TON',
  min_withdrawal_unavailable: 'Minimum withdrawal is temporarily unavailable. Please try again shortly.',
  deposit_required_withdraw: 'Deposit required to unlock withdrawals. Make your first deposit to withdraw TON.',
  exceeds_withdrawable: 'Amount exceeds your TON balance',
  wd_err_amount_invalid: 'Enter an amount greater than zero.',
  wd_err_wallet_mismatch: 'Withdrawal address must match your connected wallet.',
  wd_err_daily_limit: 'You can make one withdrawal request per day. Please try again tomorrow.',
  wd_err_telegram: 'Open AUREVIX in Telegram to request a withdrawal.',
  wd_err_identity: 'We could not verify your Telegram session. Reopen AUREVIX and try again.',
  wd_err_unavailable: 'Withdrawals are temporarily unavailable. Please try again shortly.',
  wd_err_failed: 'Your withdrawal could not be completed. Please try again.',
  wd_err_unconfirmed: 'We could not confirm your request. Check your withdrawal history before trying again.',
  wd_err_history: 'We could not load your withdrawal history. It will retry automatically.',
  withdrawal_requested: 'Withdrawal Requested!',
  withdrawal_requested_desc: 'Your withdrawal of {amount} TON was submitted and is under review.',
  withdrawal_requested_desc_timing: 'Your withdrawal of {amount} TON is under review.',
  confirm_withdrawal: 'Confirm Withdrawal',
  address: 'Address',
  processing: 'Processing',
  manual_24h: 'Under review',
  withdraw_max: 'Withdraw Max ({amount})',
  withdraw_max_ton: 'Withdraw Max ({amount})',
  ton_wallet_address: 'TON Wallet Address',
  processing_dots: 'Processing...',
  withdrawals_manual_note: 'Verify your wallet address carefully.',
  withdrawal_timing_note: 'Your withdrawal is under review.',
  next_plan_upgrade_title: 'Plan Upgrade Required',
  next_plan_upgrade_desc: 'Your current plan is {currentPlan}. Upgrade to {nextPlan} ({price} TON) to unlock withdrawals.',
  next_plan_upgrade_desc_no_current: 'Upgrade to {nextPlan} ({price} TON) to unlock withdrawals.',
  task_completion_required_title: 'Task Completion Required',
  task_completion_required_desc_one: 'Complete at least {required} task to unlock withdrawals ({completed}/{required} completed).',
  task_completion_required_desc: 'Complete at least {required} tasks to unlock withdrawals ({completed}/{required} completed).',
  task_upgrade_required_title: 'Task Completion Required',
  task_upgrade_required_desc_one: 'Complete at least {required} task to unlock withdrawals ({completed}/{required} completed).',
  task_upgrade_required_desc: 'Complete at least {required} tasks to unlock withdrawals ({completed}/{required} completed).',
  approved: 'Approved',
  paid: 'Paid',
  rejected: 'Rejected',
  earnings_title: 'Earnings',
  total_mined_label: 'Total Mined',
  total_deposited: 'Total Deposited',
  total_withdrawn: 'Total Withdrawn',
  all_transactions: 'All Transactions',
  total_earned: 'Total Earned',
  withdrawn: 'Withdrawn',
  loading_transactions: 'Loading transactions...',
  failed_load: 'Failed to load transactions',
  no_transactions_found: 'No transactions found',
  referrals_title: 'Referrals',
  your_referral_link: 'Your Referral Link',
  copy_link: 'Copy Link',
  active_referrals: 'Active',
  total_referrals: 'Total',
  referral_earnings: 'Earnings',
  invite_friend: 'Invite a Friend',
  invite_friends_desc: 'Invite friends and earn 15% of every deposit they make',
  deposit_bonus: '15% Deposit Bonus',
  bonus_desc: 'When your friends deposit, you earn 15% of their deposit amount automatically credited to your balance.',
  copied: 'Copied!',
  copy: 'Copy',
  share: 'Share',
  your_code: 'Your Code',
  invited_friends: 'Invited Friends',
  no_referrals: 'No referrals yet',
  share_to_earn: 'Share your link to start earning!',
  anonymous: 'Anonymous',
  inactive: 'Inactive',
  bonus: '+Bonus',
  share_text: 'Join AUREVIX and start earning AVX! Use my referral link: {link}',
  referral_wallet_requirement_title: 'Referral Wallet Requirement',
  referral_wallet_requirement_notice: 'Only referrals who connect a wallet for the first time will appear in Referral History and count toward referral tasks and rewards.',
  tasks_title: 'Tasks',
  completed: 'Completed',
  claim: 'Claim',
  tasks_completed: 'Tasks Completed',
  available: 'Available',
  tasks_desc: 'Complete tasks to earn AVX rewards',
  loading_tasks: 'Loading tasks...',
  requires_deposit: 'Requires a verified deposit',
  requires_withdrawal: 'Requires a paid withdrawal',
  requires_swaps: 'Requires {count} completed swaps',
  requires_normal_referrals: 'Requires {count} referrals (no deposit needed)',
  requires_referrals: 'Requires {count} referrals with verified deposits',
  referral_wallet_required_task_hint: 'Only referrals who connect a wallet count toward this task.',
  task_progress: '{current}/{target} completed',
  task_ready_to_claim: 'Requirement met — ready to claim',
  task_visit_to_unlock: 'Complete the link step above, then tap Claim.',
  verifying: 'Verifying',
  join_verify: 'Join & Verify',
  verify: 'Verify',
  return_to_app_verify: 'Join the channel, return here, then tap Verify.',
  go: 'Go',
  not_joined: 'You have not joined the channel yet. Please join and try again.',
  verification_failed: 'Verification failed. Please try again.',
  telegram_required: 'Open this app inside Telegram to verify channel membership.',
  failed_complete: 'Failed to complete task',
  earned_mnx: '+{amount} AVX earned!',
  task_earned: '+{amount} {currency} earned!',
  no_tasks_title: 'No tasks available right now',
  no_tasks_desc: 'New AVX reward tasks will appear here soon.',
  tasks_load_error: 'Could not load tasks. Please try again.',
  retry: 'Retry',
  spin_title: 'Lucky Spin',
  spins_remaining: 'Spins remaining',
  spin_now: 'Spin Now',
  spin_history: 'Spin History',
  one_free_spin: 'One free spin every day',
  total_spins: 'Total Spins:',
  bonus_spins: 'Bonus Spins:',
  bonus_spin: 'Bonus',
  spin_label: 'SPIN',
  congratulations: 'Congratulations!',
  won_mnx: 'You have won {amount} AVX!',
  spinning: 'Spinning...',
  come_back_tomorrow: 'Come Back Tomorrow',
  spin_now_bonus: 'SPIN NOW ({count} bonus left)',
  claim_bonus: 'Claim Bonus',
  claim_deadline_remaining: 'Claim within {time}',
  bonus_claimed_success: '{count} bonus spins claimed!',
  bonus_expired: 'This bonus has expired.',
  bonus_expires_in: 'Expires in {time}',
  bonus_no_claims_available: 'No bonus spins to claim right now.',
  claiming_bonus: 'Claiming...',
  possible_prizes: 'Possible Prizes',
  latest_spins: 'Latest spins',
  loading_history: 'Loading history...',
  no_spin_history: 'No spin history yet. Spin the wheel to get started!',
  credited: 'Credited',
  load_more: 'Load More',
  failed_spin: 'Failed to spin',
  daily_reward: 'Daily Reward',
  claim_daily: 'Claim Daily Reward',
  streak_bonus: 'Streak Bonus',
  daily_rewards: 'Daily Rewards',
  login_every_day: 'Log in every day to increase your streak',
  day_streak: 'Day Streak',
  claimed_today: 'Claimed today',
  claiming: 'Claiming...',
  reward_claimed: 'Day {day} reward claimed!',
  how_it_works: 'How it works',
  claim_build_streak: 'Claim every day to build your streak',
  rewards_increase: 'Rewards increase from 0.10 to 1.00 AVX',
  miss_day_reset: 'Miss a day and your streak resets',
  cycle_repeats: 'Cycle repeats every 7 days',
  failed_claim: 'Failed to claim',
  faq_title: 'FAQ',
  support_title: 'Support',
  send_message: 'Send Message',
  official_channel: 'Official Channel',
  support_team: 'Support Team',
  email_support: 'Email Support',
  send_a_message: 'Send a Message',
  subject_optional: 'Subject (optional)',
  describe_issue: 'Describe your issue...',
  message_sent: 'Message sent! Our team will reply directly to your Telegram.',
  sending: 'Sending...',
  support_response_time: 'Our support team typically responds within 24 hours. Replies are sent directly to your Telegram chat.',
  your_messages: 'Your Messages',
  support_reply: 'Support Reply',
  status_waiting: 'Waiting',
  status_answered: 'Answered',
  status_closed: 'Closed',
  confirm_send: 'Confirm Send',
  confirm_send_desc: 'Are you sure you want to send this message to support?',
  select_language: 'Select Language',
  select_theme: 'Select Theme',
  wallet_in_use: 'This wallet is already connected to another account. Try a different wallet.',
  connect_wallet_to_mine: 'Connect your TON wallet to start mining',
  reconnect_wallet: 'Reconnect Wallet',
  reconnect_wallet_desc: 'Your wallet is linked to this account but the TON session was used by another account on this device. Reconnect to send transactions.',
  // Swap
  swap_title: 'Swap AVX \u2194 TON',
  swap_mnx_ton: 'Swap',
  swap_direction: 'Direction',
  swap_from: 'From',
  swap_to: 'To',
  swap_rate: 'Exchange Rate',
  swap_fee: 'Fee',
  swap_receive: 'You Receive',
  swap_execute: 'Swap Now',
  swap_insufficient: 'Insufficient AVX balance',
  swap_insufficient_ton: 'Insufficient TON balance',
  swap_success: 'Swap Completed!',
  swap_failed: 'Swap failed. Please try again.',
  swap_history: 'Swap History',
  swap_no_history: 'No swaps yet',
  swap_mnx_to_ton: 'AVX \u2192 TON',
  swap_ton_to_mnx: 'TON \u2192 AVX',
  swap_confirm: 'Confirm Swap',
  swap_confirm_desc: 'You are swapping {amount} {from_token} for {receive} {to_token}. Fee: {fee} AVX',
  swap_switch: 'Switch Direction',
  swap_amount: 'Amount',
  swap_estimated: 'Estimated',
  swap_you_receive: 'You Receive',
  ton_market_price: 'TON Market Price',
  mnx_exchange_rate: 'AVX Exchange Rate',
  ton_balance: 'TON Balance',
  swap_max: 'Max ({amount})',
  swap_header_title: 'Swap',
  swap_header_subtitle: 'Convert your AVX and TON balances',
  swap_ton_balance: 'TON balance',
  swap_mnx_balance: 'AVX balance',
  swap_you_pay: 'You pay',
  swap_available: 'Available: {amount} {token}',
  swap_max_btn: 'Max',
  swap_exchange_rate: 'Exchange rate',
  swap_swap_fee: 'Swap fee',
  swap_you_will_receive: 'You will receive',
  swap_you_will_pay: 'You will pay (total)',
  swap_total_debited: 'Total debited',
  swap_review: 'Review Swap',
  swap_status_completed: 'Completed',
  swap_status_failed: 'Failed',
  swap_loading_rate: 'Loading live rate…',
  swap_loading: 'Loading…',
  swap_min_error: 'Minimum swap amount is {amount} {token}.',
  swap_max_error: 'Maximum swap amount is {amount} {token}.',
  swap_disabled_title: 'Swap Coming Soon',
  swap_disabled_notice: 'Swaps are temporarily unavailable. Coming soon!',
  swap_price_error: 'Live TON market price is unavailable. Please try again.',
  swap_history_refresh: 'Refresh',
  swap_history_error: 'Could not load swap history. Please try again.',
  swap_history_paid: 'Paid',
  swap_history_received: 'Received',
  swap_history_rate: 'Historical rate',
  swap_history_fee: 'Fee',
  swap_history_ref: 'Ref',
  swap_history_copied: 'Copied',
  swap_history_showing: 'Showing {from}–{to} of {total}',
  swap_history_prev: 'Previous',
  swap_history_next: 'Next',
  free_user_withdraw_blocked: 'Deposit required to unlock withdrawals. Make your first deposit to withdraw TON.',
  rewards_history: 'Rewards History',
  rewards_latest_claims: 'Latest claims',
  rewards_no_history: 'No daily rewards claimed yet.',
  rewards_daily_reward: 'Daily Reward',
  rewards_loading: 'Loading...',
  rewards_load_more: 'Load more',
  brand_tagline: 'Mine. Earn. Ascend.',
  open_in_telegram: 'Please open this app via {bot} in Telegram to start earning.',
  open_bot: 'Open {bot}',
  demo_mode_banner: 'Demo Mode — Open in Telegram for full features',
  avx_per_hr: 'AVX/hr',
  avx_per_daily: 'AVX/daily',
  day_short: 'D',
  bonus_spins_unit: 'bonus spins',
  spin_wheel_aria: 'Spin & Win prize wheel',
  only_ton_withdrawable: 'Only TON is withdrawable to your connected wallet.',
  deposit_address_unconfigured: 'Deposit address is not configured yet. Please try again later.',
  referral_link_unavailable: 'Referral link unavailable until the bot username is configured.',
  support_request_default: 'Support Request',
  view_more: 'View more',
  bonus_spins_available_title: '🎁 Bonus Spins Available',
  new_support_reply_title: '💬 New Support Reply',
  already_claimed_bonus: 'You have already claimed this bonus.',
  bonus_period_expired: 'This bonus claim period has expired.',
  open_conversation: 'Open Conversation',
  claim_bonus_spins: 'Claim Bonus Spins',
  view_withdrawal_details: 'View Withdrawal Details',
  wd_status_pending: 'Pending',
  wd_status_approved: 'Approved',
  wd_status_paid: 'Paid',
  wd_status_declined: 'Declined',
  wd_notif_pending: 'Withdrawal Request Received',
  wd_notif_approved: 'Withdrawal Approved',
  wd_notif_paid: 'Withdrawal Paid',
  wd_notif_declined: 'Withdrawal Request Declined',
  wd_chat_title_pending: '⏳ Withdrawal Pending',
  wd_chat_title_approved: '✅ Withdrawal Approved',
  wd_chat_title_paid: '🎉 Withdrawal Paid',
  wd_chat_title_declined: '❌ Withdrawal Declined',
  wd_chat_title_default: 'Withdrawal Update',
  wd_chat_pending_1: 'Your withdrawal request of {amount} TON has been submitted successfully and is awaiting review.',
  wd_chat_pending_2: '⏳ Your withdrawal is under review.',
  wd_chat_pending_3: '📩 We will notify you once it is sent.',
  wd_chat_approved_1: 'Your withdrawal request of {amount} TON has been approved and is queued for payout.',
  wd_chat_approved_2: '⏳ Your withdrawal payout is pending.',
  wd_chat_approved_3: '📩 We will notify you once it is sent.',
  wd_chat_declined_1: 'Your withdrawal request of {amount} TON was declined after review.',
  wd_chat_declined_2: '💬 If you have questions, please contact AUREVIX support.',
  wd_chat_paid_1: '🎉 Your withdrawal of {amount} TON has been processed successfully.',
  wd_chat_paid_2: '💰 Wallet: {wallet}',
  wd_chat_paid_3: '🔗 Transaction Hash: {txHash}',
  wd_chat_paid_4: '🙏 Thank you for being part of AUREVIX.',
  wd_chat_default_1: 'Your withdrawal request of {amount} TON has been submitted successfully and is awaiting review.',
  wd_chat_default_2: '⏳ Your withdrawal is under review.',
  support_chat_1: '👋 AUREVIX Support has replied to your message.',
  support_chat_2: '📩 Open AUREVIX Support anytime to read the reply and continue the conversation with our team.',
  support_chat_3: '✨ Thank you for being part of AUREVIX!',
  tx_type_all: 'All',
  tx_type_mining: 'Mining',
  tx_type_deposit: 'Deposit',
  tx_type_plan: 'Plan Purchase',
  tx_type_swap: 'Swap',
  tx_type_withdraw: 'Withdraw',
  tx_type_referral: 'Referral',
  tx_type_daily: 'Daily',
  tx_type_spin: 'Spin',
  tx_type_task: 'Task',
  tx_status_completed: 'Completed',
  tx_status_pending: 'Pending',
  tx_status_approved: 'Approved',
  tx_status_paid: 'Paid',
  tx_status_rejected: 'Rejected',
  tx_status_failed: 'Failed',
  tx_desc_daily_login: 'Daily login bonus',
  tx_desc_daily_day: 'Day {day} daily reward',
  tx_desc_mining: 'Mining reward',
  tx_desc_lucky_spin: 'Lucky spin reward',
  tx_desc_bonus_spin: 'Bonus spin reward',
  tx_desc_plan_purchase: 'Plan purchase: {plan}',
  tx_desc_withdrawal_request: 'Withdrawal request',
  tx_desc_deposit_confirmed: 'Deposit confirmed',
  tx_desc_referral_bonus: 'Referral bonus',
  tx_desc_task_completed: 'Task completed: {title}',
  tx_desc_verification: 'Account verification',
  notif_welcome_title: 'Welcome to AUREVIX',
  notif_welcome_body: 'Your account is ready. Connect your TON wallet to start mining AVX automatically.',
  notif_plan_activated_title: 'Mining Plan Activated',
  notif_plan_activated_body: 'Your {plan} mining plan is active and mining has started.',
  notif_deposit_confirmed_title: 'Deposit Confirmed',
  notif_deposit_confirmed_body: 'Your {amount} TON deposit has been verified and credited to your balance.',
  notif_referral_reward_title: 'Referral Reward',
  notif_referral_reward_body: 'You earned a {amount} TON referral bonus from your invited friend\'s deposit.',
  notif_bonus_spins_title: 'Bonus Spins Granted',
  notif_bonus_spins_body: 'You received {amount} bonus spins. Claim them before they expire!',
  notif_bonus_spins_deadline_body: 'You received {amount} bonus spins. Claim them before {deadline}.',
  notif_bonus_spins_anytime_body: 'You received {amount} bonus spins. Claim them anytime from Spin & Win.',
  notif_support_reply_title: 'Support Reply',
  task_join_announcements_title: 'Join AUREVIX Announcements',
  task_join_announcements_desc: 'Stay updated with official AUREVIX news',
  task_follow_x_title: 'Follow AUREVIX on X',
  task_follow_x_desc: 'Follow our official X account',
  err_telegram_feature: 'Open AUREVIX in Telegram to use this feature.',
  err_unknown: 'Something went wrong. Please try again.',
  err_insufficient_balance: 'Insufficient balance.',
  err_insufficient_demo: 'Insufficient demo balance.',
  err_already_claimed_today: 'Daily reward already claimed today.',
  err_wallet_connect: 'Could not connect this wallet. Please try again.',
  err_wallet_disconnect: 'Could not disconnect your wallet right now.',
  err_wallet_reconnect: 'Please reconnect your wallet and try again.',
  err_verification_unavailable: 'Verification service unavailable. Please try again later.',
  err_verification_timeout: 'Telegram verification timed out. Please try again.',
  err_account_banned: 'This account has been suspended.',
  err_load_failed: 'Could not load data. Please try again.',
  err_request_timeout: 'The request timed out. Please try again.',
  err_send_message: 'Could not send your message. Please try again.',
  countdown_d_h: '{days}d {hours}h',
  countdown_h_m: '{hours}h {minutes}m',
  countdown_m: '{minutes}m',
};

const ru: Translations = {
  loading: 'Загрузка AUREVIX...',
  back: 'Назад',
  done: 'Готово',
  cancel: 'Отмена',
  close: 'Закрыть',
  yes: 'Да',
  no: 'Нет',
  on: 'Вкл',
  off: 'Выкл',
  loading_dots: 'Загрузка...',
  confirm: 'Подтвердить',
  nav_home: 'Главная',
  nav_mine: 'Майнинг',
  nav_earn: 'Заработок',
  nav_tasks: 'Задачи',
  nav_friends: 'Друзья',
  total_balance: 'Общий баланс',
  auto_mining_at: 'Автомайнинг:',
  deposit: 'Пополнить',
  withdraw: 'Вывести',
  mined: 'Добыто',
  streak: 'Серия',
  status_paid: 'Платный',
  status_free: 'Бесплатно',
  paid_member: 'Платный участник',
  free_member: 'Бесплатный участник',
  membership: 'Статус участника',
  membership_status: 'Статус членства',
  quick_actions: 'Быстрые действия',
  recent_activity: 'Последние операции',
  view_all: 'Все',
  no_transactions: 'Транзакций нет',
  start_mining: 'Начните майнинг для получения наград!',
  faq: 'Частые вопросы',
  support: 'Поддержка',
  auto_mining: 'Автомайнинг',
  mining_runs_247: 'Майнинг работает автоматически 24/7',
  total_mined: 'Всего добыто',
  mnx_per_hour: 'AVX/Час',
  plan: 'Тариф',
  mining_plans: 'Тарифы майнинга',
  upgrade_faster: 'Обновитесь для ускорения',
  active: 'Активен',
  locked: 'Заблокировано',
  free: 'Бесплатно',
  mining_desc: 'Майнинг работает автоматически по ставке вашего тарифа. Обновитесь для увеличения скорости и дневного дохода.',
  connect_wallet: 'Подключите кошелёк',
  connect_wallet_desc: 'Подключите TON-кошелёк для начала майнинга. Это привяжет вашу on-chain идентичность к аккаунту AUREVIX.',
  connect_ton_wallet: 'Подключить TON кошелёк',
  activated_plan: 'Активирован {plan}!',
  failed_activate: 'Не удалось активировать тариф',
  loading_plans: 'Загрузка тарифов майнинга...',
  plans_load_error: 'Не удалось загрузить тарифы майнинга. Попробуйте снова.',
  no_plans_title: 'Нет доступных тарифов',
  no_plans_desc: 'Загляните позже, чтобы увидеть обновлённые тарифы.',
  settings: 'Настройки',
  account: 'Аккаунт',
  username: 'Имя пользователя',
  balance: 'Баланс',
  referral_code: 'Реферальный код',
  preferences: 'Настройки',
  notifications: 'Уведомления',
  notifications_desc: 'Новости о наградах и активности аккаунта',
  mark_all_read: 'Прочитать все',
  no_notifications: 'Уведомлений пока нет',
  notifications_load_error: 'Не удалось загрузить уведомления.',
  try_again: 'Повторить',
  sound_effects: 'Звуковые эффекты',
  dark_mode: 'Тёмная тема',
  language: 'Язык',
  contact_support: 'Связаться с поддержкой',
  wallet_connected: 'TON кошелёк подключён',
  disconnect_wallet: 'Отключить кошелёк',
  member_since: 'Участник с',
  version: 'Версия',
  appearance: 'Оформление',
  light_mode: 'Светлая тема',
  system_default: 'Системная',
  join_channel: `Подписаться на ${OFFICIAL_CHANNEL}`,
  not_set: 'Не задано',
  deposit_title: 'Пополнение',
  current_balance: 'Текущий баланс',
  mining_at: 'Майнинг:',
  wallet_connected_label: 'Кошелёк подключён',
  disconnect: 'Отключить кошелёк',
  mining_plans_tab: 'Тарифы',
  custom_amount_tab: 'Произвольная сумма',
  daily_roi: 'в день',
  status: 'Статус',
  connect_wallet_deposit: 'Подключите TON кошелёк для пополнения',
  deposit_confirmed: 'Пополнение подтверждено!',
  deposit_confirmed_desc: 'Ваш депозит {amount} TON проверен в блокчейне и зачислен на баланс.',
  plan_now_active: 'Ваш тариф {plan} теперь активен.',
  deposit_pending: 'Пополнение в ожидании',
  deposit_pending_desc: 'Транзакция отправлена. Мы проверяем её в блокчейне — обычно это занимает 1–3 минуты...',
  ok_wait: 'ОК, подожду',
  amount: 'Сумма',
  network: 'Сеть',
  ton_blockchain: 'TON Blockchain',
  verification: 'Проверка',
  on_chain_auto: 'On-chain (автоматически)',
  sending_transaction: 'Отправка транзакции...',
  connect_wallet_first: 'Сначала подключите кошелёк',
  select_amount: 'Выберите сумму',
  deposits_verified_auto: 'Пополнения проверяются автоматически в блокчейне TON.',
  deposit_history: 'История пополнений',
  minimum_deposit: 'Минимальный депозит: {amount} TON',
  confirmed: 'Подтверждено',
  failed: 'Ошибка',
  pending: 'В ожидании',
  status_review: 'На проверке',
  tx_already_submitted: 'Эта транзакция уже была отправлена.',
  tx_cancelled: 'Транзакция отменена или не удалась. Попробуйте снова.',
  tx_failed: 'Транзакция не удалась. Попробуйте снова.',
  enter_amount: 'Введите сумму',
  min_custom_deposit: 'Минимальный депозит: {amount} TON',
  deposit_history_load_error: 'Не удалось загрузить историю пополнений. Попробуйте снова.',
  deposit_settings_unavailable: 'Настройки пополнения временно недоступны. Попробуйте снова.',
  withdraw_title: 'Вывод',
  withdrawable_balance: 'Доступно к выводу',
  withdrawable_earnings: 'Доступно к выводу',
  your_wallet: 'Адрес вашего кошелька',
  request_withdrawal: 'Запросить вывод',
  withdrawal_history: 'История выводов',
  withdrawal_no_history: 'Заявок на вывод пока нет',
  enter_ton_address: 'Введите адрес TON кошелька',
  invalid_ton_address: 'Неверный TON адрес. Введите корректный адрес.',
  min_withdrawal: 'Минимальный вывод: {amount} TON',
  min_withdrawal_unavailable: 'Минимальная сумма вывода временно недоступна. Попробуйте чуть позже.',
  deposit_required_withdraw: 'Для вывода требуется депозит. Сделайте первый депозит для вывода TON.',
  exceeds_withdrawable: 'Сумма превышает ваш баланс TON',
  wd_err_amount_invalid: 'Введите сумму больше нуля.',
  wd_err_wallet_mismatch: 'Адрес для вывода должен совпадать с подключённым кошельком.',
  wd_err_daily_limit: 'Можно создать один запрос на вывод в день. Попробуйте завтра.',
  wd_err_telegram: 'Откройте AUREVIX в Telegram, чтобы запросить вывод.',
  wd_err_identity: 'Не удалось подтвердить сессию Telegram. Откройте AUREVIX заново и попробуйте снова.',
  wd_err_unavailable: 'Выводы временно недоступны. Попробуйте чуть позже.',
  wd_err_failed: 'Не удалось выполнить вывод. Попробуйте снова.',
  wd_err_unconfirmed: 'Не удалось подтвердить запрос. Проверьте историю выводов, прежде чем повторять попытку.',
  wd_err_history: 'Не удалось загрузить историю выводов. Повторная попытка будет выполнена автоматически.',
  withdrawal_requested: 'Вывод запрошен!',
  withdrawal_requested_desc: 'Ваш вывод {amount} TON отправлен и находится на рассмотрении.',
  withdrawal_requested_desc_timing: 'Ваш вывод {amount} TON находится на рассмотрении.',
  confirm_withdrawal: 'Подтвердить вывод',
  address: 'Адрес',
  processing: 'Обработка',
  manual_24h: 'На рассмотрении',
  withdraw_max: 'Вывести всё ({amount})',
  withdraw_max_ton: 'Вывести всё ({amount})',
  ton_wallet_address: 'Адрес TON кошелька',
  processing_dots: 'Обработка...',
  withdrawals_manual_note: 'Внимательно проверьте адрес кошелька.',
  withdrawal_timing_note: 'Ваш вывод находится на рассмотрении.',
  next_plan_upgrade_title: 'Требуется повышение тарифа',
  next_plan_upgrade_desc: 'Ваш текущий тариф — {currentPlan}. Перейдите на {nextPlan} ({price} TON), чтобы разблокировать вывод средств.',
  next_plan_upgrade_desc_no_current: 'Перейдите на {nextPlan} ({price} TON), чтобы разблокировать вывод средств.',
  task_completion_required_title: 'Требуется выполнение заданий',
  task_completion_required_desc_one: 'Выполните как минимум {required} задание, чтобы разблокировать вывод средств (выполнено {completed} из {required}).',
  task_completion_required_desc: 'Выполните как минимум {required} заданий, чтобы разблокировать вывод средств (выполнено {completed} из {required}).',
  task_upgrade_required_title: 'Требуется выполнение заданий',
  task_upgrade_required_desc_one: 'Выполните как минимум {required} задание, чтобы разблокировать вывод средств (выполнено {completed} из {required}).',
  task_upgrade_required_desc: 'Выполните как минимум {required} заданий, чтобы разблокировать вывод средств (выполнено {completed} из {required}).',
  approved: 'Одобрено',
  paid: 'Выплачено',
  rejected: 'Отклонено',
  earnings_title: 'Заработок',
  total_mined_label: 'Всего добыто',
  total_deposited: 'Всего пополнено',
  total_withdrawn: 'Всего выведено',
  all_transactions: 'Все транзакции',
  total_earned: 'Всего заработано',
  withdrawn: 'Выведено',
  loading_transactions: 'Загрузка транзакций...',
  failed_load: 'Не удалось загрузить транзакции',
  no_transactions_found: 'Транзакции не найдены',
  referrals_title: 'Рефералы',
  your_referral_link: 'Ваша реферальная ссылка',
  copy_link: 'Копировать ссылку',
  active_referrals: 'Активных',
  total_referrals: 'Всего',
  referral_earnings: 'Заработок',
  invite_friend: 'Пригласить друга',
  invite_friends_desc: 'Приглашайте друзей и получайте 15% от каждого их пополнения',
  deposit_bonus: '15% от депозитов',
  bonus_desc: 'Когда ваши друзья пополняют счёт, вы получаете 15% от суммы — автоматически зачисляется на ваш баланс.',
  copied: 'Скопировано!',
  copy: 'Копировать',
  share: 'Поделиться',
  your_code: 'Ваш код',
  invited_friends: 'Приглашённые друзья',
  no_referrals: 'Рефералов пока нет',
  share_to_earn: 'Поделитесь ссылкой, чтобы начать зарабатывать!',
  anonymous: 'Аноним',
  inactive: 'Неактивен',
  bonus: '+Бонус',
  share_text: 'Присоединяйтесь к AUREVIX и начните зарабатывать AVX! Моя реферальная ссылка: {link}',
  referral_wallet_requirement_title: 'Требование кошелька для рефералов',
  referral_wallet_requirement_notice: 'Только рефералы, впервые подключившие кошелёк, будут отображаться в истории рефералов и учитываться для реферальных заданий и наград.',
  tasks_title: 'Задачи',
  completed: 'Выполнено',
  claim: 'Получить',
  tasks_completed: 'Заданий выполнено',
  available: 'Доступно',
  tasks_desc: 'Выполняйте задания для получения AVX',
  loading_tasks: 'Загрузка заданий...',
  requires_deposit: 'Требуется подтверждённый депозит',
  requires_withdrawal: 'Требуется выплаченный вывод',
  requires_swaps: 'Требуется {count} завершённых обменов',
  requires_normal_referrals: 'Требуется {count} рефералов (без депозита)',
  requires_referrals: 'Требуется {count} рефералов с депозитами',
  referral_wallet_required_task_hint: 'Для этого задания засчитываются только рефералы, подключившие кошелёк.',
  task_progress: 'Выполнено {current}/{target}',
  task_ready_to_claim: 'Условие выполнено — можно получить',
  task_visit_to_unlock: 'Откройте ссылку, выполните задание, затем нажмите «Получить».',
  verifying: 'Проверка',
  join_verify: 'Вступить и проверить',
  verify: 'Проверить',
  return_to_app_verify: 'Вступите в канал, вернитесь сюда и нажмите «Проверить».',
  go: 'Перейти',
  not_joined: 'Вы ещё не вступили в канал. Вступите и попробуйте снова.',
  verification_failed: 'Проверка не удалась. Попробуйте снова.',
  telegram_required: 'Откройте приложение в Telegram, чтобы подтвердить подписку на канал.',
  failed_complete: 'Не удалось выполнить задание',
  earned_mnx: '+{amount} AVX получено!',
  task_earned: '+{amount} {currency} получено!',
  no_tasks_title: 'Сейчас нет доступных заданий',
  no_tasks_desc: 'Новые задания с наградами в AVX появятся здесь позже.',
  tasks_load_error: 'Не удалось загрузить задания. Попробуйте снова.',
  retry: 'Повторить',
  spin_title: 'Удача',
  spins_remaining: 'Осталось вращений',
  spin_now: 'Крутить',
  spin_history: 'История вращений',
  one_free_spin: 'Одно бесплатное вращение каждый день',
  total_spins: 'Всего вращений:',
  bonus_spins: 'Бонусные вращения:',
  bonus_spin: 'Бонус',
  spin_label: 'КРУТИТЬ',
  congratulations: 'Поздравляем!',
  won_mnx: 'Вы выиграли {amount} AVX!',
  spinning: 'Вращение...',
  come_back_tomorrow: 'Вернитесь завтра',
  spin_now_bonus: 'КРУТИТЬ ({count} бонус)',
  claim_bonus: 'Получить бонус',
  claim_deadline_remaining: 'Получить за {time}',
  bonus_claimed_success: 'Получено {count} бонусных вращений!',
  bonus_expired: 'Этот бонус истёк.',
  bonus_expires_in: 'Истекает через {time}',
  bonus_no_claims_available: 'Нет бонусных вращений для получения.',
  claiming_bonus: 'Получение...',
  possible_prizes: 'Возможные призы',
  latest_spins: 'Последние вращения',
  loading_history: 'Загрузка истории...',
  no_spin_history: 'Истории нет. Крутите колесо, чтобы начать!',
  credited: 'Зачислено',
  load_more: 'Загрузить ещё',
  failed_spin: 'Не удалось крутить',
  daily_reward: 'Ежедневная награда',
  claim_daily: 'Получить ежедневную награду',
  streak_bonus: 'Бонус серии',
  daily_rewards: 'Ежедневные награды',
  login_every_day: 'Заходите каждый день, чтобы увеличить серию',
  day_streak: 'Дней подряд',
  claimed_today: 'Получено сегодня',
  claiming: 'Получение...',
  reward_claimed: 'Награда за день {day} получена!',
  how_it_works: 'Как это работает',
  claim_build_streak: 'Получайте награды каждый день',
  rewards_increase: 'Награды растут от 0.10 до 1.00 AVX',
  miss_day_reset: 'Пропустите день — серия обнулится',
  cycle_repeats: 'Цикл повторяется каждые 7 дней',
  failed_claim: 'Не удалось получить награду',
  faq_title: 'Частые вопросы',
  support_title: 'Поддержка',
  send_message: 'Отправить сообщение',
  official_channel: 'Официальный канал',
  support_team: 'Команда поддержки',
  email_support: 'Email поддержка',
  send_a_message: 'Отправить сообщение',
  subject_optional: 'Тема (необязательно)',
  describe_issue: 'Опишите проблему...',
  message_sent: 'Сообщение отправлено! Наша команда ответит в Telegram.',
  sending: 'Отправка...',
  support_response_time: 'Наша команда обычно отвечает в течение 24 часов. Ответы приходят в ваш Telegram.',
  your_messages: 'Ваши сообщения',
  support_reply: 'Ответ поддержки',
  status_waiting: 'Ожидание',
  status_answered: 'Ответ получен',
  status_closed: 'Закрыто',
  confirm_send: 'Подтвердить отправку',
  confirm_send_desc: 'Вы уверены, что хотите отправить это сообщение в поддержку?',
  select_language: 'Выберите язык',
  select_theme: 'Выберите тему',
  wallet_in_use: 'Этот кошелёк уже подключён к другому аккаунту. Попробуйте другой кошелёк.',
  connect_wallet_to_mine: 'Подключите TON-кошелёк для начала майнинга',
  reconnect_wallet: 'Переподключить кошелёк',
  reconnect_wallet_desc: 'Ваш кошелёк привязан к этому аккаунту, но сессия TON использована другим аккаунтом на этом устройстве. Переподключите для отправки транзакций.',
  // Swap
  swap_title: 'Обмен AVX \u2194 TON',
  swap_mnx_ton: 'Обмен',
  swap_direction: 'Направление',
  swap_from: 'Из',
  swap_to: 'В',
  swap_rate: 'Курс обмена',
  swap_fee: 'Комиссия',
  swap_receive: 'Вы получаете',
  swap_execute: 'Обменять',
  swap_insufficient: 'Недостаточно AVX',
  swap_insufficient_ton: 'Недостаточно TON',
  swap_success: 'Обмен завершён!',
  swap_failed: 'Ошибка обмена. Попробуйте снова.',
  swap_history: 'История обменов',
  swap_no_history: 'Обменов пока нет',
  swap_mnx_to_ton: 'AVX \u2192 TON',
  swap_ton_to_mnx: 'TON \u2192 AVX',
  swap_confirm: 'Подтвердить обмен',
  swap_confirm_desc: 'Вы меняете {amount} {from_token} на {receive} {to_token}. Комиссия: {fee} AVX',
  swap_switch: 'Сменить направление',
  swap_amount: 'Сумма',
  swap_estimated: 'Ориентировочно',
  swap_you_receive: 'Вы получаете',
  ton_market_price: 'Рыночная цена TON',
  mnx_exchange_rate: 'Курс AVX',
  ton_balance: 'Баланс TON',
  swap_max: 'Макс ({amount})',
  swap_header_title: 'Обмен',
  swap_header_subtitle: 'Конвертируйте балансы AVX и TON',
  swap_ton_balance: 'Баланс TON',
  swap_mnx_balance: 'Баланс AVX',
  swap_you_pay: 'Вы платите',
  swap_available: 'Доступно: {amount} {token}',
  swap_max_btn: 'Макс',
  swap_exchange_rate: 'Курс обмена',
  swap_swap_fee: 'Комиссия',
  swap_you_will_receive: 'Вы получите',
  swap_you_will_pay: 'Вы заплатите (всего)',
  swap_total_debited: 'Всего списано',
  swap_review: 'Проверить обмен',
  swap_status_completed: 'Завершено',
  swap_status_failed: 'Ошибка',
  swap_loading_rate: 'Загрузка курса…',
  swap_loading: 'Загрузка…',
  swap_min_error: 'Минимальная сумма обмена — {amount} {token}.',
  swap_max_error: 'Максимальная сумма обмена — {amount} {token}.',
  swap_disabled_title: 'Обмен скоро появится',
  swap_disabled_notice: 'Обмен временно недоступен. Скоро появится!',
  swap_price_error: 'Рыночная цена TON недоступна. Попробуйте снова.',
  swap_history_refresh: 'Обновить',
  swap_history_error: 'Не удалось загрузить историю обменов. Попробуйте снова.',
  swap_history_paid: 'Списано',
  swap_history_received: 'Получено',
  swap_history_rate: 'Курс сделки',
  swap_history_fee: 'Комиссия',
  swap_history_ref: 'ID сделки',
  swap_history_copied: 'Скопировано',
  swap_history_showing: 'Показано {from}–{to} из {total}',
  swap_history_prev: 'Назад',
  swap_history_next: 'Далее',
  free_user_withdraw_blocked: 'Для вывода требуется депозит. Сделайте первый депозит для вывода TON.',
  rewards_history: 'История наград',
  rewards_latest_claims: 'Последние получения',
  rewards_no_history: 'Ежедневные награды ещё не получены.',
  rewards_daily_reward: 'Ежедневная награда',
  rewards_loading: 'Загрузка...',
  rewards_load_more: 'Загрузить ещё',
  brand_tagline: 'Майните. Зарабатывайте. Растите.',
  open_in_telegram: 'Откройте это приложение через {bot} в Telegram, чтобы начать зарабатывать.',
  open_bot: 'Открыть {bot}',
  demo_mode_banner: 'Демо-режим — откройте в Telegram для всех функций',
  avx_per_hr: 'AVX/ч',
  avx_per_daily: 'AVX/день',
  day_short: 'Д',
  bonus_spins_unit: 'бонусных вращений',
  spin_wheel_aria: 'Колесо призов Удача',
  only_ton_withdrawable: 'На подключённый кошелёк можно вывести только TON.',
  deposit_address_unconfigured: 'Адрес для пополнения пока не настроен. Попробуйте позже.',
  referral_link_unavailable: 'Реферальная ссылка недоступна, пока не настроен username бота.',
  support_request_default: 'Обращение в поддержку',
  view_more: 'Подробнее',
  bonus_spins_available_title: '🎁 Доступны бонусные вращения',
  new_support_reply_title: '💬 Новый ответ поддержки',
  already_claimed_bonus: 'Вы уже получили этот бонус.',
  bonus_period_expired: 'Срок получения этого бонуса истёк.',
  open_conversation: 'Открыть диалог',
  claim_bonus_spins: 'Забрать бонусные вращения',
  view_withdrawal_details: 'Детали вывода',
  wd_status_pending: 'В ожидании',
  wd_status_approved: 'Одобрено',
  wd_status_paid: 'Выплачено',
  wd_status_declined: 'Отклонено',
  wd_notif_pending: 'Запрос на вывод получен',
  wd_notif_approved: 'Вывод одобрен',
  wd_notif_paid: 'Вывод выплачен',
  wd_notif_declined: 'Запрос на вывод отклонён',
  wd_chat_title_pending: '⏳ Вывод в ожидании',
  wd_chat_title_approved: '✅ Вывод одобрен',
  wd_chat_title_paid: '🎉 Вывод выплачен',
  wd_chat_title_declined: '❌ Вывод отклонён',
  wd_chat_title_default: 'Обновление по выводу',
  wd_chat_pending_1: 'Ваш запрос на вывод {amount} TON успешно отправлен и ожидает проверки.',
  wd_chat_pending_2: '⏳ Ваш вывод находится на рассмотрении.',
  wd_chat_pending_3: '📩 Мы уведомим вас, когда средства будут отправлены.',
  wd_chat_approved_1: 'Ваш запрос на вывод {amount} TON одобрен и поставлен в очередь на выплату.',
  wd_chat_approved_2: '⏳ Выплата по вашему выводу ожидает отправки.',
  wd_chat_approved_3: '📩 Мы уведомим вас, когда средства будут отправлены.',
  wd_chat_declined_1: 'Ваш запрос на вывод {amount} TON был отклонён после проверки.',
  wd_chat_declined_2: '💬 Если у вас есть вопросы, свяжитесь с поддержкой AUREVIX.',
  wd_chat_paid_1: '🎉 Ваш вывод на сумму {amount} TON успешно обработан.',
  wd_chat_paid_2: '💰 Кошелёк: {wallet}',
  wd_chat_paid_3: '🔗 Хэш транзакции: {txHash}',
  wd_chat_paid_4: '🙏 Спасибо, что вы с AUREVIX.',
  wd_chat_default_1: 'Ваш запрос на вывод {amount} TON успешно отправлен и ожидает проверки.',
  wd_chat_default_2: '⏳ Ваш вывод находится на рассмотрении.',
  support_chat_1: '👋 Поддержка AUREVIX ответила на ваше сообщение.',
  support_chat_2: '📩 Откройте Поддержку AUREVIX в любое время, чтобы прочитать ответ и продолжить общение с нашей командой.',
  support_chat_3: '✨ Спасибо, что вы с AUREVIX!',
  tx_type_all: 'Все',
  tx_type_mining: 'Майнинг',
  tx_type_deposit: 'Пополнение',
  tx_type_plan: 'Покупка тарифа',
  tx_type_swap: 'Обмен',
  tx_type_withdraw: 'Вывод',
  tx_type_referral: 'Рефералы',
  tx_type_daily: 'Ежедневно',
  tx_type_spin: 'Вращение',
  tx_type_task: 'Задача',
  tx_status_completed: 'Завершено',
  tx_status_pending: 'В ожидании',
  tx_status_approved: 'Одобрено',
  tx_status_paid: 'Выплачено',
  tx_status_rejected: 'Отклонено',
  tx_status_failed: 'Ошибка',
  tx_desc_daily_login: 'Ежедневный бонус за вход',
  tx_desc_daily_day: 'Ежедневная награда — день {day}',
  tx_desc_mining: 'Награда за майнинг',
  tx_desc_lucky_spin: 'Награда Колеса удачи',
  tx_desc_bonus_spin: 'Награда бонусного вращения',
  tx_desc_plan_purchase: 'Покупка тарифа: {plan}',
  tx_desc_withdrawal_request: 'Запрос на вывод',
  tx_desc_deposit_confirmed: 'Пополнение подтверждено',
  tx_desc_referral_bonus: 'Реферальный бонус',
  tx_desc_task_completed: 'Задача выполнена: {title}',
  tx_desc_verification: 'Верификация аккаунта',
  notif_welcome_title: 'Добро пожаловать в AUREVIX',
  notif_welcome_body: 'Ваш аккаунт готов. Подключите TON-кошелёк, чтобы начать автоматический майнинг AVX.',
  notif_plan_activated_title: 'Тариф майнинга активирован',
  notif_plan_activated_body: 'Ваш тариф майнинга {plan} активен, и майнинг запущен.',
  notif_deposit_confirmed_title: 'Пополнение подтверждено',
  notif_deposit_confirmed_body: 'Ваш депозит {amount} TON проверен и зачислен на баланс.',
  notif_referral_reward_title: 'Реферальная награда',
  notif_referral_reward_body: 'Вы получили реферальный бонус {amount} TON с пополнения приглашённого друга.',
  notif_bonus_spins_title: 'Начислены бонусные вращения',
  notif_bonus_spins_body: 'Вы получили {amount} бонусных вращений. Заберите их до истечения срока!',
  notif_bonus_spins_deadline_body: 'Вы получили {amount} бонусных вращений. Заберите их до {deadline}.',
  notif_bonus_spins_anytime_body: 'Вы получили {amount} бонусных вращений. Заберите их в любое время в Колесе удачи.',
  notif_support_reply_title: 'Ответ поддержки',
  task_join_announcements_title: 'Подписаться на анонсы AUREVIX',
  task_join_announcements_desc: 'Будьте в курсе официальных новостей AUREVIX',
  task_follow_x_title: 'Подписаться на AUREVIX в X',
  task_follow_x_desc: 'Подпишитесь на наш официальный аккаунт в X',
  err_telegram_feature: 'Откройте AUREVIX в Telegram, чтобы воспользоваться этой функцией.',
  err_unknown: 'Что-то пошло не так. Попробуйте снова.',
  err_insufficient_balance: 'Недостаточно средств.',
  err_insufficient_demo: 'Недостаточно средств на демо-балансе.',
  err_already_claimed_today: 'Ежедневная награда сегодня уже получена.',
  err_wallet_connect: 'Не удалось подключить кошелёк. Попробуйте снова.',
  err_wallet_disconnect: 'Не удалось отключить кошелёк прямо сейчас.',
  err_wallet_reconnect: 'Пожалуйста, переподключите кошелёк и попробуйте снова.',
  err_verification_unavailable: 'Сервис проверки недоступен. Попробуйте позже.',
  err_verification_timeout: 'Истекло время проверки Telegram. Попробуйте снова.',
  err_account_banned: 'Этот аккаунт заблокирован.',
  err_load_failed: 'Не удалось загрузить данные. Попробуйте снова.',
  err_request_timeout: 'Время ожидания запроса истекло. Попробуйте снова.',
  err_send_message: 'Не удалось отправить сообщение. Попробуйте снова.',
  countdown_d_h: '{days}д {hours}ч',
  countdown_h_m: '{hours}ч {minutes}м',
  countdown_m: '{minutes}м',
};

const es: Translations = {
  loading: 'Cargando AUREVIX...',
  back: 'Volver',
  done: 'Hecho',
  cancel: 'Cancelar',
  close: 'Cerrar',
  yes: 'Sí',
  no: 'No',
  on: 'Activado',
  off: 'Desactivado',
  loading_dots: 'Cargando...',
  confirm: 'Confirmar',
  nav_home: 'Inicio',
  nav_mine: 'Minar',
  nav_earn: 'Ganar',
  nav_tasks: 'Tareas',
  nav_friends: 'Amigos',
  total_balance: 'Saldo Total',
  auto_mining_at: 'Minando automáticamente a',
  deposit: 'Depositar',
  withdraw: 'Retirar',
  mined: 'Minado',
  streak: 'Racha',
  status_paid: 'Pagado',
  status_free: 'Gratis',
  paid_member: 'Miembro de pago',
  free_member: 'Miembro gratuito',
  membership: 'Membresía',
  membership_status: 'Estado de membresía',
  quick_actions: 'Acciones rápidas',
  recent_activity: 'Actividad reciente',
  view_all: 'Ver todo',
  no_transactions: 'Sin transacciones aún',
  start_mining: '¡Empieza a minar para ganar recompensas!',
  faq: 'Preguntas Frecuentes',
  support: 'Soporte',
  auto_mining: 'Minería Automática',
  mining_runs_247: 'La minería funciona automáticamente 24/7',
  total_mined: 'Total Minado',
  mnx_per_hour: 'AVX/Hora',
  plan: 'Plan',
  mining_plans: 'Planes de Minería',
  upgrade_faster: 'Mejora para minar más rápido',
  active: 'Activo',
  locked: 'Bloqueado',
  free: 'Gratis',
  mining_desc: 'La minería funciona automáticamente según la tasa de tu plan. Mejora tu plan para aumentar tu velocidad y ROI diario.',
  connect_wallet: 'Conecta Tu Billetera',
  connect_wallet_desc: 'Debes conectar tu billetera TON antes de empezar a minar. Esto vincula tu identidad on-chain a tu cuenta AUREVIX.',
  connect_ton_wallet: 'Conectar Billetera TON',
  activated_plan: '¡{plan} activado!',
  failed_activate: 'Error al activar el plan',
  loading_plans: 'Cargando planes de minería...',
  plans_load_error: 'No se pudieron cargar los planes de minería. Inténtalo de nuevo.',
  no_plans_title: 'No hay planes disponibles',
  no_plans_desc: 'Vuelve pronto para ver los planes actualizados.',
  settings: 'Ajustes',
  account: 'Cuenta',
  username: 'Nombre de usuario',
  balance: 'Saldo',
  referral_code: 'Código de referido',
  preferences: 'Preferencias',
  notifications: 'Notificaciones',
  notifications_desc: 'Novedades sobre recompensas y actividad de tu cuenta',
  mark_all_read: 'Marcar todo como leído',
  no_notifications: 'Aún no hay notificaciones',
  notifications_load_error: 'No se pudieron cargar las notificaciones.',
  try_again: 'Intentar de nuevo',
  sound_effects: 'Efectos de sonido',
  dark_mode: 'Modo oscuro',
  language: 'Idioma',
  contact_support: 'Contactar soporte',
  wallet_connected: 'Billetera TON Conectada',
  disconnect_wallet: 'Desconectar billetera',
  member_since: 'Miembro desde',
  version: 'Versión',
  appearance: 'Apariencia',
  light_mode: 'Modo Claro',
  system_default: 'Predeterminado del Sistema',
  join_channel: `Unirse a ${OFFICIAL_CHANNEL}`,
  not_set: 'No establecido',
  deposit_title: 'Depositar',
  current_balance: 'Saldo Actual',
  mining_at: 'Minando a',
  wallet_connected_label: 'Billetera conectada',
  disconnect: 'Desconectar billetera',
  mining_plans_tab: 'Planes de Minería',
  custom_amount_tab: 'Monto Personalizado',
  daily_roi: 'diario',
  status: 'Estado',
  connect_wallet_deposit: 'Conecta la Billetera TON para Depositar',
  deposit_confirmed: '¡Depósito Confirmado!',
  deposit_confirmed_desc: 'Tu depósito de {amount} TON fue verificado on-chain y acreditado a tu saldo.',
  plan_now_active: 'Tu plan {plan} de minería está activo.',
  deposit_pending: 'Depósito en Proceso',
  deposit_pending_desc: 'Tu transacción fue enviada. La estamos verificando en la blockchain — suele tomar 1-3 minutos...',
  ok_wait: 'OK, Esperaré',
  amount: 'Monto',
  network: 'Red',
  ton_blockchain: 'TON Blockchain',
  verification: 'Verificación',
  on_chain_auto: 'On-chain (automático)',
  sending_transaction: 'Enviando Transacción...',
  connect_wallet_first: 'Conecta la Billetera Primero',
  select_amount: 'Seleccionar Monto',
  deposits_verified_auto: 'Los depósitos se verifican automáticamente en la blockchain TON.',
  deposit_history: 'Historial de Depósitos',
  minimum_deposit: 'Depósito mínimo: {amount} TON',
  confirmed: 'Confirmado',
  failed: 'Fallido',
  pending: 'Pendiente',
  status_review: 'En revisión',
  tx_already_submitted: 'Esta transacción ya fue enviada.',
  tx_cancelled: 'Transacción cancelada o fallida. Inténtalo de nuevo.',
  tx_failed: 'Transacción fallida. Inténtalo de nuevo.',
  enter_amount: 'Ingresa un monto',
  min_custom_deposit: 'El depósito mínimo personalizado es {amount} TON',
  deposit_history_load_error: 'No se pudo cargar el historial de depósitos. Inténtalo de nuevo.',
  deposit_settings_unavailable: 'La configuración de depósito no está disponible temporalmente. Inténtalo de nuevo.',
  withdraw_title: 'Retirar',
  withdrawable_balance: 'Saldo retirable',
  withdrawable_earnings: 'Ganancias Retirables',
  your_wallet: 'Tu dirección de billetera',
  request_withdrawal: 'Solicitar retiro',
  withdrawal_history: 'Historial de retiros',
  withdrawal_no_history: 'Aún no hay solicitudes de retiro',
  enter_ton_address: 'Ingresa tu dirección de billetera TON',
  invalid_ton_address: 'Dirección TON inválida. Ingresa una dirección correcta.',
  min_withdrawal: 'El retiro mínimo es {amount} TON',
  min_withdrawal_unavailable: 'El retiro mínimo no está disponible temporalmente. Inténtalo de nuevo en breve.',
  deposit_required_withdraw: 'Se requiere un depósito para desbloquear los retiros. Haz tu primer depósito para retirar TON.',
  exceeds_withdrawable: 'El monto excede tu saldo de TON',
  wd_err_amount_invalid: 'Ingresa un monto mayor que cero.',
  wd_err_wallet_mismatch: 'La dirección de retiro debe coincidir con tu billetera conectada.',
  wd_err_daily_limit: 'Solo puedes hacer una solicitud de retiro al día. Inténtalo mañana.',
  wd_err_telegram: 'Abre AUREVIX en Telegram para solicitar un retiro.',
  wd_err_identity: 'No pudimos verificar tu sesión de Telegram. Vuelve a abrir AUREVIX e inténtalo de nuevo.',
  wd_err_unavailable: 'Los retiros no están disponibles temporalmente. Inténtalo de nuevo en breve.',
  wd_err_failed: 'No se pudo completar tu retiro. Inténtalo de nuevo.',
  wd_err_unconfirmed: 'No pudimos confirmar tu solicitud. Revisa tu historial de retiros antes de volver a intentarlo.',
  wd_err_history: 'No pudimos cargar tu historial de retiros. Se volverá a intentar automáticamente.',
  withdrawal_requested: '¡Retiro Solicitado!',
  withdrawal_requested_desc: 'Tu retiro de {amount} TON fue enviado y está en revisión.',
  withdrawal_requested_desc_timing: 'Tu retiro de {amount} TON está en revisión.',
  confirm_withdrawal: 'Confirmar Retiro',
  address: 'Dirección',
  processing: 'Procesando',
  manual_24h: 'En revisión',
  withdraw_max: 'Retirar Máx ({amount})',
  withdraw_max_ton: 'Retirar Máx ({amount})',
  ton_wallet_address: 'Dirección de Billetera TON',
  processing_dots: 'Procesando...',
  withdrawals_manual_note: 'Verifica tu dirección cuidadosamente.',
  withdrawal_timing_note: 'Tu retiro está en revisión.',
  next_plan_upgrade_title: 'Se requiere mejorar de plan',
  next_plan_upgrade_desc: 'Tu plan actual es {currentPlan}. Actualiza a {nextPlan} ({price} TON) para desbloquear los retiros.',
  next_plan_upgrade_desc_no_current: 'Actualiza a {nextPlan} ({price} TON) para desbloquear los retiros.',
  task_completion_required_title: 'Se requiere completar tareas',
  task_completion_required_desc_one: 'Completa al menos {required} tarea para desbloquear los retiros ({completed}/{required} completadas).',
  task_completion_required_desc: 'Completa al menos {required} tareas para desbloquear los retiros ({completed}/{required} completadas).',
  task_upgrade_required_title: 'Se requiere completar tareas',
  task_upgrade_required_desc_one: 'Completa al menos {required} tarea para desbloquear los retiros ({completed}/{required} completadas).',
  task_upgrade_required_desc: 'Completa al menos {required} tareas para desbloquear los retiros ({completed}/{required} completadas).',
  approved: 'Aprobado',
  paid: 'Pagado',
  rejected: 'Rechazado',
  earnings_title: 'Ganancias',
  total_mined_label: 'Total Minado',
  total_deposited: 'Total Depositado',
  total_withdrawn: 'Total Retirado',
  all_transactions: 'Todas las transacciones',
  total_earned: 'Total Ganado',
  withdrawn: 'Retirado',
  loading_transactions: 'Cargando transacciones...',
  failed_load: 'Error al cargar transacciones',
  no_transactions_found: 'No se encontraron transacciones',
  referrals_title: 'Referidos',
  your_referral_link: 'Tu enlace de referido',
  copy_link: 'Copiar enlace',
  active_referrals: 'Activos',
  total_referrals: 'Total',
  referral_earnings: 'Ganancias',
  invite_friend: 'Invitar un amigo',
  invite_friends_desc: 'Invita amigos y gana el 15% de cada depósito que hagan',
  deposit_bonus: '15% Bono de Depósito',
  bonus_desc: 'Cuando tus amigos depositan, ganas el 15% de su monto — acreditado automáticamente a tu saldo.',
  copied: '¡Copiado!',
  copy: 'Copiar',
  share: 'Compartir',
  your_code: 'Tu Código',
  invited_friends: 'Amigos Invitados',
  no_referrals: 'Sin referidos aún',
  share_to_earn: '¡Comparte tu enlace para empezar a ganar!',
  anonymous: 'Anónimo',
  inactive: 'Inactivo',
  bonus: '+Bono',
  share_text: '¡Únete a AUREVIX y empieza a ganar AVX! Usa mi enlace de referido: {link}',
  referral_wallet_requirement_title: 'Requisito de billetera para referidos',
  referral_wallet_requirement_notice: 'Solo los referidos que conecten una billetera por primera vez aparecerán en el historial de referidos y contarán para las tareas y recompensas de referidos.',
  tasks_title: 'Tareas',
  completed: 'Completado',
  claim: 'Reclamar',
  tasks_completed: 'Tareas Completadas',
  available: 'Disponible',
  tasks_desc: 'Completa tareas para ganar recompensas AVX',
  loading_tasks: 'Cargando tareas...',
  requires_deposit: 'Requiere un depósito verificado',
  requires_withdrawal: 'Requiere un retiro pagado',
  requires_swaps: 'Requiere {count} intercambios completados',
  requires_normal_referrals: 'Requiere {count} referidos (sin depósito)',
  requires_referrals: 'Requiere {count} referidos con depósitos verificados',
  referral_wallet_required_task_hint: 'Solo cuentan para esta tarea los referidos que conecten una billetera.',
  task_progress: '{current}/{target} completado',
  task_ready_to_claim: 'Requisito cumplido — listo para reclamar',
  task_visit_to_unlock: 'Completa el enlace primero y luego pulsa Reclamar.',
  verifying: 'Verificando',
  join_verify: 'Unirse y Verificar',
  verify: 'Verificar',
  return_to_app_verify: 'Únete al canal, vuelve aquí y pulsa Verificar.',
  go: 'Ir',
  not_joined: 'Aún no te has unido al canal. Únete e inténtalo de nuevo.',
  verification_failed: 'Verificación fallida. Inténtalo de nuevo.',
  telegram_required: 'Abre esta aplicación dentro de Telegram para verificar la membresía del canal.',
  failed_complete: 'Error al completar la tarea',
  earned_mnx: '¡+{amount} AVX ganados!',
  task_earned: '¡+{amount} {currency} ganados!',
  no_tasks_title: 'No hay tareas disponibles en este momento',
  no_tasks_desc: 'Pronto aparecerán nuevas tareas con recompensas en AVX.',
  tasks_load_error: 'No se pudieron cargar las tareas. Inténtalo de nuevo.',
  retry: 'Reintentar',
  spin_title: 'Giro de la Suerte',
  spins_remaining: 'Giros restantes',
  spin_now: 'Girar Ahora',
  spin_history: 'Historial de giros',
  one_free_spin: 'Un giro gratis cada día',
  total_spins: 'Giros Totales:',
  bonus_spins: 'Giros Bonus:',
  bonus_spin: 'Bonus',
  spin_label: 'GIRAR',
  congratulations: '¡Felicidades!',
  won_mnx: '¡Has ganado {amount} AVX!',
  spinning: 'Girando...',
  come_back_tomorrow: 'Vuelve Mañana',
  spin_now_bonus: 'GIRAR AHORA ({count} bonus)',
  claim_bonus: 'Reclamar Bonus',
  claim_deadline_remaining: 'Reclamar en {time}',
  bonus_claimed_success: '¡{count} giros bonus reclamados!',
  bonus_expired: 'Este bonus ha expirado.',
  bonus_expires_in: 'Expira en {time}',
  bonus_no_claims_available: 'No hay giros bonus para reclamar ahora.',
  claiming_bonus: 'Reclamando...',
  possible_prizes: 'Posibles Premios',
  latest_spins: 'Últimos giros',
  loading_history: 'Cargando historial...',
  no_spin_history: 'Sin historial de giros. ¡Gira la rueda para empezar!',
  credited: 'Acreditado',
  load_more: 'Cargar Más',
  failed_spin: 'Error al girar',
  daily_reward: 'Recompensa Diaria',
  claim_daily: 'Reclamar recompensa diaria',
  streak_bonus: 'Bono de racha',
  daily_rewards: 'Recompensas Diarias',
  login_every_day: 'Inicia sesión cada día para aumentar tu racha',
  day_streak: 'Días seguidos',
  claimed_today: 'Reclamado hoy',
  claiming: 'Reclamando...',
  reward_claimed: '¡Recompensa del día {day} reclamada!',
  how_it_works: 'Cómo funciona',
  claim_build_streak: 'Reclama cada día para construir tu racha',
  rewards_increase: 'Las recompensas aumentan de 0.10 a 1.00 AVX',
  miss_day_reset: 'Pierde un día y tu racha se reinicia',
  cycle_repeats: 'El ciclo se repite cada 7 días',
  failed_claim: 'Error al reclamar',
  faq_title: 'Preguntas Frecuentes',
  support_title: 'Soporte',
  send_message: 'Enviar mensaje',
  official_channel: 'Canal Oficial',
  support_team: 'Equipo de Soporte',
  email_support: 'Soporte por Email',
  send_a_message: 'Enviar un Mensaje',
  subject_optional: 'Asunto (opcional)',
  describe_issue: 'Describe tu problema...',
  message_sent: '¡Mensaje enviado! Nuestro equipo responderá por Telegram.',
  sending: 'Enviando...',
  support_response_time: 'Nuestro equipo suele responder en 24 horas. Las respuestas se envían a tu chat de Telegram.',
  your_messages: 'Tus Mensajes',
  support_reply: 'Respuesta de Soporte',
  status_waiting: 'En espera',
  status_answered: 'Respondido',
  status_closed: 'Cerrado',
  confirm_send: 'Confirmar Envío',
  confirm_send_desc: '¿Estás seguro de que quieres enviar este mensaje a soporte?',
  select_language: 'Seleccionar idioma',
  select_theme: 'Seleccionar tema',
  wallet_in_use: 'Esta billetera ya está conectada a otra cuenta. Prueba con una diferente.',
  connect_wallet_to_mine: 'Conecta tu billetera TON para empezar a minar',
  reconnect_wallet: 'Reconectar Billetera',
  reconnect_wallet_desc: 'Tu billetera está vinculada a esta cuenta pero la sesión TON fue usada por otra cuenta en este dispositivo. Reconecta para enviar transacciones.',
  // Swap
  swap_title: 'Intercambiar AVX \u2194 TON',
  swap_mnx_ton: 'Intercambiar',
  swap_direction: 'Dirección',
  swap_from: 'Desde',
  swap_to: 'Hacia',
  swap_rate: 'Tasa de cambio',
  swap_fee: 'Comisión',
  swap_receive: 'Recibes',
  swap_execute: 'Intercambiar Ahora',
  swap_insufficient: 'Saldo AVX insuficiente',
  swap_insufficient_ton: 'Saldo TON insuficiente',
  swap_success: '¡Intercambio completado!',
  swap_failed: 'Error en el intercambio. Inténtalo de nuevo.',
  swap_history: 'Historial de intercambios',
  swap_no_history: 'Sin intercambios aún',
  swap_mnx_to_ton: 'AVX \u2192 TON',
  swap_ton_to_mnx: 'TON \u2192 AVX',
  swap_confirm: 'Confirmar Intercambio',
  swap_confirm_desc: 'Estás intercambiando {amount} {from_token} por {receive} {to_token}. Comisión: {fee} AVX',
  swap_switch: 'Cambiar dirección',
  swap_amount: 'Monto',
  swap_estimated: 'Estimado',
  swap_you_receive: 'Recibes',
  ton_market_price: 'Precio de mercado TON',
  mnx_exchange_rate: 'Tasa de cambio AVX',
  ton_balance: 'Saldo TON',
  swap_max: 'Máx ({amount})',
  swap_header_title: 'Intercambiar',
  swap_header_subtitle: 'Convierte tus saldos de AVX y TON',
  swap_ton_balance: 'Saldo TON',
  swap_mnx_balance: 'Saldo AVX',
  swap_you_pay: 'Pagas',
  swap_available: 'Disponible: {amount} {token}',
  swap_max_btn: 'Máx',
  swap_exchange_rate: 'Tasa de cambio',
  swap_swap_fee: 'Comisión',
  swap_you_will_receive: 'Recibirás',
  swap_you_will_pay: 'Pagarás (total)',
  swap_total_debited: 'Total debitado',
  swap_review: 'Revisar Intercambio',
  swap_status_completed: 'Completado',
  swap_status_failed: 'Fallido',
  swap_loading_rate: 'Cargando tasa en vivo…',
  swap_loading: 'Cargando…',
  swap_min_error: 'El monto mínimo de intercambio es {amount} {token}.',
  swap_max_error: 'El monto máximo de intercambio es {amount} {token}.',
  swap_disabled_title: 'Intercambio próximamente',
  swap_disabled_notice: 'Los intercambios no están disponibles temporalmente. ¡Próximamente!',
  swap_price_error: 'El precio de mercado de TON no está disponible. Inténtalo de nuevo.',
  swap_history_refresh: 'Actualizar',
  swap_history_error: 'No se pudo cargar el historial de intercambios. Inténtalo de nuevo.',
  swap_history_paid: 'Pagado',
  swap_history_received: 'Recibido',
  swap_history_rate: 'Tasa aplicada',
  swap_history_fee: 'Comisión',
  swap_history_ref: 'Ref',
  swap_history_copied: 'Copiado',
  swap_history_showing: 'Mostrando {from}–{to} de {total}',
  swap_history_prev: 'Anterior',
  swap_history_next: 'Siguiente',
  free_user_withdraw_blocked: 'Se requiere un depósito para desbloquear los retiros. Haz tu primer depósito para retirar TON.',
  rewards_history: 'Historial de recompensas',
  rewards_latest_claims: 'Últimos reclamos',
  rewards_no_history: 'Aún no se han reclamado recompensas diarias.',
  rewards_daily_reward: 'Recompensa Diaria',
  rewards_loading: 'Cargando...',
  rewards_load_more: 'Cargar Más',
  brand_tagline: 'Mina. Gana. Asciende.',
  open_in_telegram: 'Abre esta aplicación a través de {bot} en Telegram para empezar a ganar.',
  open_bot: 'Abrir {bot}',
  demo_mode_banner: 'Modo Demo — Abre en Telegram para todas las funciones',
  avx_per_hr: 'AVX/h',
  avx_per_daily: 'AVX/día',
  day_short: 'D',
  bonus_spins_unit: 'giros bonus',
  spin_wheel_aria: 'Ruleta de premios Giro de la Suerte',
  only_ton_withdrawable: 'Solo se puede retirar TON a tu billetera conectada.',
  deposit_address_unconfigured: 'La dirección de depósito aún no está configurada. Inténtalo más tarde.',
  referral_link_unavailable: 'El enlace de referido no está disponible hasta configurar el usuario del bot.',
  support_request_default: 'Solicitud de soporte',
  view_more: 'Ver más',
  bonus_spins_available_title: '🎁 Giros bonus disponibles',
  new_support_reply_title: '💬 Nueva respuesta de soporte',
  already_claimed_bonus: 'Ya has reclamado este bono.',
  bonus_period_expired: 'El plazo para reclamar este bono ha expirado.',
  open_conversation: 'Abrir conversación',
  claim_bonus_spins: 'Reclamar giros bonus',
  view_withdrawal_details: 'Ver detalles del retiro',
  wd_status_pending: 'Pendiente',
  wd_status_approved: 'Aprobado',
  wd_status_paid: 'Pagado',
  wd_status_declined: 'Rechazado',
  wd_notif_pending: 'Solicitud de retiro recibida',
  wd_notif_approved: 'Retiro aprobado',
  wd_notif_paid: 'Retiro pagado',
  wd_notif_declined: 'Solicitud de retiro rechazada',
  wd_chat_title_pending: '⏳ Retiro pendiente',
  wd_chat_title_approved: '✅ Retiro aprobado',
  wd_chat_title_paid: '🎉 Retiro pagado',
  wd_chat_title_declined: '❌ Retiro rechazado',
  wd_chat_title_default: 'Actualización de retiro',
  wd_chat_pending_1: 'Tu solicitud de retiro de {amount} TON se envió correctamente y está pendiente de revisión.',
  wd_chat_pending_2: '⏳ Tu retiro está en revisión.',
  wd_chat_pending_3: '📩 Te avisaremos en cuanto se envíe.',
  wd_chat_approved_1: 'Tu solicitud de retiro de {amount} TON fue aprobada y está en cola para pago.',
  wd_chat_approved_2: '⏳ El pago de tu retiro está pendiente.',
  wd_chat_approved_3: '📩 Te avisaremos en cuanto se envíe.',
  wd_chat_declined_1: 'Tu solicitud de retiro de {amount} TON fue rechazada tras la revisión.',
  wd_chat_declined_2: '💬 Si tienes preguntas, contacta al soporte de AUREVIX.',
  wd_chat_paid_1: '🎉 Tu retiro de {amount} TON se procesó correctamente.',
  wd_chat_paid_2: '💰 Billetera: {wallet}',
  wd_chat_paid_3: '🔗 Hash de transacción: {txHash}',
  wd_chat_paid_4: '🙏 Gracias por formar parte de AUREVIX.',
  wd_chat_default_1: 'Tu solicitud de retiro de {amount} TON se envió correctamente y está pendiente de revisión.',
  wd_chat_default_2: '⏳ Tu retiro está en revisión.',
  support_chat_1: '👋 El soporte de AUREVIX ha respondido a tu mensaje.',
  support_chat_2: '📩 Abre Soporte AUREVIX en cualquier momento para leer la respuesta y continuar la conversación con nuestro equipo.',
  support_chat_3: '✨ ¡Gracias por formar parte de AUREVIX!',
  tx_type_all: 'Todo',
  tx_type_mining: 'Minería',
  tx_type_deposit: 'Depósito',
  tx_type_plan: 'Compra de plan',
  tx_type_swap: 'Intercambio',
  tx_type_withdraw: 'Retiro',
  tx_type_referral: 'Referidos',
  tx_type_daily: 'Diario',
  tx_type_spin: 'Giro',
  tx_type_task: 'Tarea',
  tx_status_completed: 'Completado',
  tx_status_pending: 'Pendiente',
  tx_status_approved: 'Aprobado',
  tx_status_paid: 'Pagado',
  tx_status_rejected: 'Rechazado',
  tx_status_failed: 'Fallido',
  tx_desc_daily_login: 'Bono de inicio diario',
  tx_desc_daily_day: 'Recompensa diaria del día {day}',
  tx_desc_mining: 'Recompensa de minería',
  tx_desc_lucky_spin: 'Recompensa de Giro de la Suerte',
  tx_desc_bonus_spin: 'Recompensa de giro bonus',
  tx_desc_plan_purchase: 'Compra de plan: {plan}',
  tx_desc_withdrawal_request: 'Solicitud de retiro',
  tx_desc_deposit_confirmed: 'Depósito confirmado',
  tx_desc_referral_bonus: 'Bono de referido',
  tx_desc_task_completed: 'Tarea completada: {title}',
  tx_desc_verification: 'Verificación de cuenta',
  notif_welcome_title: 'Bienvenido a AUREVIX',
  notif_welcome_body: 'Tu cuenta está lista. Conecta tu billetera TON para empezar a minar AVX automáticamente.',
  notif_plan_activated_title: 'Plan de minería activado',
  notif_plan_activated_body: 'Tu plan de minería {plan} está activo y la minería ha comenzado.',
  notif_deposit_confirmed_title: 'Depósito confirmado',
  notif_deposit_confirmed_body: 'Tu depósito de {amount} TON fue verificado y acreditado a tu saldo.',
  notif_referral_reward_title: 'Recompensa de referido',
  notif_referral_reward_body: 'Ganaste un bono de referido de {amount} TON por el depósito de tu amigo invitado.',
  notif_bonus_spins_title: 'Giros bonus otorgados',
  notif_bonus_spins_body: 'Recibiste {amount} giros bonus. ¡Reclámalos antes de que expiren!',
  notif_bonus_spins_deadline_body: 'Recibiste {amount} giros bonus. Reclámalos antes de {deadline}.',
  notif_bonus_spins_anytime_body: 'Recibiste {amount} giros bonus. Reclámalos cuando quieras en Giro y Gana.',
  notif_support_reply_title: 'Respuesta de soporte',
  task_join_announcements_title: 'Únete a los anuncios de AUREVIX',
  task_join_announcements_desc: 'Mantente al día con las noticias oficiales de AUREVIX',
  task_follow_x_title: 'Sigue a AUREVIX en X',
  task_follow_x_desc: 'Sigue nuestra cuenta oficial en X',
  err_telegram_feature: 'Abre AUREVIX en Telegram para usar esta función.',
  err_unknown: 'Algo salió mal. Inténtalo de nuevo.',
  err_insufficient_balance: 'Saldo insuficiente.',
  err_insufficient_demo: 'Saldo demo insuficiente.',
  err_already_claimed_today: 'La recompensa diaria ya fue reclamada hoy.',
  err_wallet_connect: 'No se pudo conectar esta billetera. Inténtalo de nuevo.',
  err_wallet_disconnect: 'No pudimos desconectar tu billetera en este momento.',
  err_wallet_reconnect: 'Vuelve a conectar tu billetera e inténtalo de nuevo.',
  err_verification_unavailable: 'Servicio de verificación no disponible. Inténtalo más tarde.',
  err_verification_timeout: 'Se agotó el tiempo de verificación de Telegram. Inténtalo de nuevo.',
  err_account_banned: 'Esta cuenta ha sido suspendida.',
  err_load_failed: 'No se pudieron cargar los datos. Inténtalo de nuevo.',
  err_request_timeout: 'La solicitud agotó el tiempo de espera. Inténtalo de nuevo.',
  err_send_message: 'No se pudo enviar tu mensaje. Inténtalo de nuevo.',
  countdown_d_h: '{days}d {hours}h',
  countdown_h_m: '{hours}h {minutes}m',
  countdown_m: '{minutes}m',
};

export type FaqItem = { q: string; a: string };

const faqsEn: FaqItem[] = [
  {
    q: 'What is AUREVIX?',
    a: 'AUREVIX is a Telegram Mini App where you earn AVX through automatic mining, daily rewards, spins, tasks, and referrals. You connect a TON wallet, choose a mining plan, deposit TON, swap between AVX and TON, and request TON withdrawals to your connected wallet.',
  },
  {
    q: 'How do I start earning?',
    a: 'Open AUREVIX through Telegram, connect your TON wallet from the Mining or Deposit screen, and mining begins according to your active plan. You can also claim the daily reward, spin once per day, complete available tasks, and invite friends with your referral link.',
  },
  {
    q: 'How does automatic mining work?',
    a: 'Mining runs automatically while your TON wallet is connected. Your rate comes from your active plan; accounts without a paid plan use the Free plan rate of 0.05 AVX per day. Mining continues to accumulate while your TON wallet remains connected, even when you leave the app. Your accumulated earnings are credited when you return to the app.',
  },
  {
    q: 'What mining plans are available?',
    a: '{mining_plans}',
  },
  {
    q: 'How do mining plans work?',
    a: 'The Mining screen lists every plan with its AVX-per-hour rate, price, and daily return. Plans stay active permanently after activation. You can move to a higher-priced plan when eligible; lower or equal plans cannot be selected after a higher plan is active.',
  },
  {
    q: 'How do I deposit?',
    a: 'Go to Deposit, connect your TON wallet, then select a paid mining plan or choose Custom Amount. Custom deposits must be at least 5 TON. Confirm the TON transaction in your wallet; AUREVIX submits it for automatic on-chain verification and credits it after confirmation.',
  },
  {
    q: 'Which deposit method is supported?',
    a: 'The Deposit screen supports TON deposits through TON Connect. The deposit is sent to AUREVIX on the TON blockchain and checked against the submitted transaction. Your deposit history shows whether each submission is pending, confirmed, or failed.',
  },
  {
    q: 'What happens if my deposit is pending?',
    a: 'A pending deposit means the transaction was submitted but has not completed verification yet. On-chain verification commonly takes a few minutes. Do not submit the same transaction again; its status stays in Deposit History and the balance updates after confirmation.',
  },
  {
    q: 'How does the Swap feature work?',
    a: 'Swap lets you convert between your AVX and TON balances. Open Swap, choose a direction, enter the amount, review the current exchange rate, applicable fee and limits, then confirm your transaction. You can view completed exchanges in Swap History.',
  },
  {
    q: 'How do I withdraw?',
    a: 'Open Withdraw, enter an amount of at least {minimum} TON, and submit your request using your connected TON wallet address. The withdrawal wallet must match your connected wallet. Check the address carefully before submitting. Your request status will appear in Withdrawal History.',
  },
  {
    q: 'Is there a minimum withdrawal amount?',
    a: 'Yes. The minimum withdrawal is {minimum} TON, and you need enough TON balance to cover it. Withdrawals are sent to your connected TON wallet address.',
  },
  {
    q: 'What wallet can I use?',
    a: 'Use a TON-compatible wallet that supports TON Connect, such as Tonkeeper, MyTonWallet, or another compatible wallet. Your connected wallet is used for TON deposits and withdrawal requests.',
  },
  {
    q: 'How do I connect or disconnect my wallet?',
    a: 'Tap Connect TON Wallet on Mining, Deposit, or Withdraw and approve the connection in your wallet. To disconnect, use the Disconnect Wallet button on Deposit or Settings. You can reconnect the wallet later.',
  },
  {
    q: 'How does the referral program work?',
    a: 'Share your referral link from the Friends screen. A person who joins through your link is counted as a referral. When that person makes a verified TON deposit, you receive a 15% TON bonus credited to your TON balance. The bonus applies once for each qualifying deposit, not only the first one. The Friends screen shows total referrals, active referrals, and referral earnings.',
  },
  {
    q: 'What daily rewards are available?',
    a: 'The Daily Rewards screen lets you claim one reward per day and build a streak. The seven-day reward cycle increases from 0.10 AVX to 1.00 AVX. Missing a day resets the streak, and the screen shows when today has already been claimed.',
  },
  {
    q: 'How does Spin & Win work?',
    a: 'You receive one regular spin per day. The wheel selects a prize from the available AVX rewards and credits it to your account. Bonus spins, when available, can be used in addition to the regular daily spin — claim them from the Spin screen when a grant appears, and each bonus spin is marked in Spin History. Spin History shows each result, whether it was a bonus spin, and its credit status.',
  },
  {
    q: 'What are tasks?',
    a: 'Tasks are activities published by AUREVIX, such as joining our official channel @AurevixEarn or completing a social action. Open the Tasks section to view available tasks, follow the provided link when required, and claim the displayed AVX or TON reward. Channel-join tasks are verified automatically, so you must actually join the channel before the reward can be credited. Once completed, a task is marked as completed and cannot be claimed again.',
  },
  {
    q: 'Where can I get help?',
    a: `Open Support from the home screen or Settings. You can send an in-app support message and track its status, or join ${OFFICIAL_CHANNEL} for news and updates. Include your Telegram username and relevant transaction details when asking about an account issue.`,
  },
];

const faqsRu: FaqItem[] = [
  {
    q: 'Что такое AUREVIX?',
    a: 'AUREVIX — это Telegram Mini App, где вы зарабатываете AVX через автоматический майнинг, ежедневные награды, вращения колеса, задания и рефералы. Вы подключаете TON-кошелёк, выбираете тариф, пополняете TON, обмениваете AVX и TON, и запрашиваете вывод TON на подключённый кошелёк.',
  },
  {
    q: 'Как начать зарабатывать?',
    a: 'Откройте AUREVIX через Telegram, подключите TON-кошелёк на экране Майнинг или Пополнение, и майнинг начнётся по вашему активному тарифу. Вы также можете получать ежедневную награду, крутить колесо раз в день, выполнять задания и приглашать друзей по реферальной ссылке.',
  },
  {
    q: 'Как работает автоматический майнинг?',
    a: 'Майнинг работает автоматически, пока ваш TON-кошелёк подключён. Скорость зависит от вашего тарифа; аккаунты без платного тарифа используют бесплатный тариф — 0.05 AVX в день. Майнинг продолжает накапливаться, пока ваш TON-кошелёк остаётся подключённым, даже когда вы покидаете приложение. Накопленный доход зачисляется, когда вы возвращаетесь в приложение.',
  },
  {
    q: 'Какие тарифы майнинга доступны?',
    a: '{mining_plans}',
  },
  {
    q: 'Как работают тарифы майнинга?',
    a: 'На экране Майнинг показаны все тарифы со скоростью AVX/час, ценой и дневной доходностью. Тарифы остаются активными навсегда после активации. Вы можете перейти на более дорогой тариф; более дешёвые или равные тарифы нельзя выбрать после активации более высокого.',
  },
  {
    q: 'Как пополнить счёт?',
    a: 'Перейдите в Пополнение, подключите TON-кошелёк, затем выберите платный тариф или произвольную сумму. Произвольное пополнение — минимум 5 TON. Подтвердите транзакцию TON в кошельке; AUREVIX отправляет её на автоматическую проверку в блокчейне и зачисляет после подтверждения.',
  },
  {
    q: 'Какой способ пополнения поддерживается?',
    a: 'Экран Пополнение поддерживает депозиты TON через TON Connect. Депозит отправляется в AUREVIX в блокчейне TON и сверяется с отправленной транзакцией. История пополнений показывает статус каждой заявки: ожидание, подтверждено или ошибка.',
  },
  {
    q: 'Что значит, если моё пополнение в ожидании?',
    a: 'Пополнение в ожидании означает, что транзакция отправлена, но проверка ещё не завершена. Проверка в блокчейне обычно занимает несколько минут. Не отправляйте ту же транзакцию снова; статус отображается в истории пополнений, а баланс обновится после подтверждения.',
  },
  {
    q: 'Как работает функция обмена?',
    a: 'Обмен позволяет конвертировать средства между вашими балансами AVX и TON. Откройте «Обмен», выберите направление, введите сумму, проверьте актуальный курс обмена, применимую комиссию и лимиты, затем подтвердите операцию. Завершённые обмены отображаются в «Истории обменов».',
  },
  {
    q: 'Как вывести средства?',
    a: 'Откройте Вывод, введите сумму от {minimum} TON и отправьте заявку, используя адрес подключённого TON-кошелька. Адрес вывода должен совпадать с подключённым кошельком. Проверьте адрес перед отправкой. Статус заявки отображается в истории выводов.',
  },
  {
    q: 'Есть ли минимальная сумма вывода?',
    a: 'Да. Минимальный вывод — {minimum} TON, и на вашем балансе TON должно быть достаточно. Выводы отправляются на адрес вашего подключённого TON-кошелька.',
  },
  {
    q: 'Какой кошелёк можно использовать?',
    a: 'Используйте TON-совместимый кошелёк с поддержкой TON Connect, например Tonkeeper, MyTonWallet или другой совместимый кошелёк. Подключённый кошелёк используется для пополнений в TON и заявок на вывод.',
  },
  {
    q: 'Как подключить или отключить кошелёк?',
    a: 'Нажмите «Подключить TON кошелёк» на экране Майнинг, Пополнение или Вывод и подтвердите подключение в кошельке. Для отключения используйте кнопку «Отключить кошелёк» на Пополнении или в Настройках. Вы сможете переподключить кошелёк позже.',
  },
  {
    q: 'Как работает реферальная программа?',
    a: 'Поделитесь реферальной ссылкой с экрана Друзья. Человек, присоединившийся по вашей ссылке, считается рефералом. Когда этот человек делает подтверждённый депозит TON, вы получаете 15% TON-бонус на ваш баланс TON. Бонус начисляется за каждый квалификационный депозит, а не только за первый. На экране Друзья показаны общее количество рефералов, активные рефералы и заработок.',
  },
  {
    q: 'Какие ежедневные награды доступны?',
    a: 'Экран Ежедневные награды позволяет получить одну награду в день и собрать серию. Семидневный цикл наград увеличивается от 0.10 AVX до 1.00 AVX. Пропуск дня сбрасывает серию, а экран показывает, если сегодня награда уже получена.',
  },
  {
    q: 'Как работает колесо удачи?',
    a: 'Вы получаете одно бесплатное вращение в день. Колесо выбирает приз из доступных наград AVX и зачисляет его на ваш аккаунт. Бонусные вращения, если доступны, можно использовать в дополнение к ежедневному — заберите их на экране колеса при появлении, и каждое бонусное вращение отмечается в истории. История вращений показывает каждый результат, было ли оно бонусным, и статус зачисления.',
  },
  {
    q: 'Что такое задания?',
    a: 'Задания — это активности, публикуемые AUREVIX, например подписка на наш официальный канал @AurevixEarn или выполнение социального действия. Откройте раздел «Задания», чтобы посмотреть доступные задания, перейдите по указанной ссылке при необходимости и получите указанную награду в AVX или TON. Задания на вступление в канал проверяются автоматически, поэтому вы должны действительно подписаться на канал, прежде чем награда будет зачислена. После выполнения задание отмечается как выполненное, и получить награду за него повторно нельзя.',
  },
  {
    q: 'Где получить помощь?',
    a: `Откройте Поддержку с главного экрана или из Настроек. Вы можете отправить сообщение в поддержку и отслеживать статус, или присоединиться к ${OFFICIAL_CHANNEL} для новостей. Укажите ваш Telegram-юзернейм и детали транзакции при обращении по вопросам аккаунта.`,
  },
];

const faqsEs: FaqItem[] = [
  {
    q: '¿Qué es AUREVIX?',
    a: 'AUREVIX es una Mini App de Telegram donde ganas AVX mediante minería automática, recompensas diarias, giros, tareas y referidos. Conectas una billetera TON, eliges un plan de minería, depositas TON, intercambias entre AVX y TON, y solicitas retiros de TON a tu billetera conectada.'
  },
  {
    q: '¿Cómo empiezo a ganar?',
    a: 'Abre AUREVIX a través de Telegram, conecta tu billetera TON desde la pantalla de Minería o Depósito, y la minería comienza según tu plan activo. También puedes reclamar la recompensa diaria, girar una vez al día, completar tareas disponibles e invitar amigos con tu enlace de referido.',
  },
  {
    q: '¿Cómo funciona la minería automática?',
    a: 'La minería funciona automáticamente mientras tu billetera TON esté conectada. Tu tasa proviene de tu plan activo; las cuentas sin plan pago usan la tasa del Plan Gratis de 0.05 AVX por día. La minería sigue acumulándose mientras tu billetera TON permanezca conectada, incluso cuando sales de la app. Tus ganancias acumuladas se acreditan cuando regresas a la app.',
  },
  {
    q: '¿Qué planes de minería están disponibles?',
    a: '{mining_plans}',
  },
  {
    q: '¿Cómo funcionan los planes de minería?',
    a: 'La pantalla de Minería lista cada plan con su tasa de AVX/hora, precio y retorno diario. Los planes permanecen activos permanentemente tras la activación. Puedes pasar a un plan de mayor precio cuando seas elegible; no se pueden seleccionar planes inferiores o iguales después de tener uno superior activo.',
  },
  {
    q: '¿Cómo deposito?',
    a: 'Ve a Depósito, conecta tu billetera TON, luego selecciona un plan pago o elige Monto Personalizado. Los depósitos personalizados deben ser de al menos 5 TON. Confirma la transacción TON en tu billetera; AUREVIX la envía para verificación automática on-chain y la acredita tras la confirmación.',
  },
  {
    q: '¿Qué método de depósito es compatible?',
    a: 'La pantalla de Depósito admite depósitos TON a través de TON Connect. El depósito se envía a AUREVIX en la blockchain TON y se verifica contra la transacción enviada. Tu historial de depósitos muestra si cada envío está pendiente, confirmado o fallido.',
  },
  {
    q: '¿Qué pasa si mi depósito está pendiente?',
    a: 'Un depósito pendiente significa que la transacción fue enviada pero aún no completó la verificación. La verificación on-chain suele tomar unos minutos. No envíes la misma transacción otra vez; su estado permanece en el Historial de Depósitos y el saldo se actualiza tras la confirmación.',
  },
  {
    q: '¿Cómo funciona la función de Intercambio?',
    a: 'Intercambio te permite convertir entre tus saldos de AVX y TON. Abre Intercambio, elige una dirección, ingresa el monto, revisa la tasa de cambio actual, la comisión aplicable y los límites, y luego confirma tu transacción. Puedes ver los intercambios completados en el Historial de intercambios.',
  },
  {
    q: '¿Cómo retiro?',
    a: 'Abre Retirar, ingresa un monto de al menos {minimum} TON y envía tu solicitud usando la dirección de tu billetera TON conectada. La billetera de retiro debe coincidir con tu billetera conectada. Verifica la dirección cuidadosamente antes de enviar. El estado de tu solicitud aparecerá en el historial de retiros.'
  },
  {
    q: '¿Hay un monto mínimo de retiro?',
    a: 'Sí. El retiro mínimo es {minimum} TON, y necesitas suficiente saldo de TON para cubrirlo. Los retiros se envían a la dirección de tu billetera TON conectada.',
  },
  {
    q: '¿Qué billetera puedo usar?',
    a: 'Usa una billetera compatible con TON que soporte TON Connect, como Tonkeeper, MyTonWallet u otra billetera compatible. Tu billetera conectada se utiliza para depósitos en TON y solicitudes de retiro.',
  },
  {
    q: '¿Cómo conecto o desconecto mi billetera?',
    a: 'Toca Conectar Billetera TON en Minería, Depósito o Retirar y aprueba la conexión en tu billetera. Para desconectar, usa el botón Desconectar Billetera en Depósito o Ajustes. Puedes reconectar la billetera más tarde.',
  },
  {
    q: '¿Cómo funciona el programa de referidos?',
    a: 'Comparte tu enlace de referido desde la pantalla de Amigos. Una persona que se une a través de tu enlace se cuenta como referido. Cuando esa persona hace un depósito TON verificado, recibes un bono del 15% en TON acreditado a tu saldo de TON. El bono se aplica por cada depósito calificado, no solo el primero. La pantalla de Amigos muestra el total de referidos, referidos activos y ganancias.',
  },
  {
    q: '¿Qué recompensas diarias están disponibles?',
    a: 'La pantalla de Recompensas Diarias te permite reclamar una recompensa por día y construir una racha. El ciclo de recompensas de siete días aumenta de 0.10 AVX a 1.00 AVX. Perder un día reinicia la racha, y la pantalla muestra cuando ya se reclamó la de hoy.',
  },
  {
    q: '¿Cómo funciona el Giro de la Suerte?',
    a: 'Recibes un giro regular por día. La rueda selecciona un premio de las recompensas AVX disponibles y lo acredita a tu cuenta. Giros bonus, cuando están disponibles, se pueden usar además del giro diario regular — reclámalos desde la pantalla del giro cuando aparezca una asignación, y cada giro bonus se marca en el Historial de Giros. El Historial de Giros muestra cada resultado, si fue un giro bonus, y su estado de acreditación.',
  },
  {
    q: '¿Qué son las tareas?',
    a: 'Las tareas son actividades publicadas por AUREVIX, como unirte a nuestro canal oficial @AurevixEarn o completar una acción social. Abre la sección Tareas para ver las tareas disponibles, sigue el enlace proporcionado cuando sea necesario y reclama la recompensa en AVX o TON mostrada. Las tareas de unión a canal se verifican automáticamente, por lo que debes unirte realmente al canal antes de que se pueda acreditar la recompensa. Una vez completada, la tarea se marca como completada y no se puede volver a reclamar.',
  },
  {
    q: '¿Dónde puedo obtener ayuda?',
    a: `Abre Soporte desde la pantalla de inicio o Ajustes. Puedes enviar un mensaje de soporte dentro de la app y rastrear su estado, o unirte a ${OFFICIAL_CHANNEL} para noticias y actualizaciones. Incluye tu nombre de usuario de Telegram y detalles de transacciones relevantes al consultar sobre un problema de cuenta.`,
  },
];

export const faqTranslations: Record<LangCode, FaqItem[]> = {
  en: faqsEn,
  ru: faqsRu,
  es: faqsEs,
  hi: faqsHi,
  id: faqsId,
  'pt-BR': faqsPtBR,
  fr: faqsFr,
  vi: faqsVi,
  de: faqsDe,
  uk: faqsUk,
  tr: faqsTr,
  bn: faqsBn,
};

export const translations: Record<LangCode, Translations> = {
  en,
  ru,
  es,
  hi,
  id,
  'pt-BR': ptBR,
  fr,
  vi,
  de,
  uk,
  tr,
  bn,
};

export function resolveSupportedLang(code?: string | null): LangCode | null {
  if (!code) return null;
  const trimmed = code.trim();
  if (!trimmed) return null;

  const lower = trimmed.toLowerCase();
  if (lower === 'pt-br' || lower === 'pt_br' || lower === 'pt' || lower.startsWith('pt-')) {
    return 'pt-BR';
  }

  const base = lower.split(/[-_]/)[0];
  if (base in translations) {
    return base as LangCode;
  }
  return null;
}
