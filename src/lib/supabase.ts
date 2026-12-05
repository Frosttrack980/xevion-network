import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getOfficialChannelUrl } from '@/lib/config';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

function isUnconfiguredEnv(value: string | undefined): boolean {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  return !trimmed || /REPLACE_WITH_|YOUR_|example\.com|\.example/i.test(trimmed);
}

function createMockSupabaseClient(): SupabaseClient {
  console.warn('[AUREVIX] Supabase env vars not configured — using local demo client');

  const demoPlans = [
    { id: 'plan-free', name: 'Free Plan', description: 'Starter cloud mining', icon: 'pickaxe', mining_rate: 0.05 / 24, price: 0, daily_roi: 5, duration_days: 0, is_active: true, sort_order: 0, created_at: new Date().toISOString() },
    { id: 'plan-starter', name: 'Starter', description: 'Entry boost plan', icon: 'rocket', mining_rate: 0.0125, price: 5, daily_roi: 6, duration_days: 0, is_active: true, sort_order: 1, created_at: new Date().toISOString() },
    { id: 'plan-bronze', name: 'Bronze', description: 'Bronze mining tier', icon: 'award', mining_rate: 0.040625, price: 15, daily_roi: 6.5, duration_days: 0, is_active: true, sort_order: 2, created_at: new Date().toISOString() },
    { id: 'plan-silver', name: 'Silver', description: 'Silver mining tier', icon: 'star', mining_rate: 0.0875, price: 30, daily_roi: 7, duration_days: 0, is_active: true, sort_order: 3, created_at: new Date().toISOString() },
    { id: 'plan-gold', name: 'Gold', description: 'Gold mining tier', icon: 'crown', mining_rate: 0.15625, price: 50, daily_roi: 7.5, duration_days: 0, is_active: true, sort_order: 4, created_at: new Date().toISOString() },
  ];

  const demoTasks = [
    { id: 'task-1', title: 'Join AUREVIX Announcements', description: 'Stay updated with official AUREVIX news', reward: 25, reward_currency: 'AVX', action_url: getOfficialChannelUrl() || null, icon: 'send', is_active: true, verification_type: null, verification_channel_id: null, verification_channel_username: null, verification_requirement: null, sort_order: 1 },
    { id: 'task-2', title: 'Follow AUREVIX on X', description: 'Follow our official X account', reward: 20, reward_currency: 'AVX', action_url: 'https://x.com', icon: 'twitter', is_active: true, verification_type: null, verification_channel_id: null, verification_channel_username: null, verification_requirement: null, sort_order: 2 },
  ];

  const demoTableData: Record<string, unknown[]> = {
    investment_plans: demoPlans,
    tasks: demoTasks,
    spin_prizes: [],
    swap_settings: [{
      id: 1,
      swaps_enabled: true,
      rate_mode: 'market',
      avx_reference_price_usd: 1,
      mnx_to_ton_rate: 1,
      ton_to_mnx_rate: 1,
      fee_type: 'fixed',
      swap_fee_mnx: 0.1,
      swap_fee_ton: 0.1,
      fee_percentage: 0,
      min_swap_amount: 1,
      max_swap_amount: null,
    }],
    deposit_settings: [{ id: 1, ton_receiving_address: 'REPLACE_WITH_AUREVIX_TON_ADDRESS' }],
    referral_settings: [{ id: 1, wallet_connection_required: false }],
  };

  const makeBuilder = (table: string) => {
    let singleMode = false;
    const resolveData = () => {
      const rows = demoTableData[table] ?? [];
      return { data: singleMode ? (rows[0] ?? null) : rows, error: null };
    };
    const builder: Record<string, unknown> = {
      select: () => builder,
      eq: () => builder,
      neq: () => builder,
      order: () => builder,
      limit: () => builder,
      maybeSingle: () => {
        singleMode = true;
        return Promise.resolve(resolveData());
      },
      single: () => {
        singleMode = true;
        return Promise.resolve(resolveData());
      },
      then: (resolve: (val: unknown) => unknown, reject?: (err: unknown) => unknown) =>
        Promise.resolve(resolveData()).then(resolve, reject),
    };
    return builder;
  };

  const mockChannel = {
    on: () => mockChannel,
    subscribe: () => mockChannel,
  };

  return {
    from: (table: string) => makeBuilder(table),
    rpc: async (fn: string) => {
      if (fn === 'get_withdrawal_minimum') return { data: 5, error: null };
      return { data: null, error: { message: 'Supabase not configured' } };
    },
    functions: {
      invoke: async (fn: string) => {
        if (fn === 'ton-market-price') return { data: { price: 5.2 }, error: null };
        return { data: null, error: { message: 'Supabase not configured' } };
      },
    },
    channel: () => mockChannel,
    removeChannel: () => Promise.resolve('ok'),
  } as unknown as SupabaseClient;
}

export const supabase: SupabaseClient =
  !isUnconfiguredEnv(supabaseUrl) && !isUnconfiguredEnv(supabaseAnonKey)
    ? createClient(supabaseUrl, supabaseAnonKey)
    : createMockSupabaseClient();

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
  last_mine_at: string | null;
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
  first_wallet_connected_at?: string | null;
  withdrawal_verified: boolean;
  verified_deposit: boolean;
  bonus_spins: number;
  notifications_enabled: boolean;
  is_banned: boolean;
  ton_balance: number;
  eligible_mnx: number;
  eligible_ton: number;
  free_withdrawal_override?: boolean | null;
  timezone?: string | null;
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
  reward_currency?: 'AVX' | 'TON' | null;
  action_url: string | null;
  icon: string;
  is_active: boolean;
  verification_type: string | null;
  verification_channel_id: string | null;
  verification_channel_username: string | null;
  verification_requirement: number | null;
  sort_order: number;
  created_at?: string;
};

export type TaskCompletion = {
  id: string;
  profile_id: string;
  task_id: string;
  completed_at: string;
  channel_id: string | null;
  reward: number | null;
  reward_currency?: 'AVX' | 'TON' | null;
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
  referred_first_wallet_connected_at?: string | null;
  referred_total_deposited: number;
  referred_has_confirmed_deposit: boolean;
};

export type ReferralSettings = {
  id: number;
  wallet_connection_required: boolean;
  updated_at?: string | null;
  updated_by?: string | null;
};

export type InvestmentPlan = {
  id: string;
  name: string;
  description: string;
  icon?: string | null;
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
  status: 'pending' | 'confirmed' | 'failed' | 'review';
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

export type SwapRateMode = 'market' | 'fixed';
export type SwapFeeType = 'fixed' | 'percentage';
export type SwapDirection = 'mnx_to_ton' | 'ton_to_mnx';

export type SwapSettings = {
  swaps_enabled: boolean;
  rate_mode: SwapRateMode;
  avx_reference_price_usd: number;
  mnx_to_ton_rate: number;
  ton_to_mnx_rate: number;
  fee_type: SwapFeeType;
  swap_fee_mnx: number;
  swap_fee_ton: number;
  fee_percentage: number;
  min_swap_amount: number;
  max_swap_amount: number | null;
};
