import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

export type Profile = {
  id: string;
  tg_id: number;
  username: string | null;
  first_name: string | null;
  last_name: string | null;
  photo_url: string | null;
  balance: number;
  mining_power: number;
  energy: number;
  max_energy: number;
  last_mine_at: string;
  total_mined: number;
  referral_code: string;
  referred_by: string | null;
  daily_streak: number;
  last_daily_claim: string | null;
  last_spin_at: string | null;
  spin_count: number;
  created_at: string;
  plan_id: string | null;
  total_deposited: number;
  withdrawable_balance: number;
  wallet_address: string | null;
  withdrawal_verified: boolean;
  verified_deposit: boolean;
  bonus_spins: number;
  notifications_enabled: boolean;
  is_banned: boolean;
  ton_balance: number;
  eligible_mnx: number;
  eligible_ton: number;
};

export type Notification = {
  id: string;
  profile_id: string;
  title: string;
  message: string;
  type: 'info' | 'success' | 'reward' | 'support' | 'deposit' | 'referral';
  delivery_channel?: 'both' | 'chat';
  support_message_id: string | null;
  campaign_id: string | null;
  event_key: string | null;
  withdrawal_request_id: string | null;
  read_at: string | null;
  recalled_at: string | null;
  created_at: string;
};

export type Transaction = {
  id: string;
  profile_id: string;
  type: 'deposit' | 'withdraw' | 'mining' | 'referral' | 'daily' | 'spin' | 'task' | 'verification' | 'swap' | 'plan';
  amount: number;
  status: 'pending' | 'completed' | 'failed' | 'approved' | 'paid' | 'rejected';
  description: string | null;
  created_at: string;
  tx_hash: string | null;
  token: string | null;
  admin_note: string | null;
};

export type Task = {
  id: string;
  title: string;
  description: string | null;
  reward: number;
  action_url: string | null;
  icon: string;
  is_active: boolean;
  verification_type: string | null;
  verification_channel_id: string | null;
  verification_channel_username: string | null;
  verification_requirement: number | null;
  sort_order: number;
};

export type TaskCompletion = {
  id: string;
  profile_id: string;
  task_id: string;
  completed_at: string;
  channel_id: string | null;
  reward: number | null;
};

export type Referral = {
  id: string;
  referrer_id: string;
  referred_id: string;
  bonus_paid: boolean;
  created_at: string;
  referred_username: string | null;
  referred_first_name: string | null;
  referred_last_name: string | null;
  referred_verified_deposit: boolean;
  referred_wallet_address: string | null;
  referred_total_deposited: number;
  referred_has_confirmed_deposit: boolean;
};

export type InvestmentPlan = {
  id: string;
  name: string;
  description: string;
  mining_rate: number;
  price: number;
  daily_roi: number;
  duration_days: number;
  is_active: boolean;
  sort_order: number;
  created_at: string;
};

export type UserPlan = {
  id: string;
  profile_id: string;
  plan_id: string;
  amount_paid: number;
  mining_rate: number;
  started_at: string;
  expires_at: string | null;
  is_active: boolean;
  created_at: string;
};

export type DepositVerification = {
  id: string;
  profile_id: string;
  tx_hash: string;
  on_chain_tx_hash: string | null;
  token: 'TON' | 'USDT';
  amount: number;
  status: 'pending' | 'confirmed' | 'failed';
  receiving_address: string;
  sender_address: string | null;
  plan_id: string | null;
  verified_at: string | null;
  credited: boolean;
  failure_reason: string | null;
  created_at: string;
};

export type WithdrawalRequest = {
  id: string;
  profile_id: string;
  amount: number;
  wallet_address: string;
  token: 'TON' | 'USDT';
  status: 'pending' | 'approved' | 'paid' | 'rejected';
  admin_note: string | null;
  processed_at: string | null;
  tx_hash: string | null;
  created_at: string;
};

export type SpinPrize = {
  id: string;
  prize_value: number;
  label: string;
  prize_order: number;
  color: string;
  is_active: boolean;
  probability: number;
};

export type SpinHistory = {
  id: string;
  profile_id: string;
  prize_amount: number;
  spun_at: string;
  spin_date: string;
  reward_status: 'credited' | 'pending' | 'failed';
  is_bonus: boolean;
};

export type SwapTransaction = {
  id: string;
  profile_id: string;
  direction: 'mnx_to_ton' | 'ton_to_mnx';
  amount_in: number;
  amount_out: number;
  fee: number;
  rate: number;
  status: 'completed' | 'failed';
  created_at: string;
};

export type SwapSettings = {
  mnx_to_ton_rate: number;
  swap_fee_mnx: number;
  swap_fee_ton: number;
};
