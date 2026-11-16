export type LangCode = 'en' | 'ru' | 'ar' | 'es';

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
  tx_already_submitted: string;
  tx_cancelled: string;
  tx_failed: string;
  enter_amount: string;
  min_custom_deposit: string;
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
  // Tasks
  tasks_title: string;
  completed: string;
  claim: string;
  tasks_completed: string;
  available: string;
  tasks_desc: string;
  loading_tasks: string;
  requires_deposit: string;
  requires_referrals: string;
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
  swap_price_error: string;
  free_user_withdraw_blocked: string;
  rewards_history: string;
  rewards_latest_claims: string;
  rewards_no_history: string;
  rewards_daily_reward: string;
  rewards_loading: string;
  rewards_load_more: string;
};

export const languages: { code: LangCode; label: string; nativeLabel: string; flag: string; rtl: boolean }[] = [
  { code: 'en', label: 'English', nativeLabel: 'English', flag: '🇬🇧', rtl: false },
  { code: 'ru', label: 'Russian', nativeLabel: 'Русский', flag: '🇷🇺', rtl: false },
  { code: 'ar', label: 'Arabic', nativeLabel: 'العربية', flag: '🇸🇦', rtl: true },
  { code: 'es', label: 'Spanish', nativeLabel: 'Español', flag: '🇪🇸', rtl: false },
];

const en: Translations = {
  loading: 'Loading Mintrix...',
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
  mnx_per_hour: 'MNX/Hour',
  plan: 'Plan',
  mining_plans: 'Mining Plans',
  upgrade_faster: 'Upgrade to mine faster',
  active: 'Active',
  locked: 'Locked',
  free: 'Free',
  mining_desc: 'Mining runs automatically based on your plan\'s rate. Upgrade your plan to increase your mining speed and daily ROI.',
  connect_wallet: 'Connect Your Wallet',
  connect_wallet_desc: 'You need to connect your TON wallet before you can start mining. This links your on-chain identity to your Mintrix account.',
  connect_ton_wallet: 'Connect TON Wallet',
  activated_plan: 'Activated {plan}!',
  failed_activate: 'Failed to activate plan',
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
  join_channel: 'Join @MintrixOfficial',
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
  tx_already_submitted: 'This transaction was already submitted.',
  tx_cancelled: 'Transaction cancelled or failed. Please try again.',
  tx_failed: 'Transaction failed. Please try again.',
  enter_amount: 'Enter an amount',
  min_custom_deposit: 'Minimum custom deposit is {amount} TON',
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
  wd_err_telegram: 'Open Mintrix in Telegram to request a withdrawal.',
  wd_err_identity: 'We could not verify your Telegram session. Reopen Mintrix and try again.',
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
  share_text: 'Join Mintrix and start earning MNX! Use my referral link: {link}',
  tasks_title: 'Tasks',
  completed: 'Completed',
  claim: 'Claim',
  tasks_completed: 'Tasks Completed',
  available: 'Available',
  tasks_desc: 'Complete tasks to earn MNX rewards',
  loading_tasks: 'Loading tasks...',
  requires_deposit: 'Requires a verified deposit',
  requires_referrals: 'Requires {count} referrals with verified deposits',
  verifying: 'Verifying',
  join_verify: 'Join & Verify',
  verify: 'Verify',
  return_to_app_verify: 'Join the channel, return here, then tap Verify.',
  go: 'Go',
  not_joined: 'You have not joined the channel yet. Please join and try again.',
  verification_failed: 'Verification failed. Please try again.',
  telegram_required: 'Open this app inside Telegram to verify channel membership.',
  failed_complete: 'Failed to complete task',
  earned_mnx: '+{amount} MNX earned!',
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
  won_mnx: 'You have won {amount} MNX!',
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
  rewards_increase: 'Rewards increase from 0.10 to 1.00 MNX',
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
  swap_title: 'Swap MNX \u2194 TON',
  swap_mnx_ton: 'Swap',
  swap_direction: 'Direction',
  swap_from: 'From',
  swap_to: 'To',
  swap_rate: 'Exchange Rate',
  swap_fee: 'Fee',
  swap_receive: 'You Receive',
  swap_execute: 'Swap Now',
  swap_insufficient: 'Insufficient MNX balance',
  swap_insufficient_ton: 'Insufficient TON balance',
  swap_success: 'Swap Completed!',
  swap_failed: 'Swap failed. Please try again.',
  swap_history: 'Swap History',
  swap_no_history: 'No swaps yet',
  swap_mnx_to_ton: 'MNX \u2192 TON',
  swap_ton_to_mnx: 'TON \u2192 MNX',
  swap_confirm: 'Confirm Swap',
  swap_confirm_desc: 'You are swapping {amount} {from_token} for {receive} {to_token}. Fee: {fee} MNX',
  swap_switch: 'Switch Direction',
  swap_amount: 'Amount',
  swap_estimated: 'Estimated',
  swap_you_receive: 'You Receive',
  ton_market_price: 'TON Market Price',
  mnx_exchange_rate: 'MNX Exchange Rate',
  ton_balance: 'TON Balance',
  swap_max: 'Max ({amount})',
  swap_header_title: 'Swap',
  swap_header_subtitle: 'Convert your MNX and TON balances',
  swap_ton_balance: 'TON balance',
  swap_mnx_balance: 'MNX balance',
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
  swap_price_error: 'Live TON market price is unavailable. Please try again.',
  free_user_withdraw_blocked: 'Deposit required to unlock withdrawals. Make your first deposit to withdraw TON.',
  rewards_history: 'Rewards History',
  rewards_latest_claims: 'Latest claims',
  rewards_no_history: 'No daily rewards claimed yet.',
  rewards_daily_reward: 'Daily Reward',
  rewards_loading: 'Loading...',
  rewards_load_more: 'Load more',
};

const ru: Translations = {
  loading: 'Загрузка Mintrix...',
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
  faq: 'FAQ',
  support: 'Поддержка',
  auto_mining: 'Автомайнинг',
  mining_runs_247: 'Майнинг работает автоматически 24/7',
  total_mined: 'Всего добыто',
  mnx_per_hour: 'MNX/Час',
  plan: 'Тариф',
  mining_plans: 'Тарифы майнинга',
  upgrade_faster: 'Обновитесь для ускорения',
  active: 'Активен',
  locked: 'Заблокировано',
  free: 'Бесплатно',
  mining_desc: 'Майнинг работает автоматически по ставке вашего тарифа. Обновитесь для увеличения скорости и дневного дохода.',
  connect_wallet: 'Подключите кошелёк',
  connect_wallet_desc: 'Подключите TON-кошелёк для начала майнинга. Это привяжет вашу on-chain идентичность к аккаунту Mintrix.',
  connect_ton_wallet: 'Подключить TON кошелёк',
  activated_plan: 'Активирован {plan}!',
  failed_activate: 'Не удалось активировать тариф',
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
  join_channel: 'Подписаться на @MintrixOfficial',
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
  tx_already_submitted: 'Эта транзакция уже была отправлена.',
  tx_cancelled: 'Транзакция отменена или не удалась. Попробуйте снова.',
  tx_failed: 'Транзакция не удалась. Попробуйте снова.',
  enter_amount: 'Введите сумму',
  min_custom_deposit: 'Минимальный депозит: {amount} TON',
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
  wd_err_telegram: 'Откройте Mintrix в Telegram, чтобы запросить вывод.',
  wd_err_identity: 'Не удалось подтвердить сессию Telegram. Откройте Mintrix заново и попробуйте снова.',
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
  share_text: 'Присоединяйтесь к Mintrix и начните зарабатывать MNX! Моя реферальная ссылка: {link}',
  tasks_title: 'Задачи',
  completed: 'Выполнено',
  claim: 'Получить',
  tasks_completed: 'Заданий выполнено',
  available: 'Доступно',
  tasks_desc: 'Выполняйте задания для получения MNX',
  loading_tasks: 'Загрузка заданий...',
  requires_deposit: 'Требуется подтверждённый депозит',
  requires_referrals: 'Требуется {count} рефералов с депозитами',
  verifying: 'Проверка',
  join_verify: 'Вступить и проверить',
  verify: 'Проверить',
  return_to_app_verify: 'Вступите в канал, вернитесь сюда и нажмите «Проверить».',
  go: 'Перейти',
  not_joined: 'Вы ещё не вступили в канал. Вступите и попробуйте снова.',
  verification_failed: 'Проверка не удалась. Попробуйте снова.',
  telegram_required: 'Откройте приложение в Telegram, чтобы подтвердить подписку на канал.',
  failed_complete: 'Не удалось выполнить задание',
  earned_mnx: '+{amount} MNX получено!',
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
  won_mnx: 'Вы выиграли {amount} MNX!',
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
  rewards_increase: 'Награды растут от 0.10 до 1.00 MNX',
  miss_day_reset: 'Пропустите день — серия обнулится',
  cycle_repeats: 'Цикл повторяется каждые 7 дней',
  failed_claim: 'Не удалось получить награду',
  faq_title: 'FAQ',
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
  swap_title: 'Обмен MNX \u2194 TON',
  swap_mnx_ton: 'Обмен',
  swap_direction: 'Направление',
  swap_from: 'Из',
  swap_to: 'В',
  swap_rate: 'Курс обмена',
  swap_fee: 'Комиссия',
  swap_receive: 'Вы получаете',
  swap_execute: 'Обменять',
  swap_insufficient: 'Недостаточно MNX',
  swap_insufficient_ton: 'Недостаточно TON',
  swap_success: 'Обмен завершён!',
  swap_failed: 'Ошибка обмена. Попробуйте снова.',
  swap_history: 'История обменов',
  swap_no_history: 'Обменов пока нет',
  swap_mnx_to_ton: 'MNX \u2192 TON',
  swap_ton_to_mnx: 'TON \u2192 MNX',
  swap_confirm: 'Подтвердить обмен',
  swap_confirm_desc: 'Вы меняете {amount} {from_token} на {receive} {to_token}. Комиссия: {fee} MNX',
  swap_switch: 'Сменить направление',
  swap_amount: 'Сумма',
  swap_estimated: 'Ориентировочно',
  swap_you_receive: 'Вы получаете',
  ton_market_price: 'Рыночная цена TON',
  mnx_exchange_rate: 'Курс MNX',
  ton_balance: 'Баланс TON',
  swap_max: 'Макс ({amount})',
  swap_header_title: 'Обмен',
  swap_header_subtitle: 'Конвертируйте балансы MNX и TON',
  swap_ton_balance: 'Баланс TON',
  swap_mnx_balance: 'Баланс MNX',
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
  swap_price_error: 'Рыночная цена TON недоступна. Попробуйте снова.',
  free_user_withdraw_blocked: 'Для вывода требуется депозит. Сделайте первый депозит для вывода TON.',
  rewards_history: 'История наград',
  rewards_latest_claims: 'Последние получения',
  rewards_no_history: 'Ежедневные награды ещё не получены.',
  rewards_daily_reward: 'Ежедневная награда',
  rewards_loading: 'Загрузка...',
  rewards_load_more: 'Загрузить ещё',
};

const ar: Translations = {
  loading: 'جارٍ تحميل Mintrix...',
  back: 'رجوع',
  done: 'تم',
  cancel: 'إلغاء',
  close: 'إغلاق',
  yes: 'نعم',
  no: 'لا',
  on: 'تشغيل',
  off: 'إيقاف',
  loading_dots: 'جارٍ التحميل...',
  confirm: 'تأكيد',
  nav_home: 'الرئيسية',
  nav_mine: 'تعدين',
  nav_earn: 'أرباح',
  nav_tasks: 'مهام',
  nav_friends: 'أصدقاء',
  total_balance: 'الرصيد الإجمالي',
  auto_mining_at: 'تعدين تلقائي بمعدل',
  deposit: 'إيداع',
  withdraw: 'سحب',
  mined: 'المُعدَّن',
  streak: 'سلسلة',
  status_paid: 'مدفوع',
  status_free: 'مجاني',
  paid_member: 'عضو مدفوع',
  free_member: 'عضو مجاني',
  membership: 'حالة العضوية',
  membership_status: 'حالة العضوية',
  quick_actions: 'إجراءات سريعة',
  recent_activity: 'النشاط الأخير',
  view_all: 'عرض الكل',
  no_transactions: 'لا توجد معاملات بعد',
  start_mining: 'ابدأ التعدين لكسب المكافآت!',
  faq: 'الأسئلة الشائعة',
  support: 'الدعم',
  auto_mining: 'تعدين تلقائي',
  mining_runs_247: 'يعمل التعدين تلقائياً على مدار الساعة',
  total_mined: 'إجمالي المُعدَّن',
  mnx_per_hour: 'MNX/ساعة',
  plan: 'الخطة',
  mining_plans: 'خطط التعدين',
  upgrade_faster: 'ترقية لتعدين أسرع',
  active: 'نشط',
  locked: 'مقفل',
  free: 'مجاني',
  mining_desc: 'يعمل التعدين تلقائياً وفق معدل خطتك. قم بالترقية لزيادة سرعة التعدين وعائدك اليومي.',
  connect_wallet: 'ربط محفظتك',
  connect_wallet_desc: 'يجب ربط محفظة TON قبل بدء التعدين. يربط هذا هويتك على السلسلة بحساب Mintrix.',
  connect_ton_wallet: 'ربط محفظة TON',
  activated_plan: 'تم تفعيل {plan}!',
  failed_activate: 'فشل في تفعيل الخطة',
  settings: 'الإعدادات',
  account: 'الحساب',
  username: 'اسم المستخدم',
  balance: 'الرصيد',
  referral_code: 'رمز الإحالة',
  preferences: 'التفضيلات',
  notifications: 'الإشعارات',
  notifications_desc: 'آخر أخبار المكافآت ونشاط الحساب',
  mark_all_read: 'تحديد الكل كمقروء',
  no_notifications: 'لا توجد إشعارات بعد',
  notifications_load_error: 'تعذر تحميل الإشعارات.',
  try_again: 'حاول مرة أخرى',
  sound_effects: 'المؤثرات الصوتية',
  dark_mode: 'الوضع الداكن',
  language: 'اللغة',
  contact_support: 'تواصل مع الدعم',
  wallet_connected: 'محفظة TON متصلة',
  disconnect_wallet: 'فصل المحفظة',
  member_since: 'عضو منذ',
  version: 'الإصدار',
  appearance: 'المظهر',
  light_mode: 'الوضع الفاتح',
  system_default: 'افتراضي النظام',
  join_channel: 'انضم إلى @MintrixOfficial',
  not_set: 'غير محدد',
  deposit_title: 'إيداع',
  current_balance: 'الرصيد الحالي',
  mining_at: 'معدل التعدين',
  wallet_connected_label: 'المحفظة متصلة',
  disconnect: 'فصل المحفظة',
  mining_plans_tab: 'خطط التعدين',
  custom_amount_tab: 'مبلغ مخصص',
  daily_roi: 'يومياً',
  status: 'الحالة',
  connect_wallet_deposit: 'اربط محفظة TON للإيداع',
  deposit_confirmed: 'تم تأكيد الإيداع!',
  deposit_confirmed_desc: 'تم التحقق من إيداعك {amount} TON على السلسلة وإضافته إلى رصيدك.',
  plan_now_active: 'خطة {plan} نشطة الآن.',
  deposit_pending: 'إيداع قيد الانتظار',
  deposit_pending_desc: 'تم إرسال معاملتك. نتحقق منها على البلوكتشين — عادة يستغرق ذلك 1-3 دقائق...',
  ok_wait: 'حسناً، سأنتظر',
  amount: 'المبلغ',
  network: 'الشبكة',
  ton_blockchain: 'TON Blockchain',
  verification: 'التحقق',
  on_chain_auto: 'على السلسلة (تلقائي)',
  sending_transaction: 'جارٍ إرسال المعاملة...',
  connect_wallet_first: 'اربط المحفظة أولاً',
  select_amount: 'اختر المبلغ',
  deposits_verified_auto: 'يتم التحقق من الإيداعات تلقائياً على بلوكتشين TON.',
  deposit_history: 'سجل الإيداعات',
  minimum_deposit: 'الحد الأدنى للإيداع: {amount} TON',
  confirmed: 'مؤكد',
  failed: 'فشل',
  pending: 'قيد الانتظار',
  tx_already_submitted: 'تم إرسال هذه المعاملة بالفعل.',
  tx_cancelled: 'تم إلغاء المعاملة أو فشلت. حاول مرة أخرى.',
  tx_failed: 'فشلت المعاملة. حاول مرة أخرى.',
  enter_amount: 'أدخل مبلغاً',
  min_custom_deposit: 'الحد الأدنى للإيداع المخصص هو {amount} TON',
  withdraw_title: 'سحب',
  withdrawable_balance: 'الرصيد القابل للسحب',
  withdrawable_earnings: 'الأرباح القابلة للسحب',
  your_wallet: 'عنوان محفظتك',
  request_withdrawal: 'طلب سحب',
  withdrawal_history: 'سجل السحوبات',
  withdrawal_no_history: 'لا توجد طلبات سحب بعد',
  enter_ton_address: 'أدخل عنوان محفظة TON',
  invalid_ton_address: 'عنوان TON غير صالح. أدخل عنواناً صحيحاً.',
  min_withdrawal: 'الحد الأدنى للسحب هو {amount} TON',
  min_withdrawal_unavailable: 'الحد الأدنى للسحب غير متاح حالياً. حاول مرة أخرى بعد قليل.',
  deposit_required_withdraw: 'مطلوب إيداع لفتح السحب. قم بأول إيداع لسحب TON.',
  exceeds_withdrawable: 'المبلغ يتجاوز رصيد TON الخاص بك',
  wd_err_amount_invalid: 'أدخل مبلغاً أكبر من صفر.',
  wd_err_wallet_mismatch: 'يجب أن يطابق عنوان السحب المحفظة المتصلة.',
  wd_err_daily_limit: 'يمكنك إرسال طلب سحب واحد في اليوم. حاول مجدداً غداً.',
  wd_err_telegram: 'افتح Mintrix في Telegram لطلب السحب.',
  wd_err_identity: 'تعذر التحقق من جلسة Telegram. أعد فتح Mintrix وحاول مرة أخرى.',
  wd_err_unavailable: 'السحب غير متاح مؤقتاً. حاول مرة أخرى بعد قليل.',
  wd_err_failed: 'تعذر إكمال السحب. حاول مرة أخرى.',
  wd_err_unconfirmed: 'تعذر تأكيد طلبك. تحقق من سجل السحب قبل المحاولة مرة أخرى.',
  wd_err_history: 'تعذر تحميل سجل السحب. ستتم إعادة المحاولة تلقائياً.',
  withdrawal_requested: 'تم طلب السحب!',
  withdrawal_requested_desc: 'تم إرسال طلب سحب بقيمة {amount} TON وهو قيد المراجعة.',
  withdrawal_requested_desc_timing: 'طلب السحب بقيمة {amount} TON قيد المراجعة.',
  confirm_withdrawal: 'تأكيد السحب',
  address: 'العنوان',
  processing: 'المعالجة',
  manual_24h: 'قيد المراجعة',
  withdraw_max: 'سحب الكل ({amount})',
  withdraw_max_ton: 'سحب الكل ({amount})',
  ton_wallet_address: 'عنوان محفظة TON',
  processing_dots: 'جارٍ المعالجة...',
  withdrawals_manual_note: 'تحقق من عنوان محفظتك بعناية.',
  withdrawal_timing_note: 'طلب السحب قيد المراجعة.',
  approved: 'موافق عليه',
  paid: 'مدفوع',
  rejected: 'مرفوض',
  earnings_title: 'الأرباح',
  total_mined_label: 'إجمالي المُعدَّن',
  total_deposited: 'إجمالي الإيداعات',
  total_withdrawn: 'إجمالي المسحوبات',
  all_transactions: 'جميع المعاملات',
  total_earned: 'إجمالي الأرباح',
  withdrawn: 'مسحوب',
  loading_transactions: 'جارٍ تحميل المعاملات...',
  failed_load: 'فشل تحميل المعاملات',
  no_transactions_found: 'لم يتم العثور على معاملات',
  referrals_title: 'الإحالات',
  your_referral_link: 'رابط الإحالة الخاص بك',
  copy_link: 'نسخ الرابط',
  active_referrals: 'نشط',
  total_referrals: 'الإجمالي',
  referral_earnings: 'الأرباح',
  invite_friend: 'دعوة صديق',
  invite_friends_desc: 'ادعُ أصدقاءك واربح 15% من كل إيداع يقومون به',
  deposit_bonus: '15% مكافأة الإيداع',
  bonus_desc: 'عندما يودع أصدقاؤك، تربح 15% من مبلغ إيداعهم — يُضاف تلقائياً إلى رصيدك.',
  copied: 'تم النسخ!',
  copy: 'نسخ',
  share: 'مشاركة',
  your_code: 'رمزك',
  invited_friends: 'الأصدقاء المدعوون',
  no_referrals: 'لا توجد إحالات بعد',
  share_to_earn: 'شارك رابطك لبدء الأرباح!',
  anonymous: 'مجهول',
  inactive: 'غير نشط',
  bonus: '+مكافأة',
  share_text: 'انضم إلى Mintrix وابدأ بكسب MNX! استخدم رابط الإحالة الخاص بي: {link}',
  tasks_title: 'المهام',
  completed: 'مكتمل',
  claim: 'استلام',
  tasks_completed: 'المهام المكتملة',
  available: 'متاح',
  tasks_desc: 'أكمل المهام لكسب مكافآت MNX',
  loading_tasks: 'جارٍ تحميل المهام...',
  requires_deposit: 'يتطلب إيداعاً موثقاً',
  requires_referrals: 'يتطلب {count} إحالات بإيداعات موثقة',
  verifying: 'جارٍ التحقق',
  join_verify: 'انضم وتحقق',
  verify: 'تحقق',
  return_to_app_verify: 'انضم إلى القناة، ثم عد إلى هنا واضغط تحقق.',
  go: 'اذهب',
  not_joined: 'لم تنضم إلى القناة بعد. انضم وحاول مرة أخرى.',
  verification_failed: 'فشل التحقق. حاول مرة أخرى.',
  telegram_required: 'افتح التطبيق داخل Telegram للتحقق من عضوية القناة.',
  failed_complete: 'فشل في إكمال المهمة',
  earned_mnx: '+{amount} MNX تم ربحها!',
  spin_title: 'عجلة الحظ',
  spins_remaining: 'لفات متبقية',
  spin_now: 'الدوران الآن',
  spin_history: 'سجل الدوران',
  one_free_spin: 'لفة مجانية كل يوم',
  total_spins: 'إجمالي اللفات:',
  bonus_spins: 'لفات إضافية:',
  bonus_spin: 'إضافي',
  spin_label: 'دوران',
  congratulations: 'تهانينا!',
  won_mnx: 'لقد ربحت {amount} MNX!',
  spinning: 'جارٍ الدوران...',
  come_back_tomorrow: 'عُد غداً',
  spin_now_bonus: 'دوران الآن ({count} إضافية)',
  claim_bonus: 'استلام المكافأة',
  claim_deadline_remaining: 'استلم خلال {time}',
  bonus_claimed_success: 'تم استلام {count} دورات إضافية!',
  bonus_expired: 'انتهت صلاحية هذه المكافأة.',
  bonus_expires_in: 'تنتهي خلال {time}',
  bonus_no_claims_available: 'لا توجد دورات إضافية للاستلام الآن.',
  claiming_bonus: 'جاري الاستلام...',
  possible_prizes: 'الجوائز المحتملة',
  latest_spins: 'أحدث اللفات',
  loading_history: 'جارٍ تحميل السجل...',
  no_spin_history: 'لا يوجد سجل. أدر العجلة للبدء!',
  credited: 'تم الإضافة',
  load_more: 'تحميل المزيد',
  failed_spin: 'فشل الدوران',
  daily_reward: 'المكافأة اليومية',
  claim_daily: 'استلام المكافأة اليومية',
  streak_bonus: 'مكافأة السلسلة',
  daily_rewards: 'المكافآت اليومية',
  login_every_day: 'سجّل الدخول كل يوم لزيادة سلسلتك',
  day_streak: 'يوم متتالٍ',
  claimed_today: 'تم الاستلام اليوم',
  claiming: 'جارٍ الاستلام...',
  reward_claimed: 'تم استلام مكافأة اليوم {day}!',
  how_it_works: 'كيف يعمل',
  claim_build_streak: 'استلم كل يوم لبناء سلسلتك',
  rewards_increase: 'تزداد المكافآت من 0.10 إلى 1.00 MNX',
  miss_day_reset: 'افقد يوماً وتُعاد سلسلتك',
  cycle_repeats: 'تتكرر الدورة كل 7 أيام',
  failed_claim: 'فشل الاستلام',
  faq_title: 'الأسئلة الشائعة',
  support_title: 'الدعم الفني',
  send_message: 'إرسال رسالة',
  official_channel: 'القناة الرسمية',
  support_team: 'فريق الدعم',
  email_support: 'دعم البريد الإلكتروني',
  send_a_message: 'إرسال رسالة',
  subject_optional: 'الموضوع (اختياري)',
  describe_issue: 'صف مشكلتك...',
  message_sent: 'تم إرسال الرسالة! سيرد فريقنا عبر Telegram.',
  sending: 'جارٍ الإرسال...',
  support_response_time: 'يرد فريق الدعم عادةً خلال 24 ساعة. تُرسل الردود إلى محادثتك في Telegram.',
  your_messages: 'رسائلك',
  support_reply: 'رد الدعم',
  status_waiting: 'قيد الانتظار',
  status_answered: 'تم الرد',
  status_closed: 'مغلق',
  confirm_send: 'تأكيد الإرسال',
  confirm_send_desc: 'هل أنت متأكد أنك تريد إرسال هذه الرسالة إلى الدعم؟',
  select_language: 'اختر اللغة',
  select_theme: 'اختر المظهر',
  wallet_in_use: 'هذه المحفظة مربوطة بحساب آخر. جرّب محفظة مختلفة.',
  connect_wallet_to_mine: 'اربط محفظة TON لبدء التعدين',
  reconnect_wallet: 'إعادة ربط المحفظة',
  reconnect_wallet_desc: 'محفظتك مرتبطة بهذا الحساب ولكن جلسة TON استُخدمت بواسطة حساب آخر على هذا الجهاز. أعد الربط لإرسال المعاملات.',
  // Swap
  swap_title: 'تبديل MNX \u2194 TON',
  swap_mnx_ton: 'تبديل',
  swap_direction: 'الاتجاه',
  swap_from: 'من',
  swap_to: 'إلى',
  swap_rate: 'سعر الصرف',
  swap_fee: 'الرسوم',
  swap_receive: 'ستحصل على',
  swap_execute: 'تبديل الآن',
  swap_insufficient: 'رصيد MNX غير كافٍ',
  swap_insufficient_ton: 'رصيد TON غير كافٍ',
  swap_success: 'تم التبديل بنجاح!',
  swap_failed: 'فشل التبديل. حاول مرة أخرى.',
  swap_history: 'سجل التبديلات',
  swap_no_history: 'لا توجد تبديلات بعد',
  swap_mnx_to_ton: 'MNX \u2192 TON',
  swap_ton_to_mnx: 'TON \u2192 MNX',
  swap_confirm: 'تأكيد التبديل',
  swap_confirm_desc: 'أنت تبدل {amount} {from_token} مقابل {receive} {to_token}. الرسوم: {fee} MNX',
  swap_switch: 'تغيير الاتجاه',
  swap_amount: 'المبلغ',
  swap_estimated: 'تقديري',
  swap_you_receive: 'ستحصل على',
  ton_market_price: 'سعر TON السوقي',
  mnx_exchange_rate: 'سعر صرف MNX',
  ton_balance: 'رصيد TON',
  swap_max: 'الحد الأقصى ({amount})',
  swap_header_title: 'تبديل',
  swap_header_subtitle: 'حوّل بين أرصدة MNX وTON',
  swap_ton_balance: 'رصيد TON',
  swap_mnx_balance: 'رصيد MNX',
  swap_you_pay: 'تدفع',
  swap_available: 'متاح: {amount} {token}',
  swap_max_btn: 'الحد الأقصى',
  swap_exchange_rate: 'سعر الصرف',
  swap_swap_fee: 'رسوم التبديل',
  swap_you_will_receive: 'ستحصل على',
  swap_you_will_pay: 'ستدفع (الإجمالي)',
  swap_total_debited: 'إجمالي المخصوم',
  swap_review: 'مراجعة التبديل',
  swap_status_completed: 'مكتمل',
  swap_status_failed: 'فشل',
  swap_loading_rate: 'جارٍ تحميل السعر…',
  swap_loading: 'جارٍ التحميل…',
  swap_min_error: 'الحد الأدنى للتبديل هو {amount} {token}.',
  swap_price_error: 'سعر TON السوقي غير متاح. حاول مرة أخرى.',
  free_user_withdraw_blocked: 'مطلوب إيداع لفتح السحب. قم بأول إيداع لسحب TON.',
  rewards_history: 'سجل المكافآت',
  rewards_latest_claims: 'أحدث الاستلامات',
  rewards_no_history: 'لم تُستلم مكافآت يومية بعد.',
  rewards_daily_reward: 'المكافأة اليومية',
  rewards_loading: 'جارٍ التحميل...',
  rewards_load_more: 'تحميل المزيد',
};

const es: Translations = {
  loading: 'Cargando Mintrix...',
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
  faq: 'FAQ',
  support: 'Soporte',
  auto_mining: 'Minería Automática',
  mining_runs_247: 'La minería funciona automáticamente 24/7',
  total_mined: 'Total Minado',
  mnx_per_hour: 'MNX/Hora',
  plan: 'Plan',
  mining_plans: 'Planes de Minería',
  upgrade_faster: 'Mejora para minar más rápido',
  active: 'Activo',
  locked: 'Bloqueado',
  free: 'Gratis',
  mining_desc: 'La minería funciona automáticamente según la tasa de tu plan. Mejora tu plan para aumentar tu velocidad y ROI diario.',
  connect_wallet: 'Conecta Tu Billetera',
  connect_wallet_desc: 'Debes conectar tu billetera TON antes de empezar a minar. Esto vincula tu identidad on-chain a tu cuenta Mintrix.',
  connect_ton_wallet: 'Conectar Billetera TON',
  activated_plan: '¡{plan} activado!',
  failed_activate: 'Error al activar el plan',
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
  join_channel: 'Unirse a @MintrixOfficial',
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
  tx_already_submitted: 'Esta transacción ya fue enviada.',
  tx_cancelled: 'Transacción cancelada o fallida. Inténtalo de nuevo.',
  tx_failed: 'Transacción fallida. Inténtalo de nuevo.',
  enter_amount: 'Ingresa un monto',
  min_custom_deposit: 'El depósito mínimo personalizado es {amount} TON',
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
  wd_err_telegram: 'Abre Mintrix en Telegram para solicitar un retiro.',
  wd_err_identity: 'No pudimos verificar tu sesión de Telegram. Vuelve a abrir Mintrix e inténtalo de nuevo.',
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
  share_text: '¡Únete a Mintrix y empieza a ganar MNX! Usa mi enlace de referido: {link}',
  tasks_title: 'Tareas',
  completed: 'Completado',
  claim: 'Reclamar',
  tasks_completed: 'Tareas Completadas',
  available: 'Disponible',
  tasks_desc: 'Completa tareas para ganar recompensas MNX',
  loading_tasks: 'Cargando tareas...',
  requires_deposit: 'Requiere un depósito verificado',
  requires_referrals: 'Requiere {count} referidos con depósitos verificados',
  verifying: 'Verificando',
  join_verify: 'Unirse y Verificar',
  verify: 'Verificar',
  return_to_app_verify: 'Únete al canal, vuelve aquí y pulsa Verificar.',
  go: 'Ir',
  not_joined: 'Aún no te has unido al canal. Únete e inténtalo de nuevo.',
  verification_failed: 'Verificación fallida. Inténtalo de nuevo.',
  telegram_required: 'Abre esta aplicación dentro de Telegram para verificar la membresía del canal.',
  failed_complete: 'Error al completar la tarea',
  earned_mnx: '¡+{amount} MNX ganados!',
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
  won_mnx: '¡Has ganado {amount} MNX!',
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
  rewards_increase: 'Las recompensas aumentan de 0.10 a 1.00 MNX',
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
  swap_title: 'Intercambiar MNX \u2194 TON',
  swap_mnx_ton: 'Intercambiar',
  swap_direction: 'Dirección',
  swap_from: 'Desde',
  swap_to: 'Hacia',
  swap_rate: 'Tasa de cambio',
  swap_fee: 'Comisión',
  swap_receive: 'Recibes',
  swap_execute: 'Intercambiar Ahora',
  swap_insufficient: 'Saldo MNX insuficiente',
  swap_insufficient_ton: 'Saldo TON insuficiente',
  swap_success: '¡Intercambio completado!',
  swap_failed: 'Error en el intercambio. Inténtalo de nuevo.',
  swap_history: 'Historial de intercambios',
  swap_no_history: 'Sin intercambios aún',
  swap_mnx_to_ton: 'MNX \u2192 TON',
  swap_ton_to_mnx: 'TON \u2192 MNX',
  swap_confirm: 'Confirmar Intercambio',
  swap_confirm_desc: 'Estás intercambiando {amount} {from_token} por {receive} {to_token}. Comisión: {fee} MNX',
  swap_switch: 'Cambiar dirección',
  swap_amount: 'Monto',
  swap_estimated: 'Estimado',
  swap_you_receive: 'Recibes',
  ton_market_price: 'Precio de mercado TON',
  mnx_exchange_rate: 'Tasa de cambio MNX',
  ton_balance: 'Saldo TON',
  swap_max: 'Máx ({amount})',
  swap_header_title: 'Intercambiar',
  swap_header_subtitle: 'Convierte tus saldos de MNX y TON',
  swap_ton_balance: 'Saldo TON',
  swap_mnx_balance: 'Saldo MNX',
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
  swap_price_error: 'El precio de mercado de TON no está disponible. Inténtalo de nuevo.',
  free_user_withdraw_blocked: 'Se requiere un depósito para desbloquear los retiros. Haz tu primer depósito para retirar TON.',
  rewards_history: 'Historial de recompensas',
  rewards_latest_claims: 'Últimos reclamos',
  rewards_no_history: 'Aún no se han reclamado recompensas diarias.',
  rewards_daily_reward: 'Recompensa Diaria',
  rewards_loading: 'Cargando...',
  rewards_load_more: 'Cargar Más',
};

export type FaqItem = { q: string; a: string };

const faqsEn: FaqItem[] = [
  {
    q: 'What is Mintrix?',
    a: 'Mintrix is a Telegram Mini App where you earn MNX through automatic mining, daily rewards, spins, tasks, and referrals. You connect a TON wallet, choose a mining plan, deposit TON, swap between MNX and TON, and request TON withdrawals to your connected wallet.',
  },
  {
    q: 'How do I start earning?',
    a: 'Open Mintrix through Telegram, connect your TON wallet from the Mining or Deposit screen, and mining begins according to your active plan. You can also claim the daily reward, spin once per day, complete available tasks, and invite friends with your referral link.',
  },
  {
    q: 'How does automatic mining work?',
    a: 'Mining runs automatically while your TON wallet is connected. Your rate comes from your active plan; accounts without a paid plan use the Free plan rate of 0.10 MNX per day. The app shows a live estimate, while earnings are credited by the server. If you leave the app and return later, the elapsed mining time is credited when the next claim is made.',
  },
  {
    q: 'What mining plans are available?',
    a: 'Mintrix offers ten plans, each with a daily return rate and a fixed MNX-per-day output. Free Plan costs 0 TON and outputs 0.10 MNX/day at 5% daily. Starter costs 5 TON, 0.30 MNX/day at 6%. Bronze 15 TON, 0.975 MNX/day at 6.5%. Silver 30 TON, 2.10 MNX/day at 7%. Gold 50 TON, 3.75 MNX/day at 7.5%. Platinum 100 TON, 8.00 MNX/day at 8%. Diamond 250 TON, 21.25 MNX/day at 8.5%. Emerald 500 TON, 45.00 MNX/day at 9%. Ruby 1,000 TON, 95.00 MNX/day at 9.5%. Whale 2,500 TON, 250.00 MNX/day at 10%.',
  },
  {
    q: 'How do mining plans work?',
    a: 'The Mining screen lists every plan with its MNX-per-hour rate, price, and daily return. Plans stay active permanently after activation. You can move to a higher-priced plan when eligible; lower or equal plans cannot be selected after a higher plan is active.',
  },
  {
    q: 'How do I deposit?',
    a: 'Go to Deposit, connect your TON wallet, then select a paid mining plan or choose Custom Amount. Custom deposits must be at least 5 TON. Confirm the TON transaction in your wallet; Mintrix submits it for automatic on-chain verification and credits it after confirmation.',
  },
  {
    q: 'Which deposit method is supported?',
    a: 'The Deposit screen supports TON deposits through TON Connect. The deposit is sent to Mintrix on the TON blockchain and checked against the submitted transaction. Your deposit history shows whether each submission is pending, confirmed, or failed.',
  },
  {
    q: 'What happens if my deposit is pending?',
    a: 'A pending deposit means the transaction was submitted but has not completed verification yet. On-chain verification commonly takes a few minutes. Do not submit the same transaction again; its status stays in Deposit History and the balance updates after confirmation.',
  },
  {
    q: 'How does the Swap feature work?',
    a: 'Swap lets you convert between MNX and TON at the live TON market price. Open Swap, choose a direction, enter the amount, and confirm. The minimum swap amount is 1 MNX or 1 TON, and a fixed 0.1 fee (in the token you are sending) is charged on every swap. Swap History shows each completed exchange.',
  },
  {
    q: 'How do I withdraw?',
    a: 'Open Withdraw, enter an amount of at least {minimum} TON, and submit your request using your connected TON wallet address. The withdrawal wallet must match your connected wallet. Check the address carefully before submitting. Your request status will appear in Withdrawal History.'
  },
  {
    q: 'Is there a minimum withdrawal amount?',
    a: 'Yes. The minimum withdrawal is {minimum} TON, and you need enough TON balance to cover it. Withdrawals are sent to your connected TON wallet address.',
  },
  {
    q: 'What wallet can I use?',
    a: 'Use a TON-compatible wallet that supports TON Connect, such as Tonkeeper, MyTonWallet, or another compatible wallet. The same connected wallet can be used for TON deposits, swaps, and withdrawal requests.',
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
    a: 'The Daily Rewards screen lets you claim one reward per day and build a streak. The seven-day reward cycle increases from 0.10 MNX to 1.00 MNX. Missing a day resets the streak, and the screen shows when today has already been claimed.',
  },
  {
    q: 'How does Spin & Win work?',
    a: 'You receive one regular spin per day. The wheel selects a prize from the available MNX rewards and credits it to your account. Bonus spins, when available, can be used in addition to the regular daily spin — claim them from the Spin screen when a grant appears, and each bonus spin is marked in Spin History. Some members may be granted special spin access that guarantees a big-tier prize on both regular and bonus spins. Spin History shows each result, whether it was a bonus spin, and its credit status.',
  },
  {
    q: 'What are tasks?',
    a: 'Tasks are activities published by Mintrix, such as joining our official channel @MintrixOfficial or completing a social action. Open Tasks to see the current list, follow the task link when provided, and claim the displayed MNX reward. Channel-join tasks are verified automatically — you must actually join the channel before the reward is credited. Completed tasks are marked as done and cannot be claimed again.',
  },
  {
    q: 'Where can I get help?',
    a: 'Open Support from the home screen or Settings. You can send an in-app support message and track its status, or join @MintrixOfficial for news and updates. Include your Telegram username and relevant transaction details when asking about an account issue.',
  },
];

const faqsRu: FaqItem[] = [
  {
    q: 'Что такое Mintrix?',
    a: 'Mintrix — это Telegram Mini App, где вы зарабатываете MNX через автоматический майнинг, ежедневные награды, вращения колеса, задания и рефералы. Вы подключаете TON-кошелёк, выбираете тариф, пополняете TON, обмениваете MNX и TON, и запрашиваете вывод TON на подключённый кошелёк.',
  },
  {
    q: 'Как начать зарабатывать?',
    a: 'Откройте Mintrix через Telegram, подключите TON-кошелёк на экране Майнинг или Пополнение, и майнинг начнётся по вашему активному тарифу. Вы также можете получать ежедневную награду, крутить колесо раз в день, выполнять задания и приглашать друзей по реферальной ссылке.',
  },
  {
    q: 'Как работает автоматический майнинг?',
    a: 'Майнинг работает автоматически, пока ваш TON-кошелёк подключён. Скорость зависит от вашего тарифа; аккаунты без платного тарифа используют бесплатный тариф — 0.10 MNX в день. Приложение показывает примерную оценку, а начисления производятся сервером. Если вы покинули приложение и вернулись позже, прошедшее время майнинга зачисляется при следующем клейме.',
  },
  {
    q: 'Какие тарифы майнинга доступны?',
    a: 'Mintrix предлагает десять тарифов, каждый со своей дневной доходностью и фиксированным выходом MNX в день. Бесплатный: 0 TON, 0.10 MNX/день, 5% в день. Starter: 5 TON, 0.30 MNX/день, 6%. Bronze: 15 TON, 0.975 MNX/день, 6.5%. Silver: 30 TON, 2.10 MNX/день, 7%. Gold: 50 TON, 3.75 MNX/день, 7.5%. Platinum: 100 TON, 8.00 MNX/день, 8%. Diamond: 250 TON, 21.25 MNX/день, 8.5%. Emerald: 500 TON, 45.00 MNX/день, 9%. Ruby: 1,000 TON, 95.00 MNX/день, 9.5%. Whale: 2,500 TON, 250.00 MNX/день, 10%.',
  },
  {
    q: 'Как работают тарифы майнинга?',
    a: 'На экране Майнинг показаны все тарифы со скоростью MNX/час, ценой и дневной доходностью. Тарифы остаются активными навсегда после активации. Вы можете перейти на более дорогой тариф; более дешёвые или равные тарифы нельзя выбрать после активации более высокого.',
  },
  {
    q: 'Как пополнить счёт?',
    a: 'Перейдите в Пополнение, подключите TON-кошелёк, затем выберите платный тариф или произвольную сумму. Произвольное пополнение — минимум 5 TON. Подтвердите транзакцию TON в кошельке; Mintrix отправляет её на автоматическую проверку в блокчейне и зачисляет после подтверждения.',
  },
  {
    q: 'Какой способ пополнения поддерживается?',
    a: 'Экран Пополнение поддерживает депозиты TON через TON Connect. Депозит отправляется в Mintrix в блокчейне TON и сверяется с отправленной транзакцией. История пополнений показывает статус каждой заявки: ожидание, подтверждено или ошибка.',
  },
  {
    q: 'Что значит, если моё пополнение в ожидании?',
    a: 'Пополнение в ожидании означает, что транзакция отправлена, но проверка ещё не завершена. Проверка в блокчейне обычно занимает несколько минут. Не отправляйте ту же транзакцию снова; статус отображается в истории пополнений, а баланс обновится после подтверждения.',
  },
  {
    q: 'Как работает функция обмена?',
    a: 'Обмен позволяет конвертировать MNX и TON по рыночной цене TON. Откройте Обмен, выберите направление, введите сумму и подтвердите. Минимальная сумма обмена — 1 MNX или 1 TON, а комиссия 0.1 (в токене, который вы отправляете) взимается с каждого обмена. История обменов показывает каждую завершённую операцию.',
  },
  {
    q: 'Как вывести средства?',
    a: 'Откройте Вывод, введите сумму от {minimum} TON и отправьте заявку, используя адрес подключённого TON-кошелька. Адрес вывода должен совпадать с подключённым кошельком. Проверьте адрес перед отправкой. Статус заявки отображается в истории выводов.'
  },
  {
    q: 'Есть ли минимальная сумма вывода?',
    a: 'Да. Минимальный вывод — {minimum} TON, и на вашем балансе TON должно быть достаточно. Выводы отправляются на адрес вашего подключённого TON-кошелька.',
  },
  {
    q: 'Какой кошелёк можно использовать?',
    a: 'Используйте TON-совместимый кошелёк с поддержкой TON Connect, например Tonkeeper, MyTonWallet или другой совместимый кошелёк. Подключённый кошелёк используется для пополнений TON, обмена и заявок на вывод.',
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
    a: 'Экран Ежедневные награды позволяет получить одну награду в день и собрать серию. Семидневный цикл наград увеличивается от 0.10 MNX до 1.00 MNX. Пропуск дня сбрасывает серию, а экран показывает, если сегодня награда уже получена.',
  },
  {
    q: 'Как работает колесо удачи?',
    a: 'Вы получаете одно бесплатное вращение в день. Колесо выбирает приз из доступных наград MNX и зачисляет его на ваш аккаунт. Бонусные вращения, если доступны, можно использовать в дополнение к ежедневному — заберите их на экране колеса при появлении, и каждое бонусное вращение отмечается в истории. Некоторым участникам может быть предоставлен специальный доступ, гарантирующий крупный приз как на обычных, так и на бонусных вращениях. История вращений показывает каждый результат, было ли оно бонусным, и статус зачисления.',
  },
  {
    q: 'Что такое задания?',
    a: 'Задания — это мероприятия от Mintrix, например вступление в наш официальный канал @MintrixOfficial или выполнение социального действия. Откройте Задания, чтобы увидеть список, перейдите по ссылке задания и получите указанную награду MNX. Задания на вступление в канал проверяются автоматически — нужно действительно вступить в канал до начисления. Выполненные задания отмечены и не могут быть получены снова.',
  },
  {
    q: 'Где получить помощь?',
    a: 'Откройте Поддержку с главного экрана или из Настроек. Вы можете отправить сообщение в поддержку и отслеживать статус, или присоединиться к @MintrixOfficial для новостей. Укажите ваш Telegram-юзернейм и детали транзакции при обращении по вопросам аккаунта.',
  },
];

const faqsAr: FaqItem[] = [
  {
    q: 'ما هو Mintrix؟',
    a: 'Mintrix هو تطبيق مصغر على Telegram تربح من خلاله MNX عبر التعدين التلقائي والمكافآت اليومية وعجلة الحظ والمهام والإحالات. تربط محفظة TON، تختار خطة تعدين، تودع TON، تبدّل بين MNX وTON، وتطلب سحب TON إلى محفظتك المتصلة.',
  },
  {
    q: 'كيف أبدأ بكسب المكافآت؟',
    a: 'افتح Mintrix عبر Telegram، اربط محفظة TON من شاشة التعدين أو الإيداع، وسيبدأ التعدين وفقاً لخطتك النشطة. يمكنك أيضاً استلام المكافأة اليومية، الدوران مرة يومياً، إكمال المهام المتاحة، ودعوة الأصدقاء برابط الإحالة.',
  },
  {
    q: 'كيف يعمل التعدين التلقائي؟',
    a: 'يعمل التعدين تلقائياً طالما أن محفظة TON متصلة. معدل التعدين يعتمد على خطتك النشطة؛ الحسابات بدون خطة مدفوعة تستخدم الخطة المجانية بمعدل 0.10 MNX يومياً. يعرض التطبيق تقديراً مباشراً، بينما تُضاف الأرباح بواسطة الخادم. إذا غادرت التطبيق وعدت لاحقاً، يُضاف وقت التعدين المنقضي عند الاستلام التالي.',
  },
  {
    q: 'ما هي خطط التعدين المتاحة؟',
    a: 'يقدم Mintrix عشر خطط، لكل منها معدل عائد يومي وإنتاج MNX/يوم ثابت. الخطة المجانية: 0 TON، 0.10 MNX/يوم، 5% يومياً. Starter: 5 TON، 0.30 MNX/يوم، 6%. Bronze: 15 TON، 0.975 MNX/يوم، 6.5%. Silver: 30 TON، 2.10 MNX/يوم، 7%. Gold: 50 TON، 3.75 MNX/يوم، 7.5%. Platinum: 100 TON، 8.00 MNX/يوم، 8%. Diamond: 250 TON، 21.25 MNX/يوم، 8.5%. Emerald: 500 TON، 45.00 MNX/يوم، 9%. Ruby: 1,000 TON، 95.00 MNX/يوم، 9.5%. Whale: 2,500 TON، 250.00 MNX/يوم، 10%.',
  },
  {
    q: 'كيف تعمل خطط التعدين؟',
    a: 'تعرض شاشة التعدين كل خطة بمعدل MNX/ساعة والسعر والعائد اليومي. الخطط تبقى نشطة بشكل دائم بعد التفعيل. يمكنك الانتقال إلى خطة أعلى سعراً عند الأهلية؛ لا يمكن اختيار خطط أقل أو مساوية بعد تفعيل خطة أعلى.',
  },
  {
    q: 'كيف أودع؟',
    a: 'اذهب إلى الإيداع، اربط محفظة TON، ثم اختر خطة مدفوعة أو مبلغاً مخصصاً. الحد الأدنى للإيداع المخصص هو 5 TON. أكّد معاملة TON في محفظتك؛ يرسلها Mintrix للتحقق التلقائي على السلسلة ويضيفها بعد التأكيد.',
  },
  {
    q: 'ما طريقة الإيداع المدعومة؟',
    a: 'شاشة الإيداع تدعم إيداعات TON عبر TON Connect. يُرسل الإيداع إلى Mintrix على بلوكتشين TON ويتم التحقق منه مقابل المعاملة المُرسلة. يعرض سجل الإيداعات حالة كل طلب: قيد الانتظار، مؤكد، أو فشل.',
  },
  {
    q: 'ماذا يعني إذا كان إيداعي قيد الانتظار؟',
    a: 'الإيداع قيد الانتظار يعني أن المعاملة أُرسلت لكن التحقق لم يكتمل بعد. التحقق على السلسلة يستغرق عادةً بضع دقائق. لا تُرسل نفس المعاملة مرة أخرى؛ تبقى الحالة في سجل الإيداعات ويُحدّث الرصيد بعد التأكيد.',
  },
  {
    q: 'كيف تعمل ميزة التبديل؟',
    a: 'التبديل يتيح لك التحويل بين MNX وTON بسعر TON السوقي المباشر. افتح التبديل، اختر الاتجاه، أدخل المبلغ، وأكّد. الحد الأدنى للتبديل هو 1 MNX أو 1 TON، وتُفرض رسوم ثابتة 0.1 (بالرمز الذي ترسله) على كل تبديل. سجل التبديلات يعرض كل عملية مكتملة.',
  },
  {
    q: 'كيف أسحب الأموال؟',
    a: 'افتح السحب، أدخل مبلغاً لا يقل عن {minimum} TON، وأرسل طلبك باستخدام عنوان محفظة TON المتصلة. يجب أن تتطابق محفظة السحب مع محفظتك المتصلة. تحقق من العنوان بعناية قبل الإرسال. ستظهر حالة طلبك في سجل السحوبات.'
  },
  {
    q: 'هل هناك حد أدنى للسحب؟',
    a: 'نعم. الحد الأدنى للسحب هو {minimum} TON، ويجب أن يكون رصيد TON كافياً. تُرسل السحوبات إلى عنوان محفظة TON المتصلة.',
  },
  {
    q: 'ما المحفظة التي يمكنني استخدامها؟',
    a: 'استخدم محفظة متوافقة مع TON تدعم TON Connect، مثل Tonkeeper أو MyTonWallet أو محفظة متوافقة أخرى. يمكن استخدام نفس المحفظة المتصلة لإيداعات TON والتبديلات وطلبات السحب.',
  },
  {
    q: 'كيف أربط أو أفصل محفظتي؟',
    a: 'اضغط على «ربط محفظة TON» في شاشة التعدين أو الإيداع أو السحب ووافق على الربط في محفظتك. للفصل، استخدم زر «فصل المحفظة» في الإيداع أو الإعدادات. يمكنك إعادة ربط المحفظة لاحقاً.',
  },
  {
    q: 'كيف تعمل برنامج الإحالة؟',
    a: 'شارك رابط الإحالة من شاشة الأصدقاء. الشخص الذي ينضم عبر رابطك يُحتسب كإحالة. عندما يقوم ذلك الشخص بإيداع TON موثق، تحصل على مكافأة 15% TON تُضاف إلى رصيد TON الخاص بك. المكافأة تُطبق على كل إيداد مؤهل، وليس الأول فقط. شاشة الأصدقاء تعرض إجمالي الإحالات والإحالات النشطة والأرباح.',
  },
  {
    q: 'ما المكافآت اليومية المتاحة؟',
    a: 'شاشة المكافآت اليومية تتيح لك استلام مكافأة واحدة يومياً وبناء سلسلة. دورة المكافآت لسبعة أيام تتزايد من 0.10 MNX إلى 1.00 MNX. تفويت يوم يُعيد ضبط السلسلة، والشاشة تُظهر متى تم استلام مكافأة اليوم.',
  },
  {
    q: 'كيف تعمل عجلة الحظ؟',
    a: 'تحصل على دورة مجانية واحدة يومياً. العجلة تختار جائزة من مكافآت MNX المتاحة وتضيفها إلى حسابك. اللفات الإضافية، عند توفرها، يمكن استخدامها بالإضافة إلى الدورة اليومية — استلمها من شاشة العجلة عند ظهورها، ويُعلَّم كل لف إضافي في السجل. قد يُمنح بعض الأعضاء وصولاً خاصاً يضمن جائزة كبيرة على الدورات العادية والإضافية. سجل الدورات يعرض كل نتيجة، ما إذا كانت دورة إضافية، وحالة الإضافة.',
  },
  {
    q: 'ما هي المهام؟',
    a: 'المهام هي أنشطة ينشرها Mintrix، مثل الانضمام إلى قناتنا الرسمية @MintrixOfficial أو إكمال نشاط اجتماعي. افتح المهام لرؤية القائمة الحالية، اتبع رابط المهمة عند توفّره، واستلم مكافأة MNX المعروضة. مهام الانضمام للقناة تُتحقق تلقائياً — يجب الانضمام فعلياً للقناة قبل إضافة المكافأة. المهام المكتملة تُعلَّم كمنجزة ولا يمكن استلامها مرة أخرى.',
  },
  {
    q: 'أين يمكنني الحصول على المساعدة؟',
    a: 'افتح الدعم من الشاشة الرئيسية أو الإعدادات. يمكنك إرسال رسالة دعم داخل التطبيق وتتبع حالتها، أو الانضمام إلى @MintrixOfficial للأخبار والتحديثات. أرفق اسم مستخدم Telegram وتفاصيل المعاملة ذات الصلة عند الاستفسار عن مشكلة في الحساب.',
  },
];

const faqsEs: FaqItem[] = [
  {
    q: '¿Qué es Mintrix?',
    a: 'Mintrix es una Mini App de Telegram donde ganas MNX mediante minería automática, recompensas diarias, giros, tareas y referidos. Conectas una billetera TON, eliges un plan de minería, depositas TON, intercambias entre MNX y TON, y solicitas retiros de TON a tu billetera conectada.'
  },
  {
    q: '¿Cómo empiezo a ganar?',
    a: 'Abre Mintrix a través de Telegram, conecta tu billetera TON desde la pantalla de Minería o Depósito, y la minería comienza según tu plan activo. También puedes reclamar la recompensa diaria, girar una vez al día, completar tareas disponibles e invitar amigos con tu enlace de referido.',
  },
  {
    q: '¿Cómo funciona la minería automática?',
    a: 'La minería funciona automáticamente mientras tu billetera TON esté conectada. Tu tasa proviene de tu plan activo; las cuentas sin plan pago usan la tasa del Plan Gratis de 0.10 MNX por día. La app muestra una estimación en vivo, mientras que las ganancias son acreditadas por el servidor. Si sales de la app y vuelves más tarde, el tiempo de minería transcurrido se acredita en el próximo reclamo.',
  },
  {
    q: '¿Qué planes de minería están disponibles?',
    a: 'Mintrix ofrece diez planes, cada uno con una tasa de retorno diario y una producción fija de MNX por día. Plan Gratis: 0 TON, 0.10 MNX/día, 5% diario. Starter: 5 TON, 0.30 MNX/día, 6%. Bronze: 15 TON, 0.975 MNX/día, 6.5%. Silver: 30 TON, 2.10 MNX/día, 7%. Gold: 50 TON, 3.75 MNX/día, 7.5%. Platinum: 100 TON, 8.00 MNX/día, 8%. Diamond: 250 TON, 21.25 MNX/día, 8.5%. Emerald: 500 TON, 45.00 MNX/día, 9%. Ruby: 1,000 TON, 95.00 MNX/día, 9.5%. Whale: 2,500 TON, 250.00 MNX/día, 10%.',
  },
  {
    q: '¿Cómo funcionan los planes de minería?',
    a: 'La pantalla de Minería lista cada plan con su tasa de MNX/hora, precio y retorno diario. Los planes permanecen activos permanentemente tras la activación. Puedes pasar a un plan de mayor precio cuando seas elegible; no se pueden seleccionar planes inferiores o iguales después de tener uno superior activo.',
  },
  {
    q: '¿Cómo deposito?',
    a: 'Ve a Depósito, conecta tu billetera TON, luego selecciona un plan pago o elige Monto Personalizado. Los depósitos personalizados deben ser de al menos 5 TON. Confirma la transacción TON en tu billetera; Mintrix la envía para verificación automática on-chain y la acredita tras la confirmación.',
  },
  {
    q: '¿Qué método de depósito es compatible?',
    a: 'La pantalla de Depósito admite depósitos TON a través de TON Connect. El depósito se envía a Mintrix en la blockchain TON y se verifica contra la transacción enviada. Tu historial de depósitos muestra si cada envío está pendiente, confirmado o fallido.',
  },
  {
    q: '¿Qué pasa si mi depósito está pendiente?',
    a: 'Un depósito pendiente significa que la transacción fue enviada pero aún no completó la verificación. La verificación on-chain suele tomar unos minutos. No envíes la misma transacción otra vez; su estado permanece en el Historial de Depósitos y el saldo se actualiza tras la confirmación.',
  },
  {
    q: '¿Cómo funciona la función de Intercambio?',
    a: 'Intercambio te permite convertir entre MNX y TON al precio de mercado de TON en vivo. Abre Intercambio, elige una dirección, ingresa el monto y confirma. El monto mínimo es 1 MNX o 1 TON, y se cobra una comisión fija de 0.1 (en el token que envías) en cada intercambio. El Historial muestra cada intercambio completado.',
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
    a: 'Usa una billetera compatible con TON que soporte TON Connect, como Tonkeeper, MyTonWallet u otra billetera compatible. La misma billetera conectada se puede usar para depósitos TON, intercambios y solicitudes de retiro.',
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
    a: 'La pantalla de Recompensas Diarias te permite reclamar una recompensa por día y construir una racha. El ciclo de recompensas de siete días aumenta de 0.10 MNX a 1.00 MNX. Perder un día reinicia la racha, y la pantalla muestra cuando ya se reclamó la de hoy.',
  },
  {
    q: '¿Cómo funciona el Giro de la Suerte?',
    a: 'Recibes un giro regular por día. La rueda selecciona un premio de las recompensas MNX disponibles y lo acredita a tu cuenta. Giros bonus, cuando están disponibles, se pueden usar además del giro diario regular — reclámalos desde la pantalla del giro cuando aparezca una asignación, y cada giro bonus se marca en el Historial de Giros. Algunos miembros pueden recibir acceso especial que garantiza un premio grande tanto en giros regulares como bonus. El Historial de Giros muestra cada resultado, si fue un giro bonus, y su estado de acreditación.',
  },
  {
    q: '¿Qué son las tareas?',
    a: 'Las tareas son actividades publicadas por Mintrix, como unirse a nuestro canal oficial @MintrixOfficial o completar una acción social. Abre Tareas para ver la lista actual, sigue el enlace de la tarea cuando se proporcione, y reclama la recompensa MNX mostrada. Las tareas de unión al canal se verifican automáticamente — debes unirte realmente al canal antes de que se acredite la recompensa. Las tareas completadas se marcan como hechas y no se pueden reclamar otra vez.',
  },
  {
    q: '¿Dónde puedo obtener ayuda?',
    a: 'Abre Soporte desde la pantalla de inicio o Ajustes. Puedes enviar un mensaje de soporte dentro de la app y rastrear su estado, o unirte a @MintrixOfficial para noticias y actualizaciones. Incluye tu nombre de usuario de Telegram y detalles de transacciones relevantes al consultar sobre un problema de cuenta.',
  },
];

export const faqTranslations: Record<LangCode, FaqItem[]> = {
  en: faqsEn,
  ru: faqsRu,
  ar: faqsAr,
  es: faqsEs,
};

export const translations: Record<LangCode, Translations> = { en, ru, ar, es };
