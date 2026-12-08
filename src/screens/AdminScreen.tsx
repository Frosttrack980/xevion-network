import { useState, useEffect, useCallback, useRef } from 'react';
import {
  LayoutDashboard, Users, ArrowDownToLine, ArrowUpFromLine,
  Wallet, Gift, RefreshCw, LogOut, Search, Eye, EyeOff,
  TrendingUp, Activity, CheckCircle2, XCircle, Clock,
  ChevronLeft, ChevronRight, X, ExternalLink, Target, Coins, MessageSquare, Settings, ShieldCheck,
  Send, CornerDownRight, Megaphone, Edit3, Trash2, CheckSquare, Youtube, Twitter, Copy, Check, Ban, ShieldOff, Plus, Users2, RotateCcw, History, Save, AlertTriangle, Loader2, ArrowLeftRight,
  Repeat2, Trophy,
} from 'lucide-react';
import {
  getAdminSecret, setAdminSecret, clearAdminSecret, configureTelegramBot, fetchTelegramStatus,
  fetchAdminStats, fetchAdminUsers, fetchAdminUsersPage, fetchAdminUserDetailResult, fetchAdminDepositsResult, retryAdminPendingDeposits,
  confirmAdminDeposit, failAdminDeposit,
  fetchAdminWithdrawalsResult, fetchAdminTransactionsPage, fetchAdminTasks, fetchAdminTasksResult, createAdminTask, updateAdminTask,
  fetchAdminReferrals, fetchAdminPlans, fetchAdminUserPlans, updateAdminPlan,
  fetchAdminSpinHistoryPage, fetchAdminSpinPrizes, updateAdminSpinProbabilities,
  processWithdrawalAction, setUserBanStatus, verifyAdminSecret,
  fetchAdminTaskCompletions, type AdminTaskCompletion,
  setSpecialSpinAccess, type SpecialSpinAccess, type SpecialSpinAccessUser, fetchSpecialSpinAccessUsers,
  sendBonusSpins, revokeBonusSpins, fetchBonusSpinGrants, fetchBonusSpinUsersSummary,
  type BonusSpinGrant, type BonusSpinUserSummary, type BonusSpinGrantsForUser,
  fetchBannedUsers, type BannedUser,
  fetchAdminSupportMessagesResult, replyToSupportMessage, editSupportMessageReply, deleteSupportMessageReply,
  fetchDepositSettings, updateDepositSettings, validateTonAddress, fetchDepositAddressAuditLog,
  fetchWithdrawalSettings, updateFreeWithdrawal, updateShowNextPlanUpgradeRequirement, updateTaskCompletionRequirement, updateTaskUpgradeRequirement, updateMinimumWithdrawal, updateUserFreeWithdrawalOverride,
  fetchReferralSettings, updateReferralWalletConnectionRequirement,
  fetchAdminSwapSettings, updateSwapSettings, updateSwapsEnabled,
  type AdminSwapSettings,
  type DepositSettings, type TonAddressDetails, type DepositAddressAuditEntry, type WithdrawalSettings, type AdminReferralSettings,
  type AdminStats, type AdminUser, type AdminUserDetail, type AdminUserSort, type AdminUserSortDirection, type AdminDeposit, type AdminWithdrawal,
  type AdminTransactionRow, type AdminSpinHistoryRow,
  type AdminSupportMessage, type TelegramStatus,
} from '@/lib/adminApi';
import {
  computeActiveSpinProbabilitySummary,
  getAdminTransactionTypeColor,
  getAdminTransactionTypeLabel,
  partitionSpinPrizes,
  resolveNotificationActionNoticeType,
  resolveSupportActionFeedback,
  resolveUserPlanStatus,
  selectOfficialChannelTask,
  type NoticeSeverity,
  type OfficialChannelVerificationType,
} from '@/lib/adminHelpers';
import {
  formatUsdPrice,
  validateAdminSwapSettingsForm,
  type SwapSettingsFormInput,
} from '@/lib/swapHelpers';
import { invalidateInvestmentPlansCache, invalidateSwapSettingsCache } from '@/lib/api';
import { dispatchPlansChangedEvent } from '@/hooks/usePlanRefreshSignal';
import type { Task, Referral, InvestmentPlan, UserPlan, SpinPrize } from '@/lib/supabase';
import { getTaskRewardCurrency, type TaskRewardCurrency } from '@/lib/tasks';
import { PLAN_ICON_OPTIONS, hourlyRateToDaily, resolvePlanIcon, resolvePlanIconId, type PlanIconId } from '@/lib/planIcons';
import { AdminReferralHistory } from '@/components/AdminReferralHistory';
import { formatBalance, formatDateTime, formatMiningRate, toUserFriendlyAddress } from '@/lib/format';
import { copyText } from '@/lib/clipboard';
import { loadPendingBonusSend, savePendingBonusSend, clearPendingBonusSend } from '@/lib/bonusSpinPendingSend';
import {
  buildNotificationSendKey,
  loadPendingNotificationSend,
  savePendingNotificationSend,
  clearPendingNotificationSend,
} from '@/lib/notificationPendingSend';
import {
  fetchNotificationCampaigns, searchNotificationUsers, sendNotificationCampaign,
  editNotificationCampaign, recallNotificationCampaign,
  type NotificationCampaign,
} from '@/lib/adminNotifications';
import { isPlaceholderTonAddress } from '@/lib/config';
import { XevionLogo } from '@/components/Logo';

type AdminTab = 'overview' | 'users' | 'special-access' | 'bonus-spins' | 'deposits' | 'withdrawals' | 'transactions' | 'tasks' | 'task-completions' | 'referrals' | 'plans' | 'spins-management' | 'spins' | 'support' | 'notifications' | 'settings';

const adminTaskIconMap: Record<string, typeof CheckSquare> = {
  'check-square': CheckSquare,
  send: Send,
  youtube: Youtube,
  twitter: Twitter,
  users: Users,
  wallet: Wallet,
  trophy: Trophy,
  'repeat-2': Repeat2,
};

export function AdminScreen({ onExit }: { onExit: () => void }) {
  const [authed, setAuthed] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [secret, setSecret] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [authError, setAuthError] = useState('');

  useEffect(() => {
    const savedSecret = getAdminSecret();
    if (!savedSecret) {
      setCheckingSession(false);
      return;
    }
    void verifyAdminSecret(savedSecret).then((error) => {
      if (error) {
        clearAdminSecret();
        setAuthError('Your admin session has expired.');
      } else {
        setAuthed(true);
      }
      setCheckingSession(false);
    });
  }, []);

  const handleLogin = async () => {
    const trimmedSecret = secret.trim();
    if (!trimmedSecret) {
      setAuthError('Enter the admin secret');
      return;
    }
    setCheckingSession(true);
    const error = await verifyAdminSecret(trimmedSecret);
    if (error) {
      setAuthError(error);
      setCheckingSession(false);
      return;
    }
    setAdminSecret(trimmedSecret);
    setAuthed(true);
    setAuthError('');
    setCheckingSession(false);
  };

  const handleLogout = () => {
    clearAdminSecret();
    setAuthed(false);
    setSecret('');
  };

  if (!authed) {
    return (
      <div className="min-h-screen bg-[var(--xvn-bg)] bg-gradient-animated flex flex-col items-center justify-center px-6 py-10">
        <div className="xvn-surface-panel xvn-desk-panel rounded-2xl p-7 w-full max-w-sm border-[var(--xvn-border-strong)]">
          <div className="flex items-center justify-between pb-4 mb-5 border-b xvn-hairline-border">
            <div className="flex items-center gap-3">
              <XevionLogo size={38} animated />
              <div>
                <p className="xvn-kicker-label">XEVION NETWORK</p>
                <h1 className="font-display text-lg font-bold text-white tracking-tight">Admin Console</h1>
              </div>
            </div>
          </div>

          <label className="xvn-kicker-label mb-2 block">Authorization Secret</label>
          <div className="relative mb-4">
            <input
              type={showSecret ? 'text' : 'password'}
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleLogin()}
              placeholder="Enter admin secret"
              className="w-full min-h-[44px] bg-[var(--xvn-surface-input)] border xvn-hairline-border rounded-xl px-3.5 py-2.5 pr-12 text-sm text-white placeholder-gray-600 focus:border-xvn-teal/60 focus:outline-none transition-colors font-mono"
            />
            <button
              type="button"
              onClick={() => setShowSecret(!showSecret)}
              className="absolute right-0.5 top-1/2 -translate-y-1/2 h-11 w-11 flex items-center justify-center rounded-lg text-gray-500 hover:text-gray-300"
              aria-label={showSecret ? 'Hide secret' : 'Show secret'}
            >
              {showSecret ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>

          {authError && (
            <div className="mb-3 rounded-xl border border-red-500/25 bg-red-500/10 px-3 py-2 text-xs text-red-400 xvn-shake">
              {authError}
            </div>
          )}

          <button
            type="button"
            onClick={handleLogin}
            disabled={checkingSession}
            className="btn-xvn-primary w-full min-h-[44px] py-2.5 rounded-xl font-semibold text-sm btn-press disabled:opacity-50"
          >
            {checkingSession ? 'Checking...' : 'Login'}
          </button>

          <button
            type="button"
            onClick={onExit}
            className="btn-xvn-ghost w-full mt-2.5 min-h-[40px] py-2 rounded-xl text-xs text-gray-500 hover:text-gray-300"
          >
            Back to app
          </button>
        </div>
      </div>
    );
  }

  return <AdminDashboard onExit={onExit} onLogout={handleLogout} />;
}

function AdminDashboard({ onExit, onLogout }: { onExit: () => void; onLogout: () => void }) {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [detailProfileId, setDetailProfileId] = useState<string | null>(null);
  const [telegramSetup, setTelegramSetup] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [telegramSetupMessage, setTelegramSetupMessage] = useState<string | null>(null);

  const loadStats = useCallback(async () => {
    setLoading(true);
    const s = await fetchAdminStats();
    setStats(s);
    setLoading(false);
  }, []);

  useEffect(() => { loadStats(); }, [loadStats]);

  const handleTelegramSetup = async () => {
    setTelegramSetup('loading');
    setTelegramSetupMessage(null);
    const error = await configureTelegramBot();
    setTelegramSetup(error ? 'error' : 'success');
    setTelegramSetupMessage(error ?? 'Telegram bot setup updated (webhook, commands, descriptions, and menu button). Reopen the bot in Telegram if needed.');
  };

  const tabs: { id: AdminTab; label: string; icon: typeof Users }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'users', label: 'Users', icon: Users },
    { id: 'special-access', label: 'Special Access', icon: Coins },
    { id: 'bonus-spins', label: 'Bonus Spins', icon: Gift },
    { id: 'deposits', label: 'Deposits', icon: ArrowDownToLine },
    { id: 'withdrawals', label: 'Withdrawals', icon: ArrowUpFromLine },
    { id: 'transactions', label: 'Transactions', icon: Activity },
    { id: 'tasks', label: 'Tasks', icon: Target },
    { id: 'task-completions', label: 'Task History', icon: CheckCircle2 },
    { id: 'referrals', label: 'Referrals', icon: Gift },
    { id: 'plans', label: 'Plans', icon: TrendingUp },
    { id: 'spins-management', label: 'Spins', icon: Coins },
    { id: 'spins', label: 'Spin History', icon: History },
    { id: 'support', label: 'Support', icon: MessageSquare },
    { id: 'notifications', label: 'Notifications', icon: Megaphone },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  return (
    <div className="h-[100dvh] overflow-y-auto overscroll-contain no-scrollbar bg-[var(--xvn-bg)] bg-gradient-animated">
      {/* Top Bar */}
      <div className="sticky top-0 z-40 bg-[var(--xvn-bg-elevated)]/95 backdrop-blur-xl border-b xvn-hairline-border">
        <div className="max-w-7xl mx-auto px-4 lg:px-6 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <XevionLogo size={32} />
            <div>
              <p className="xvn-kicker-label leading-none">XEVION NETWORK</p>
              <span className="font-display text-sm font-bold text-white tracking-tight">XEVION Admin</span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadStats}
              className="h-9 w-9 flex items-center justify-center rounded-lg xvn-surface-panel btn-press hover:border-xvn-teal/40"
              title="Refresh"
              aria-label="Refresh"
            >
              <RefreshCw size={15} className={`text-gray-400 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => void handleTelegramSetup()}
              disabled={telegramSetup === 'loading'}
              className={`h-9 w-9 flex items-center justify-center rounded-lg border btn-press disabled:opacity-50 ${
                telegramSetup === 'success'
                  ? 'bg-emerald-500/10 border-emerald-500/30'
                  : telegramSetup === 'error'
                  ? 'bg-red-500/10 border-red-500/20'
                  : 'xvn-surface-panel hover:border-xvn-teal/40'
              }`}
              title={telegramSetup === 'success' ? 'Telegram bot setup updated' : telegramSetup === 'error' ? 'Telegram bot setup failed — try again' : 'Setup Telegram bot (webhook, commands, descriptions & menu button)'}
              aria-label="Setup Telegram bot (webhook, commands, descriptions & menu button)"
            >
              {telegramSetup === 'loading' ? <RefreshCw size={15} className="text-xvn-volt animate-spin" /> : telegramSetup === 'success' ? <Check size={15} className="text-emerald-400" /> : <Send size={15} className={telegramSetup === 'error' ? 'text-red-400' : 'text-xvn-volt'} />}
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="h-9 w-9 flex items-center justify-center rounded-lg bg-red-500/10 border border-red-500/20 btn-press"
              title="Logout"
              aria-label="Logout"
            >
              <LogOut size={15} className="text-red-400" />
            </button>
            <button
              type="button"
              onClick={onExit}
              className="h-9 w-9 flex items-center justify-center rounded-lg xvn-surface-panel btn-press hover:border-xvn-teal/40"
              title="Exit admin"
              aria-label="Exit admin"
            >
              <X size={15} className="text-gray-400" />
            </button>
          </div>
        </div>

        {/* Tab Bar */}
        <div className="max-w-7xl mx-auto px-4 lg:px-6 pb-2.5 overflow-x-auto no-scrollbar">
          <div className="flex gap-1.5 min-w-max">
            {tabs.map(t => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button
                  type="button"
                  key={t.id}
                  onClick={() => setTab(t.id)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                    active
                      ? 'bg-xvn-teal/15 border border-xvn-teal/40 text-xvn-volt font-semibold'
                      : 'text-gray-500 hover:text-gray-300 border border-transparent hover:bg-[var(--xvn-surface-inset)]'
                  }`}
                >
                  <Icon size={13} />
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {telegramSetupMessage && (
        <div className={`max-w-7xl mx-auto px-4 lg:px-6 pt-4 text-xs ${telegramSetup === 'error' ? 'text-red-300' : 'text-emerald-400'}`}>
          {telegramSetupMessage}
        </div>
      )}

      {/* Content */}
      <div key={tab} className="max-w-7xl mx-auto px-4 lg:px-6 py-6 xvn-reveal">
        {tab === 'overview' && <OverviewTab stats={stats} loading={loading} onStatsRefresh={loadStats} />}
        {tab === 'users' && <UsersTab onUserOpen={setDetailProfileId} />}
        {tab === 'special-access' && <SpecialSpinAccessTab onUserOpen={setDetailProfileId} />}
        {tab === 'bonus-spins' && <BonusSpinsTab onUserOpen={setDetailProfileId} />}
        {tab === 'deposits' && <DepositsTab onUserOpen={setDetailProfileId} />}
        {tab === 'withdrawals' && <WithdrawalsTab onUserOpen={setDetailProfileId} />}
        {tab === 'transactions' && <TransactionsTab onUserOpen={setDetailProfileId} />}
        {tab === 'tasks' && <TasksTab />}
        {tab === 'task-completions' && <TaskCompletionsTab onUserOpen={setDetailProfileId} />}
        {tab === 'referrals' && <ReferralsTab onUserOpen={setDetailProfileId} />}
        {tab === 'plans' && <PlansTab onUserOpen={setDetailProfileId} />}
        {tab === 'spins-management' && <SpinsManagementTab />}
        {tab === 'spins' && <SpinsTab onUserOpen={setDetailProfileId} />}
        {tab === 'support' && <SupportTab onUserOpen={setDetailProfileId} />}
        {tab === 'notifications' && <NotificationsAdminTab />}
        {tab === 'settings' && <AdminSettingsTab />}
      </div>
      {detailProfileId && <AdminUserDetailModal profileId={detailProfileId} onClose={() => setDetailProfileId(null)} />}
    </div>
  );
}

function StatCard({ icon: Icon, label, value, color }: { icon: typeof Users; label: string; value: string; color: string }) {
  return (
    <div className="xvn-surface-panel rounded-2xl p-4">
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <span className="xvn-kicker-label truncate">{label}</span>
        <div className={`w-7 h-7 rounded-lg ${color} flex items-center justify-center flex-shrink-0`}>
          <Icon size={14} className="text-white text-on-accent" />
        </div>
      </div>
      <p className="numeric-display text-xl font-bold text-white">{value}</p>
    </div>
  );
}

function AdminSettingsTab() {
  const [status, setStatus] = useState<TelegramStatus | null>(null);
  const [tasks, setTasks] = useState<(Task & { completion_count?: number })[]>([]);
  const [channelVerificationType, setChannelVerificationType] = useState<OfficialChannelVerificationType>('channel_join');
  const [channelId, setChannelId] = useState('');
  const [channelUsername, setChannelUsername] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [depositSettings, setDepositSettings] = useState<DepositSettings | null>(null);
  const [depositAddress, setDepositAddress] = useState('');
  const [depositValidating, setDepositValidating] = useState(false);
  const [depositSaving, setDepositSaving] = useState(false);
  const [depositMessage, setDepositMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [showConfirm, setShowConfirm] = useState(false);
  const [validatedDetails, setValidatedDetails] = useState<TonAddressDetails | null>(null);
  const [addressCopied, setAddressCopied] = useState(false);
  const [auditLog, setAuditLog] = useState<DepositAddressAuditEntry[]>([]);
  const [auditCopied, setAuditCopied] = useState<string | null>(null);
  const [withdrawalSettings, setWithdrawalSettings] = useState<WithdrawalSettings | null>(null);
  const [withdrawalSaving, setWithdrawalSaving] = useState(false);
  const [nextPlanUpgradeSaving, setNextPlanUpgradeSaving] = useState(false);
  const [taskCompletionSaving, setTaskCompletionSaving] = useState(false);
  const [taskUpgradeSaving, setTaskUpgradeSaving] = useState(false);
  const [minCompletedTasksInput, setMinCompletedTasksInput] = useState('1');
  const [withdrawalMessage, setWithdrawalMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [minWithdrawalInput, setMinWithdrawalInput] = useState('');
  const [minWithdrawalSaving, setMinWithdrawalSaving] = useState(false);
  const [referralSettings, setReferralSettings] = useState<AdminReferralSettings | null>(null);
  const [referralSaving, setReferralSaving] = useState(false);
  const [referralMessage, setReferralMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [swapSettings, setSwapSettings] = useState<AdminSwapSettings | null>(null);
  const [swapLoadError, setSwapLoadError] = useState<string | null>(null);
  const [swapSchemaOutdated, setSwapSchemaOutdated] = useState(false);
  const [swapDraft, setSwapDraft] = useState<SwapSettingsFormInput>({
    swapsEnabled: true,
    rateMode: 'market',
    avxReferencePriceUsd: '1.00',
    mnxToTonRate: '1',
    tonToMnxRate: '1',
    feeType: 'fixed',
    swapFeeMnx: '0.1',
    swapFeeTon: '0.1',
    feePercentage: '0',
    minSwapAmount: '1',
    maxSwapAmount: '',
  });
  const [swapToggleSaving, setSwapToggleSaving] = useState(false);
  const [swapSaving, setSwapSaving] = useState(false);
  const [swapMessage, setSwapMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const syncSwapDraftFromSettings = useCallback((settingsRow: AdminSwapSettings) => {
    setSwapDraft({
      swapsEnabled: settingsRow.swaps_enabled,
      rateMode: settingsRow.rate_mode,
      avxReferencePriceUsd: formatUsdPrice(Number(settingsRow.avx_reference_price_usd ?? 1)),
      mnxToTonRate: String(settingsRow.mnx_to_ton_rate),
      tonToMnxRate: String(settingsRow.ton_to_mnx_rate),
      feeType: settingsRow.fee_type,
      swapFeeMnx: String(settingsRow.swap_fee_mnx),
      swapFeeTon: String(settingsRow.swap_fee_ton),
      feePercentage: String(settingsRow.fee_percentage),
      minSwapAmount: String(settingsRow.min_swap_amount),
      maxSwapAmount: settingsRow.max_swap_amount === null ? '' : String(settingsRow.max_swap_amount),
    });
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    const [telegram, taskRows, deposit, auditEntries, withdrawal, referral, swapResult] = await Promise.all([
      fetchTelegramStatus(),
      fetchAdminTasks(),
      fetchDepositSettings(),
      fetchDepositAddressAuditLog(),
      fetchWithdrawalSettings(),
      fetchReferralSettings(),
      fetchAdminSwapSettings(),
    ]);
    if (telegram.status) setStatus(telegram.status);
    const officialTask = selectOfficialChannelTask(taskRows);
    if (officialTask) {
      setChannelVerificationType(
        officialTask.verification_type === 'channel_join_request' ? 'channel_join_request' : 'channel_join',
      );
      setChannelId(officialTask.verification_channel_id ?? '');
      setChannelUsername(officialTask.verification_channel_username ?? '');
    }
    setTasks(taskRows);
    setDepositSettings(deposit);
    setDepositAddress(deposit?.ton_receiving_address ?? '');
    setAuditLog(auditEntries);
    setWithdrawalSettings(withdrawal);
    if (withdrawal) {
      setMinWithdrawalInput(String(withdrawal.minimum_withdrawal_ton));
      setMinCompletedTasksInput(String(withdrawal.minimum_completed_tasks ?? 1));
    }
    setReferralSettings(referral);
    setReferralMessage(null);
    setSwapSchemaOutdated(Boolean(swapResult.schemaOutdated));
    if (swapResult.settings) {
      setSwapSettings(swapResult.settings);
      setSwapLoadError(null);
      syncSwapDraftFromSettings(swapResult.settings);
      setSwapMessage(null);
    } else {
      setSwapSettings(null);
      setSwapLoadError(swapResult.error ?? 'Could not load swap settings.');
      setSwapMessage(swapResult.error ? { type: 'error', text: swapResult.error } : null);
    }
    setShowConfirm(false);
    setValidatedDetails(null);
    setMessage(telegram.error ? { type: 'error', text: telegram.error } : null);
    setLoading(false);
  }, [syncSwapDraftFromSettings]);

  useEffect(() => { void load(); }, [load]);

  const officialTask = selectOfficialChannelTask(tasks);
  const officialStatus = status?.channels.find(channel => channel.id === officialTask?.id);
  const webhookReady = Boolean(status?.webhook?.url?.endsWith('/functions/v1/telegram-webhook'));
  const botAdmin = officialStatus?.bot_status === 'administrator' || officialStatus?.bot_status === 'creator';
  const botPermissions = officialStatus?.bot_permissions;

  const saveChannel = async () => {
    if (!officialTask) {
      setMessage({ type: 'error', text: 'No official channel task could be found.' });
      return;
    }
    const trimmedChannelId = channelId.trim();
    if (!/^-?\d{5,20}$/.test(trimmedChannelId)) {
      setMessage({ type: 'error', text: 'Channel ID must be a numeric Telegram chat ID such as -1001234567890.' });
      return;
    }
    const normalizedUsername = channelUsername.trim().replace(/^@/, '');
    if (channelVerificationType === 'channel_join' && normalizedUsername && !/^[A-Za-z0-9_]{3,64}$/.test(normalizedUsername)) {
      setMessage({ type: 'error', text: 'Channel username must be a valid Telegram username.' });
      return;
    }
    setSaving(true);
    setMessage(null);
    const result = await updateAdminTask(
      officialTask.id,
      channelVerificationType === 'channel_join_request'
        ? {
            verificationType: 'channel_join_request',
            verificationChannelId: trimmedChannelId,
            verificationChannelUsername: null,
            ensureInviteLink: true,
          }
        : {
            verificationType: 'channel_join',
            verificationChannelId: trimmedChannelId,
            verificationChannelUsername: normalizedUsername || null,
          },
    );
    setSaving(false);
    if (result.error) {
      setMessage({ type: 'error', text: result.error });
      return;
    }
    setMessage({ type: 'success', text: 'Official channel settings and task Action URL saved. Existing records were preserved.' });
    await load();
  };

  const reconnectBot = async () => {
    setReconnecting(true);
    setMessage(null);
    const error = await configureTelegramBot();
    setReconnecting(false);
    if (error) {
      setMessage({ type: 'error', text: error });
      return;
    }
    setMessage({ type: 'success', text: 'Bot commands, descriptions, menu button, and webhook were refreshed without dropping pending updates.' });
    await load();
  };

  if (loading) return <div className="py-8 text-center text-gray-500">Loading settings...</div>;

  const handleCopyActiveAddress = async () => {
    if (!depositSettings) return;
    const copied = await copyText(depositSettings.ton_receiving_address);
    if (!copied) return;
    setAddressCopied(true);
    setTimeout(() => setAddressCopied(false), 2000);
  };

  const handleValidateDepositAddress = async () => {
    const trimmed = depositAddress.trim();
    if (!trimmed) {
      setDepositMessage({ type: 'error', text: 'Address cannot be empty.' });
      return;
    }
    if (trimmed === depositSettings?.ton_receiving_address) {
      setDepositMessage({ type: 'error', text: 'This is already the active address.' });
      return;
    }
    setDepositValidating(true);
    setDepositMessage(null);
    const result = await validateTonAddress(trimmed);
    setDepositValidating(false);
    if (!result.valid || !result.details) {
      setDepositMessage({ type: 'error', text: result.error ?? 'Invalid TON address.' });
      return;
    }
    setValidatedDetails(result.details);
    setShowConfirm(true);
  };

  const handleConfirmAndSave = async () => {
    const trimmed = depositAddress.trim();
    setDepositSaving(true);
    setDepositMessage(null);
    const result = await updateDepositSettings(trimmed, 'admin');
    setDepositSaving(false);
    if (result.error) {
      setShowConfirm(false);
      setValidatedDetails(null);
      setDepositMessage({ type: 'error', text: result.error });
      return;
    }
    if (result.settings) {
      setDepositSettings(result.settings);
      setDepositAddress(result.settings.ton_receiving_address);
    }
    setShowConfirm(false);
    setValidatedDetails(null);
    setDepositMessage({ type: 'success', text: 'Deposit address activated. New deposits will use this address automatically.' });
    void fetchDepositAddressAuditLog().then(setAuditLog);
  };

  const handleToggleFreeWithdrawal = async () => {
    if (!withdrawalSettings) return;
    setWithdrawalSaving(true);
    setWithdrawalMessage(null);
    const result = await updateFreeWithdrawal(!withdrawalSettings.free_withdrawal_enabled, 'admin');
    setWithdrawalSaving(false);
    if (result.error || !result.settings) {
      setWithdrawalMessage({ type: 'error', text: result.error ?? 'Could not update free withdrawal.' });
      return;
    }
    setWithdrawalSettings(result.settings);
    setWithdrawalMessage({
      type: 'success',
      text: result.settings.free_withdrawal_enabled
        ? 'Free withdrawal is ON. Eligible members can withdraw without a deposit from now on.'
        : 'Free withdrawal is OFF. The deposit requirement applies again from now on.',
    });
  };

  const handleToggleShowNextPlanUpgradeRequirement = async () => {
    if (!withdrawalSettings) return;
    setNextPlanUpgradeSaving(true);
    setWithdrawalMessage(null);
    const result = await updateShowNextPlanUpgradeRequirement(!withdrawalSettings.show_next_plan_upgrade_requirement, 'admin');
    setNextPlanUpgradeSaving(false);
    if (result.error || !result.settings) {
      setWithdrawalMessage({ type: 'error', text: result.error ?? 'Could not update plan upgrade requirement setting.' });
      return;
    }
    setWithdrawalSettings(result.settings);
    setWithdrawalMessage({
      type: 'success',
      text: result.settings.show_next_plan_upgrade_requirement
        ? 'Plan Upgrade Requirement is ON. Members below the highest active plan must upgrade to their next plan before withdrawing.'
        : 'Plan Upgrade Requirement is OFF. Existing withdrawal rules apply without plan upgrade blocking.',
    });
  };

  const parseMinCompletedTasks = (raw: string): number | null => {
    const trimmed = raw.trim();
    if (!/^\d+$/.test(trimmed)) return null;
    const parsed = Number(trimmed);
    return Number.isInteger(parsed) && parsed >= 1 && parsed <= 10000 ? parsed : null;
  };

  const handleToggleTaskCompletionRequirement = async () => {
    if (!withdrawalSettings) return;
    const minimumCompletedTasks = parseMinCompletedTasks(minCompletedTasksInput)
      ?? Math.max(1, Math.floor(Number(withdrawalSettings.minimum_completed_tasks ?? 1) || 1));
    setTaskCompletionSaving(true);
    setWithdrawalMessage(null);
    const result = await updateTaskCompletionRequirement(
      !withdrawalSettings.task_completion_requirement_enabled,
      minimumCompletedTasks,
      'admin',
    );
    setTaskCompletionSaving(false);
    if (result.error || !result.settings) {
      setWithdrawalMessage({ type: 'error', text: result.error ?? 'Could not update task completion requirement setting.' });
      return;
    }
    setWithdrawalSettings(result.settings);
    setMinCompletedTasksInput(String(result.settings.minimum_completed_tasks ?? minimumCompletedTasks));
    setWithdrawalMessage({
      type: 'success',
      text: result.settings.task_completion_requirement_enabled
        ? `Task Completion Requirement is ON. Members must complete at least ${result.settings.minimum_completed_tasks} ${result.settings.minimum_completed_tasks === 1 ? 'task' : 'tasks'} before withdrawing.`
        : 'Task Completion Requirement is OFF. Task completion no longer affects withdrawals.',
    });
  };

  const handleSaveTaskCompletionRequirement = async () => {
    if (!withdrawalSettings) return;
    const value = parseMinCompletedTasks(minCompletedTasksInput);
    if (value === null) {
      setWithdrawalMessage({ type: 'error', text: 'Minimum completed tasks must be a whole number between 1 and 10,000.' });
      return;
    }
    setTaskCompletionSaving(true);
    setWithdrawalMessage(null);
    const result = await updateTaskCompletionRequirement(
      withdrawalSettings.task_completion_requirement_enabled,
      value,
      'admin',
    );
    setTaskCompletionSaving(false);
    if (result.error || !result.settings) {
      setWithdrawalMessage({ type: 'error', text: result.error ?? 'Could not update minimum completed tasks.' });
      return;
    }
    setWithdrawalSettings(result.settings);
    setMinCompletedTasksInput(String(result.settings.minimum_completed_tasks ?? value));
    setWithdrawalMessage({ type: 'success', text: 'Minimum completed tasks updated.' });
  };

  const handleToggleTaskUpgradeRequirement = async () => {
    if (!withdrawalSettings) return;
    setTaskUpgradeSaving(true);
    setWithdrawalMessage(null);
    const result = await updateTaskUpgradeRequirement(!withdrawalSettings.task_upgrade_requirement_enabled, 'admin');
    setTaskUpgradeSaving(false);
    if (result.error || !result.settings) {
      setWithdrawalMessage({ type: 'error', text: result.error ?? 'Could not update task upgrade requirement setting.' });
      return;
    }
    setWithdrawalSettings(result.settings);
    setWithdrawalMessage({
      type: 'success',
      text: result.settings.task_upgrade_requirement_enabled
        ? 'Task Upgrade Requirement is ON. After satisfying any fixed task minimum, members must complete one additional eligible task until all eligible tasks are completed.'
        : 'Task Upgrade Requirement is OFF. Progressive task upgrade no longer blocks withdrawals.',
    });
  };

  const handleSaveMinWithdrawal = async () => {
    const value = parseFloat(minWithdrawalInput);
    if (!Number.isFinite(value) || value <= 0) {
      setWithdrawalMessage({ type: 'error', text: 'Minimum withdrawal must be greater than 0.' });
      return;
    }
    setMinWithdrawalSaving(true);
    setWithdrawalMessage(null);
    const result = await updateMinimumWithdrawal(value, 'admin');
    setMinWithdrawalSaving(false);
    if (result.error || !result.settings) {
      setWithdrawalMessage({ type: 'error', text: result.error ?? 'Could not update minimum withdrawal.' });
      return;
    }
    setWithdrawalSettings(result.settings);
    setMinWithdrawalInput(String(result.settings.minimum_withdrawal_ton));
    setWithdrawalMessage({ type: 'success', text: 'Minimum withdrawal updated.' });
  };

  const handleToggleReferralWalletRequirement = async () => {
    if (!referralSettings) return;
    setReferralSaving(true);
    setReferralMessage(null);
    const result = await updateReferralWalletConnectionRequirement(
      !referralSettings.wallet_connection_required,
      'admin',
    );
    setReferralSaving(false);
    if (result.error || !result.settings) {
      setReferralMessage({
        type: 'error',
        text: result.error ?? 'Could not update referral wallet connection requirement.',
      });
      return;
    }
    setReferralSettings(result.settings);
    setReferralMessage({
      type: 'success',
      text: result.settings.wallet_connection_required
        ? 'Referral Wallet Connection Requirement is ON. Referrals now appear and count toward tasks and rewards only after connecting a wallet for the first time.'
        : 'Referral Wallet Connection Requirement is OFF. Referrals count immediately when someone joins through a referral link.',
    });
  };

  const handleCancelConfirm = () => {
    setShowConfirm(false);
    setValidatedDetails(null);
  };

  const handleCopyAuditAddress = async (entryId: number, side: 'from' | 'to', address: string) => {
    const copied = await copyText(address);
    if (!copied) return;
    const copyKey = `${entryId}-${side}`;
    setAuditCopied(copyKey);
    setTimeout(() => setAuditCopied(current => current === copyKey ? null : current), 2000);
  };

  const isNumericFieldDifferent = (draftRaw: string, savedVal: number): boolean => {
    const trimmed = draftRaw.trim();
    if (!trimmed) return true;
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) return trimmed !== String(savedVal);
    return parsed !== Number(savedVal);
  };

  const isSwapDirty = swapSettings ? (
    swapDraft.rateMode !== swapSettings.rate_mode
    || isNumericFieldDifferent(swapDraft.avxReferencePriceUsd, swapSettings.avx_reference_price_usd)
    || isNumericFieldDifferent(swapDraft.mnxToTonRate, swapSettings.mnx_to_ton_rate)
    || isNumericFieldDifferent(swapDraft.tonToMnxRate, swapSettings.ton_to_mnx_rate)
    || swapDraft.feeType !== swapSettings.fee_type
    || isNumericFieldDifferent(swapDraft.swapFeeMnx, swapSettings.swap_fee_mnx)
    || isNumericFieldDifferent(swapDraft.swapFeeTon, swapSettings.swap_fee_ton)
    || isNumericFieldDifferent(swapDraft.feePercentage, swapSettings.fee_percentage)
    || isNumericFieldDifferent(swapDraft.minSwapAmount, swapSettings.min_swap_amount)
    || (swapSettings.max_swap_amount === null
      ? swapDraft.maxSwapAmount.trim() !== ''
      : isNumericFieldDifferent(swapDraft.maxSwapAmount, swapSettings.max_swap_amount))
  ) : false;

  const handleToggleSwapsEnabled = async () => {
    if (!swapSettings || swapToggleSaving || swapSaving) return;
    const nextEnabled = !swapSettings.swaps_enabled;
    setSwapToggleSaving(true);
    setSwapMessage(null);
    const result = await updateSwapsEnabled(nextEnabled, 'admin');
    setSwapToggleSaving(false);
    if (result.error || !result.settings) {
      setSwapMessage({
        type: 'error',
        text: result.error ?? 'Could not save swap status change. Reverted to last confirmed state.',
      });
      return;
    }
    const confirmed = result.settings;
    setSwapSettings(confirmed);
    setSwapDraft((prev) => ({ ...prev, swapsEnabled: confirmed.swaps_enabled }));
    invalidateSwapSettingsCache();
    setSwapMessage({
      type: 'success',
      text: confirmed.swaps_enabled
        ? 'Swaps are now ON. Both AVX → TON and TON → AVX swaps are enabled.'
        : 'Swaps are now OFF. Both AVX → TON and TON → AVX swaps are paused and rejected by the backend.',
    });
  };

  const handleSaveSwapSettings = async () => {
    if (!swapSettings || swapSaving || swapToggleSaving) return;
    const validation = validateAdminSwapSettingsForm({
      ...swapDraft,
      swapsEnabled: swapSettings.swaps_enabled,
    });
    if (!validation.ok) {
      setSwapMessage({ type: 'error', text: validation.error });
      return;
    }
    setSwapSaving(true);
    setSwapMessage(null);
    const result = await updateSwapSettings(validation.payload, 'admin');
    setSwapSaving(false);
    if (result.error || !result.settings) {
      setSwapMessage({ type: 'error', text: result.error ?? 'Could not save swap settings.' });
      return;
    }
    setSwapSettings(result.settings);
    syncSwapDraftFromSettings(result.settings);
    invalidateSwapSettingsCache();
    setSwapMessage({
      type: 'success',
      text: result.settings.swaps_enabled
        ? (result.settings.rate_mode === 'fixed'
          ? 'Swap settings saved. Custom fixed rates and fees now apply immediately in the Mini App.'
          : 'Swap settings saved. Live market rates and updated settings now apply immediately in the Mini App.')
        : 'Swap settings saved. Swaps remain OFF until re-enabled above.',
    });
  };

  const handleCancelSwapSettings = () => {
    if (swapSettings) {
      syncSwapDraftFromSettings(swapSettings);
    }
    setSwapMessage(null);
  };

  const handleFillInverseRate = () => {
    const parsed = Number(swapDraft.mnxToTonRate.trim());
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    const inverse = Math.round((1 / parsed) * 1_000_000) / 1_000_000;
    if (inverse >= 0.000001 && inverse <= 1_000_000) {
      setSwapDraft((prev) => ({ ...prev, tonToMnxRate: String(inverse) }));
      setSwapMessage(null);
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader title="Wallet Deposit Address Configuration" />
      {depositMessage && <div className={`rounded-xl border px-3 py-2 text-xs ${depositMessage.type === 'error' ? 'border-red-500/20 bg-red-500/10 text-red-300' : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-400'}`}>{depositMessage.text}</div>}

      <div className="xvn-surface-panel rounded-xl p-4">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-white">TON Deposit Receiving Address</h3>
            <p className="mt-1 text-xs text-gray-500">This is the wallet address where users send TON for deposits. It is used everywhere in the app and for on-chain verification.</p>
          </div>
          <Wallet size={20} className={depositSettings ? 'text-xvn-volt' : 'text-gray-600'} />
        </div>

        {depositSettings && isPlaceholderTonAddress(depositSettings.ton_receiving_address) && (
          <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200">
            <AlertTriangle size={16} className="mt-0.5 flex-shrink-0 text-red-400" />
            <span>
              The active deposit receiving address is an unconfigured placeholder or legacy address. Deposits are blocked in the app until you activate a valid XEVION TON wallet address below.
            </span>
          </div>
        )}

        {depositSettings && (
          <div className="mb-4">
            <label className="mb-1 block text-[11px] text-gray-500">Currently active address</label>
            <div className="flex items-center gap-2">
              <code className="flex-1 truncate rounded-xl border xvn-hairline-border bg-[var(--xvn-surface-inset)] px-3 py-2.5 text-xs text-xvn-volt font-mono">{depositSettings.ton_receiving_address}</code>
              <button
                onClick={() => void handleCopyActiveAddress()}
                className={`flex items-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-semibold transition-colors ${
                  addressCopied
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                    : 'xvn-hairline-border bg-[var(--xvn-surface-inset)] text-gray-400 hover:text-gray-200'
                }`}
                title="Copy full active address"
              >
                {addressCopied ? <Check size={14} /> : <Copy size={14} />}
                {addressCopied ? 'Copied' : 'Copy'}
              </button>
            </div>
            {addressCopied && <p className="mt-1 text-[10px] text-emerald-400">Copied successfully to clipboard.</p>}
            <div className="mt-3 space-y-2 text-xs">
              <StatusRow label="Last updated" value={depositSettings.updated_at ? formatDateTime(depositSettings.updated_at) : 'Never'} good />
              <StatusRow label="Updated by" value={depositSettings.updated_by ?? 'Unknown'} good />
            </div>
          </div>
        )}

        {!showConfirm ? (
          <>
            <label className="mb-1 block text-[11px] text-gray-500">New TON receiving address</label>
            <input
              value={depositAddress}
              onChange={event => { setDepositAddress(event.target.value); setDepositMessage(null); }}
              placeholder="UQ... (48 character TON address)"
              className="w-full rounded-xl border xvn-hairline-border bg-[var(--xvn-surface-input)] px-3 py-2.5 text-sm text-white outline-none focus:border-xvn-teal/60"
            />
            <p className="mt-2 rounded-xl border border-yellow-400/20 bg-yellow-400/5 p-3 text-[11px] leading-relaxed text-yellow-200/80">
              The address will be validated and confirmed before activation. Existing deposits, transaction history, and balances are not affected. Deposits sent to a wrong address cannot be recovered.
            </p>
            <button
              onClick={() => void handleValidateDepositAddress()}
              disabled={depositValidating || !depositAddress.trim()}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-xvn-teal/40 bg-xvn-teal/15 py-3 text-sm font-semibold text-xvn-volt disabled:opacity-50"
            >
              {depositValidating ? <RefreshCw size={15} className="animate-spin" /> : <ShieldCheck size={15} />}
              {depositValidating ? 'Validating...' : 'Validate Address'}
            </button>
          </>
        ) : (
          <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-4">
            <div className="mb-3 flex items-center gap-2">
              <ShieldCheck size={16} className="text-emerald-400" />
              <h4 className="text-sm font-semibold text-emerald-400">Address Validation Passed</h4>
            </div>
            <p className="mb-3 text-xs text-gray-400">Please confirm the new deposit receiving address below before activating it.</p>
            <div className="mb-3 space-y-2 rounded-xl border xvn-hairline-border bg-[var(--xvn-surface-inset)] p-3">
              <div className="text-[10px] text-gray-500">Full address</div>
              <code className="block break-all text-xs text-white font-mono">{depositAddress.trim()}</code>
            </div>
            {validatedDetails && (
              <div className="mb-4 space-y-2 text-xs">
                <StatusRow label="Network" value="TON Mainnet" good />
                <StatusRow label="Address type" value={validatedDetails.isBounceable ? 'Bounceable' : 'Non-bounceable'} good />
                <StatusRow label="Workchain" value={String(validatedDetails.workchain)} good />
              </div>
            )}
            <div className="flex gap-3">
              <button
                onClick={() => void handleCancelConfirm()}
                disabled={depositSaving}
                className="flex-1 flex items-center justify-center gap-2 rounded-xl border xvn-hairline-border bg-[var(--xvn-surface-inset)] py-3 text-sm font-semibold text-gray-400 disabled:opacity-50"
              >
                <X size={15} />
                Cancel
              </button>
              <button
                onClick={() => void handleConfirmAndSave()}
                disabled={depositSaving}
                className="flex-1 flex items-center justify-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/15 py-3 text-sm font-semibold text-emerald-400 disabled:opacity-50"
              >
                {depositSaving ? <RefreshCw size={15} className="animate-spin" /> : <Check size={15} />}
                {depositSaving ? 'Activating...' : 'Confirm & Activate'}
              </button>
            </div>
          </div>
        )}
      </div>

      {auditLog.length > 0 && (
        <div className="xvn-surface-panel rounded-xl p-4">
          <div className="mb-4 flex items-center gap-2">
            <History size={18} className="text-xvn-volt" />
            <h3 className="text-base font-semibold text-white">Address Change History</h3>
          </div>
          <div className="space-y-3">
            {auditLog.map((entry) => (
              <div key={entry.id} className="rounded-xl border xvn-hairline-border bg-[var(--xvn-surface-inset)] p-3">
                <div className="flex items-center justify-between gap-3 mb-2">
                  <span className="text-[10px] text-gray-500">{formatDateTime(entry.changed_at)}</span>
                  <span className="text-[10px] text-gray-500">by {entry.updated_by ?? 'Unknown'}</span>
                </div>
                <div className="space-y-1.5">
                  {entry.old_address ? (
                    <div className="flex items-start gap-2">
                      <span className="text-[10px] text-gray-600 mt-0.5 flex-shrink-0">From</span>
                      <code className="min-w-0 flex-1 break-all text-[11px] text-gray-400 font-mono">{entry.old_address}</code>
                      <button
                        onClick={() => void handleCopyAuditAddress(entry.id, 'from', entry.old_address as string)}
                        className="flex flex-shrink-0 items-center gap-1 rounded-lg border xvn-hairline-border bg-[var(--xvn-surface-subtle)] px-2 py-1 text-[10px] text-gray-400 transition-colors hover:text-gray-200"
                        title="Copy previous address"
                      >
                        {auditCopied === `${entry.id}-from` ? <Check size={12} /> : <Copy size={12} />}
                        {auditCopied === `${entry.id}-from` ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  ) : (
                    <div className="text-[10px] text-gray-600">Initial address</div>
                  )}
                  <div className="flex items-start gap-2">
                    <span className="text-[10px] text-emerald-400 mt-0.5 flex-shrink-0">To</span>
                    <code className="min-w-0 flex-1 break-all text-[11px] text-emerald-400 font-mono">{entry.new_address}</code>
                    <button
                      onClick={() => void handleCopyAuditAddress(entry.id, 'to', entry.new_address)}
                      className="flex flex-shrink-0 items-center gap-1 rounded-lg border border-emerald-500/25 bg-emerald-500/5 px-2 py-1 text-[10px] text-emerald-400 transition-colors hover:bg-emerald-500/10"
                      title="Copy new address"
                    >
                      {auditCopied === `${entry.id}-to` ? <Check size={12} /> : <Copy size={12} />}
                      {auditCopied === `${entry.id}-to` ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <SectionHeader title="Withdrawal Settings" />
      {withdrawalMessage && <div className={`rounded-xl border px-3 py-2 text-xs ${withdrawalMessage.type === 'error' ? 'border-red-500/20 bg-red-500/10 text-red-300' : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-400'}`}>{withdrawalMessage.text}</div>}

      <div className="xvn-surface-panel rounded-xl p-4">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-white">Free Withdrawal</h3>
            <p className="mt-1 text-xs text-gray-500">When ON, members can withdraw without meeting the deposit requirement. The minimum withdrawal always applies. When OFF, the deposit requirement applies.</p>
          </div>
          <Wallet size={20} className={withdrawalSettings?.free_withdrawal_enabled ? 'text-emerald-400' : 'text-gray-600'} />
        </div>

        <div className="mb-4 space-y-2 text-xs">
          <StatusRow label="Current status" value={withdrawalSettings ? (withdrawalSettings.free_withdrawal_enabled ? 'ON - no deposit required' : 'OFF - deposit required') : 'Not loaded'} good={Boolean(withdrawalSettings?.free_withdrawal_enabled)} />
          {withdrawalSettings && <StatusRow label="Last updated" value={withdrawalSettings.updated_at ? formatDateTime(withdrawalSettings.updated_at) : 'Never'} good />}
          {withdrawalSettings && <StatusRow label="Updated by" value={withdrawalSettings.updated_by ?? 'Unknown'} good />}
        </div>

        <div className="flex items-center justify-between rounded-xl border xvn-hairline-border bg-[var(--xvn-surface-inset)] px-3 py-3">
          <span className="text-xs text-gray-300">Allow withdrawals without a deposit</span>
          <button
            type="button"
            onClick={() => void handleToggleFreeWithdrawal()}
            disabled={withdrawalSaving || !withdrawalSettings}
            aria-pressed={Boolean(withdrawalSettings?.free_withdrawal_enabled)}
            aria-label="Toggle free withdrawal"
            className={`relative h-6 w-11 rounded-full transition-colors disabled:opacity-50 ${withdrawalSettings?.free_withdrawal_enabled ? 'bg-xvn-teal' : 'bg-gray-600'}`}
          >
            <span className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white transition-transform ${withdrawalSettings?.free_withdrawal_enabled ? 'translate-x-5' : ''}`} />
          </button>
        </div>
      </div>

      <div className="xvn-surface-panel rounded-xl p-4">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-white">Minimum Withdrawal</h3>
            <p className="mt-1 text-xs text-gray-500">The minimum TON amount a member can withdraw in a single request. Changes take effect immediately for all new withdrawal requests.</p>
          </div>
          <ArrowUpFromLine size={20} className="text-xvn-volt" />
        </div>

        <div className="mb-4 space-y-2 text-xs">
          <StatusRow label="Current minimum" value={withdrawalSettings ? `${formatBalance(withdrawalSettings.minimum_withdrawal_ton)} TON` : 'Not loaded'} good />
        </div>

        <label className="mb-1 block text-[11px] text-gray-500">New minimum (TON)</label>
        <div className="flex gap-2">
          <input
            type="number"
            inputMode="decimal"
            value={minWithdrawalInput}
            onChange={(e) => setMinWithdrawalInput(e.target.value)}
            placeholder={withdrawalSettings ? String(withdrawalSettings.minimum_withdrawal_ton) : 'Enter amount'}
            className="flex-1 rounded-xl border xvn-hairline-border bg-[var(--xvn-surface-input)] px-3 py-2.5 text-sm text-white outline-none focus:border-xvn-teal/60"
          />
          <button
            type="button"
            onClick={() => void handleSaveMinWithdrawal()}
            disabled={minWithdrawalSaving || !minWithdrawalInput.trim()}
            className="flex items-center gap-2 rounded-xl border border-xvn-teal/40 bg-xvn-teal/15 px-4 py-2.5 text-sm font-semibold text-xvn-volt disabled:opacity-50"
          >
            {minWithdrawalSaving ? <RefreshCw size={15} className="animate-spin" /> : <Save size={15} />}
            {minWithdrawalSaving ? 'Saving...' : 'Save'}
          </button>
        </div>
      </div>

      {withdrawalSettings?.taskCompletionSchemaOutdated && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-2.5 text-xs text-amber-300">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
          <span className="leading-relaxed">
            Database migration <code className="font-mono">20261220000000_task_completion_withdrawal_requirement.sql</code> is pending. Apply it before enabling Task Completion Requirement.
          </span>
        </div>
      )}

      <div className="xvn-surface-panel rounded-xl p-4">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-white">Task Completion Requirement</h3>
            <p className="mt-1 text-xs text-gray-500">When ON, members must complete at least the configured number of tasks before withdrawing. When OFF, task completion does not affect withdrawals.</p>
          </div>
          <CheckSquare size={20} className={withdrawalSettings?.task_completion_requirement_enabled ? 'text-emerald-400' : 'text-gray-600'} />
        </div>

        <div className="mb-4 space-y-2 text-xs">
          <StatusRow
            label="Current status"
            value={withdrawalSettings ? (withdrawalSettings.task_completion_requirement_enabled ? 'ON - tasks required' : 'OFF - not required') : 'Not loaded'}
            good={Boolean(withdrawalSettings?.task_completion_requirement_enabled)}
          />
          <StatusRow
            label="Minimum completed tasks"
            value={withdrawalSettings ? `${withdrawalSettings.minimum_completed_tasks} ${withdrawalSettings.minimum_completed_tasks === 1 ? 'task' : 'tasks'}` : 'Not loaded'}
            good
          />
          {withdrawalSettings && <StatusRow label="Last updated" value={withdrawalSettings.updated_at ? formatDateTime(withdrawalSettings.updated_at) : 'Never'} good />}
        </div>

        <div className="flex items-center justify-between gap-3 rounded-xl border xvn-hairline-border bg-[var(--xvn-surface-inset)] px-3 py-3">
          <span className="text-xs text-gray-300">Require task completion</span>
          <button
            type="button"
            onClick={() => void handleToggleTaskCompletionRequirement()}
            disabled={taskCompletionSaving || withdrawalSaving || !withdrawalSettings}
            aria-pressed={Boolean(withdrawalSettings?.task_completion_requirement_enabled)}
            aria-label="Toggle task completion requirement"
            className={`relative h-6 w-11 rounded-full transition-colors disabled:opacity-50 ${withdrawalSettings?.task_completion_requirement_enabled ? 'bg-xvn-teal' : 'bg-gray-600'}`}
          >
            <span className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white transition-transform ${withdrawalSettings?.task_completion_requirement_enabled ? 'translate-x-5' : ''}`} />
          </button>
        </div>

        <label className="mb-1 mt-3 block text-[11px] text-gray-500">Minimum Completed Tasks</label>
        <div className="flex gap-2">
          <input
            type="number"
            min={1}
            max={10000}
            step={1}
            inputMode="numeric"
            value={minCompletedTasksInput}
            onChange={(e) => setMinCompletedTasksInput(e.target.value)}
            placeholder={withdrawalSettings ? String(withdrawalSettings.minimum_completed_tasks) : '1'}
            className="flex-1 rounded-xl border xvn-hairline-border bg-[var(--xvn-surface-input)] px-3 py-2.5 text-sm text-white outline-none focus:border-xvn-teal/60"
          />
          <button
            type="button"
            onClick={() => void handleSaveTaskCompletionRequirement()}
            disabled={taskCompletionSaving || !withdrawalSettings || !minCompletedTasksInput.trim()}
            className="flex items-center gap-2 rounded-xl border border-xvn-teal/40 bg-xvn-teal/15 px-4 py-2.5 text-sm font-semibold text-xvn-volt disabled:opacity-50"
          >
            {taskCompletionSaving ? <RefreshCw size={15} className="animate-spin" /> : <Save size={15} />}
            {taskCompletionSaving ? 'Saving...' : 'Save'}
          </button>
        </div>
      </div>

      {withdrawalSettings?.taskUpgradeSchemaOutdated && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-2.5 text-xs text-amber-300">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
          <span className="leading-relaxed">
            Database migration <code className="font-mono">20261221000000_task_upgrade_withdrawal_requirement.sql</code> is pending. Apply it before enabling Task Upgrade Requirement.
          </span>
        </div>
      )}

      <div className="xvn-surface-panel rounded-xl p-4">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-white">Task Upgrade Requirement</h3>
            <p className="mt-1 text-xs text-gray-500">When ON, after satisfying the fixed Task Completion Requirement, members must complete one additional eligible task beyond their current completed count until all eligible tasks are completed.</p>
          </div>
          <TrendingUp size={20} className={withdrawalSettings?.task_upgrade_requirement_enabled ? 'text-emerald-400' : 'text-gray-600'} />
        </div>

        <div className="mb-4 space-y-2 text-xs">
          <StatusRow
            label="Current status"
            value={withdrawalSettings ? (withdrawalSettings.task_upgrade_requirement_enabled ? 'ON - progressive task upgrade required' : 'OFF - not required') : 'Not loaded'}
            good={Boolean(withdrawalSettings?.task_upgrade_requirement_enabled)}
          />
          {withdrawalSettings && <StatusRow label="Last updated" value={withdrawalSettings.updated_at ? formatDateTime(withdrawalSettings.updated_at) : 'Never'} good />}
        </div>

        <div className="flex items-center justify-between gap-3 rounded-xl border xvn-hairline-border bg-[var(--xvn-surface-inset)] px-3 py-3">
          <span className="text-xs text-gray-300">Require task upgrade</span>
          <button
            type="button"
            onClick={() => void handleToggleTaskUpgradeRequirement()}
            disabled={taskUpgradeSaving || withdrawalSaving || !withdrawalSettings}
            aria-pressed={Boolean(withdrawalSettings?.task_upgrade_requirement_enabled)}
            aria-label="Toggle task upgrade requirement"
            className={`relative h-6 w-11 rounded-full transition-colors disabled:opacity-50 ${withdrawalSettings?.task_upgrade_requirement_enabled ? 'bg-xvn-teal' : 'bg-gray-600'}`}
          >
            <span className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white transition-transform ${withdrawalSettings?.task_upgrade_requirement_enabled ? 'translate-x-5' : ''}`} />
          </button>
        </div>
      </div>

      {withdrawalSettings?.schemaOutdated && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-2.5 text-xs text-amber-300">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
          <span className="leading-relaxed">
            Database migration <code className="font-mono">20261210000000_show_next_plan_upgrade_requirement.sql</code> is pending. Apply it before enabling Plan Upgrade Requirement.
          </span>
        </div>
      )}

      <div className="xvn-surface-panel rounded-xl p-4">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-white">Plan Upgrade Requirement</h3>
            <p className="mt-1 text-xs text-gray-500">When ON, members must upgrade to their next active plan tier before withdrawing (members on the highest active plan are never blocked). When OFF, existing withdrawal rules apply.</p>
          </div>
          <TrendingUp size={20} className={withdrawalSettings?.show_next_plan_upgrade_requirement ? 'text-emerald-400' : 'text-gray-600'} />
        </div>

        <div className="mb-4 space-y-2 text-xs">
          <StatusRow
            label="Current status"
            value={withdrawalSettings ? (withdrawalSettings.show_next_plan_upgrade_requirement ? 'ON - upgrade required' : 'OFF - not required') : 'Not loaded'}
            good={Boolean(withdrawalSettings?.show_next_plan_upgrade_requirement)}
          />
          {withdrawalSettings && <StatusRow label="Last updated" value={withdrawalSettings.updated_at ? formatDateTime(withdrawalSettings.updated_at) : 'Never'} good />}
        </div>

        <div className="flex items-center justify-between gap-3 rounded-xl border xvn-hairline-border bg-[var(--xvn-surface-inset)] px-3 py-3">
          <span className="text-xs text-gray-300">Require plan upgrade</span>
          <button
            type="button"
            onClick={() => void handleToggleShowNextPlanUpgradeRequirement()}
            disabled={nextPlanUpgradeSaving || withdrawalSaving || !withdrawalSettings}
            aria-pressed={Boolean(withdrawalSettings?.show_next_plan_upgrade_requirement)}
            aria-label="Toggle plan upgrade requirement"
            className={`relative h-6 w-11 rounded-full transition-colors disabled:opacity-50 ${withdrawalSettings?.show_next_plan_upgrade_requirement ? 'bg-xvn-teal' : 'bg-gray-600'}`}
          >
            <span className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white transition-transform ${withdrawalSettings?.show_next_plan_upgrade_requirement ? 'translate-x-5' : ''}`} />
          </button>
        </div>
      </div>

      <SectionHeader title="Referral Settings" />

      {referralMessage && (
        <div
          role="status"
          className={`flex items-start gap-2 rounded-xl border px-3 py-2.5 text-xs ${
            referralMessage.type === 'error'
              ? 'border-red-500/25 bg-red-500/10 text-red-300'
              : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-400'
          }`}
        >
          {referralMessage.type === 'error' ? <AlertTriangle size={14} className="mt-0.5 shrink-0" /> : <CheckCircle2 size={14} className="mt-0.5 shrink-0" />}
          <span className="leading-relaxed">{referralMessage.text}</span>
        </div>
      )}

      {referralSettings?.schemaOutdated && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-2.5 text-xs text-amber-300">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
          <span className="leading-relaxed">
            Database migration <code className="font-mono">20261223000000_referral_wallet_connection_requirement.sql</code> is pending. Apply it before enabling Referral Wallet Connection Requirement.
          </span>
        </div>
      )}

      <div className="xvn-surface-panel rounded-xl p-4">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-white">Referral Wallet Connection Requirement</h3>
            <p className="mt-1 text-xs text-gray-500">
              When OFF, referrals count immediately when someone joins through a referral link. When ON, a referral counts, appears in Referral History, and unlocks referral tasks and rewards only after the referred user connects a wallet for the first time.
            </p>
          </div>
          <Wallet size={20} className={referralSettings?.wallet_connection_required ? 'text-emerald-400' : 'text-gray-600'} />
        </div>

        <div className="mb-4 space-y-2 text-xs">
          <StatusRow
            label="Current status"
            value={referralSettings ? (referralSettings.wallet_connection_required ? 'ON - first wallet connection required' : 'OFF - counts on join') : 'Not loaded'}
            good={Boolean(referralSettings?.wallet_connection_required)}
          />
          {referralSettings && <StatusRow label="Last updated" value={referralSettings.updated_at ? formatDateTime(referralSettings.updated_at) : 'Never'} good />}
        </div>

        <div className="flex items-center justify-between gap-3 rounded-xl border xvn-hairline-border bg-[var(--xvn-surface-inset)] px-3 py-3">
          <span className="text-xs text-gray-300">Require wallet connection for referrals</span>
          <button
            type="button"
            onClick={() => void handleToggleReferralWalletRequirement()}
            disabled={referralSaving || !referralSettings || Boolean(referralSettings?.schemaOutdated)}
            aria-pressed={Boolean(referralSettings?.wallet_connection_required)}
            aria-label="Toggle referral wallet connection requirement"
            className={`relative h-6 w-11 rounded-full transition-colors disabled:opacity-50 ${referralSettings?.wallet_connection_required ? 'bg-xvn-teal' : 'bg-gray-600'}`}
          >
            <span className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white transition-transform ${referralSettings?.wallet_connection_required ? 'translate-x-5' : ''}`} />
          </button>
        </div>
      </div>

      <SectionHeader title="Swap Settings" />

      {swapMessage && (
        <div
          role="status"
          className={`flex items-start gap-2 rounded-xl border px-3 py-2.5 text-xs ${
            swapMessage.type === 'error'
              ? 'border-red-500/25 bg-red-500/10 text-red-300'
              : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-400'
          }`}
        >
          {swapMessage.type === 'error' ? <AlertTriangle size={14} className="mt-0.5 shrink-0" /> : <CheckCircle2 size={14} className="mt-0.5 shrink-0" />}
          <span className="leading-relaxed">{swapMessage.text}</span>
        </div>
      )}

      {swapSchemaOutdated && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-2.5 text-xs text-amber-300">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
          <span className="leading-relaxed">
            Database migration <code className="font-mono">20261208000000_add_avx_reference_price_usd.sql</code> is pending. Swap Status ON/OFF works now; apply the migration before saving a custom AVX Reference Price (USD).
          </span>
        </div>
      )}

      {!swapSettings ? (
        <div className="xvn-surface-panel rounded-xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="space-y-1">
            <div className="text-sm font-semibold text-white">Swap Settings Unavailable</div>
            <p className="text-xs text-gray-400">{swapLoadError ?? 'Unable to verify saved swap settings from the database.'}</p>
          </div>
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-xvn-teal/40 bg-xvn-teal/15 px-4 py-2 text-xs font-semibold text-xvn-volt"
          >
            <RefreshCw size={14} />
            Retry
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Swap Status + Current Saved Values Card */}
          <div className="xvn-surface-panel rounded-xl overflow-hidden xvn-divide-hairline">
            {/* Swap Status Bar */}
            <div className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
                  swapSettings.swaps_enabled
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                    : 'border-orange-400/30 bg-orange-400/10 text-orange-400'
                }`}>
                  <ArrowLeftRight size={17} />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold text-white">Swap Status</h3>
                    <span className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${
                      swapSettings.swaps_enabled
                        ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                        : 'border-orange-400/30 bg-orange-400/10 text-orange-400'
                    }`}>
                      {swapSettings.swaps_enabled ? 'ON · Active' : 'OFF · Paused'}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-gray-400 leading-snug">
                    Saves directly to the database. When OFF, both AVX → TON and TON → AVX swaps are blocked.
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 border-t xvn-hairline-border pt-2.5 sm:border-t-0 sm:pt-0">
                <span className="text-xs font-medium text-gray-300">
                  {swapToggleSaving ? 'Saving...' : 'Enable swaps'}
                </span>
                <div className="flex items-center gap-2">
                  <span className={`text-xs font-bold tabular-nums ${swapSettings.swaps_enabled ? 'text-emerald-400' : 'text-gray-400'}`}>
                    {swapSettings.swaps_enabled ? 'ON' : 'OFF'}
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={swapSettings.swaps_enabled}
                    aria-label="Enable swaps"
                    onClick={() => void handleToggleSwapsEnabled()}
                    disabled={swapToggleSaving || swapSaving}
                    className={`relative inline-flex h-7 w-12 min-w-[48px] items-center rounded-full transition-colors focus:outline-none disabled:opacity-50 ${
                      swapSettings.swaps_enabled ? 'bg-emerald-600' : 'bg-gray-600'
                    }`}
                  >
                    <span
                      className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                        swapSettings.swaps_enabled ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
              </div>
            </div>

            {/* Current Saved Values Ledger */}
            <div className="p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-gray-300">Current Saved Values</h4>
                <span className="text-[10px] font-medium text-gray-500">Confirmed DB state</span>
              </div>
              <div className="xvn-divide-hairline text-xs tabular-nums">
                <div className="flex items-center justify-between gap-3 py-2">
                  <span className="text-gray-400">Swap Status</span>
                  <span className={`font-semibold ${swapSettings.swaps_enabled ? 'text-emerald-400' : 'text-orange-400'}`}>
                    {swapSettings.swaps_enabled ? 'ON · Enabled' : 'OFF · Paused'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 py-2">
                  <span className="text-gray-400">Rate Source</span>
                  <span className="font-semibold text-white">
                    {swapSettings.rate_mode === 'market' ? 'Live Market Price' : 'Custom Fixed Rates'}
                  </span>
                </div>
                {swapSettings.rate_mode === 'market' ? (
                  <>
                    <div className="flex items-center justify-between gap-3 py-2">
                      <span className="text-gray-400">AVX Reference USD</span>
                      <span className="font-semibold text-xvn-volt">${formatUsdPrice(swapSettings.avx_reference_price_usd)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-3 py-2">
                      <span className="text-gray-400">Live Market Formula</span>
                      <span className="text-right text-[11px] font-medium text-gray-200">
                        ${formatUsdPrice(swapSettings.avx_reference_price_usd)} / TON_USD &amp; inverse
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-3 py-2">
                      <span className="text-gray-500">Stored Fixed Fallback</span>
                      <span className="text-[11px] text-gray-500">
                        Inactive ({formatBalance(swapSettings.mnx_to_ton_rate)} / {formatBalance(swapSettings.ton_to_mnx_rate)})
                      </span>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex items-center justify-between gap-3 py-2">
                      <span className="text-gray-400">AVX → TON Fixed</span>
                      <span className="font-semibold text-white">1 AVX = {formatBalance(swapSettings.mnx_to_ton_rate)} TON</span>
                    </div>
                    <div className="flex items-center justify-between gap-3 py-2">
                      <span className="text-gray-400">TON → AVX Fixed</span>
                      <span className="font-semibold text-white">1 TON = {formatBalance(swapSettings.ton_to_mnx_rate)} AVX</span>
                    </div>
                    <div className="flex items-center justify-between gap-3 py-2">
                      <span className="text-gray-500">AVX Reference USD</span>
                      <span className="text-[11px] text-gray-500">
                        Inactive (${formatUsdPrice(swapSettings.avx_reference_price_usd)})
                      </span>
                    </div>
                  </>
                )}
                <div className="flex items-center justify-between gap-3 py-2">
                  <span className="text-gray-400">Swap Fee</span>
                  <span className="font-semibold text-white">
                    {swapSettings.fee_type === 'percentage'
                      ? `${swapSettings.fee_percentage}%`
                      : `${formatBalance(swapSettings.swap_fee_mnx)} AVX / ${formatBalance(swapSettings.swap_fee_ton)} TON`}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 py-2">
                  <span className="text-gray-400">Swap Limits</span>
                  <span className="font-semibold text-white">
                    {formatBalance(swapSettings.min_swap_amount)} min · {swapSettings.max_swap_amount === null ? 'No limit' : `${formatBalance(swapSettings.max_swap_amount)} max`}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 py-2">
                  <span className="text-gray-400">Last Updated</span>
                  <span className="text-gray-200">{swapSettings.updated_at ? formatDateTime(swapSettings.updated_at) : 'Default'}</span>
                </div>
                <div className="flex items-center justify-between gap-3 pt-2">
                  <span className="text-gray-400">Updated By</span>
                  <span className="font-semibold text-xvn-volt">{swapSettings.updated_by ?? 'System'}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Configuration Controls */}
          <div className="xvn-surface-panel rounded-xl overflow-hidden xvn-divide-hairline">
              {/* Exchange Rate Source */}
              <div className="p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-gray-300">Exchange Rate Source</h4>
                  <span className={`text-[11px] font-semibold ${swapDraft.rateMode === 'market' ? 'text-xvn-volt' : 'text-amber-300'}`}>
                    {swapDraft.rateMode === 'market' ? 'Live Market Price' : 'Custom Fixed Rates'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => { setSwapDraft((prev) => ({ ...prev, rateMode: 'market' })); setSwapMessage(null); }}
                    disabled={swapSaving || swapToggleSaving}
                    className={`min-h-[42px] rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                      swapDraft.rateMode === 'market'
                        ? 'border-xvn-teal/60 bg-xvn-teal/15 text-xvn-volt'
                        : 'xvn-hairline-border bg-[var(--xvn-surface-inset)] text-gray-400 hover:text-gray-200'
                    }`}
                  >
                    Live Market Price
                  </button>
                  <button
                    type="button"
                    onClick={() => { setSwapDraft((prev) => ({ ...prev, rateMode: 'fixed' })); setSwapMessage(null); }}
                    disabled={swapSaving || swapToggleSaving}
                    className={`min-h-[42px] rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                      swapDraft.rateMode === 'fixed'
                        ? 'border-amber-400/50 bg-amber-400/15 text-amber-300'
                        : 'xvn-hairline-border bg-[var(--xvn-surface-inset)] text-gray-400 hover:text-gray-200'
                    }`}
                  >
                    Custom Fixed Rates
                  </button>
                </div>

                {swapDraft.rateMode === 'market' ? (
                  <div className="space-y-2.5 pt-1">
                    <div>
                      <label htmlFor="avx-reference-price-usd" className="mb-1 flex items-center justify-between text-[11px] font-medium text-gray-300">
                        <span>AVX Reference Price (USD)</span>
                        <span className="text-[10px] text-gray-500">TON/USD stays live</span>
                      </label>
                      <div className="relative">
                        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-medium text-gray-400">$</span>
                        <input
                          id="avx-reference-price-usd"
                          type="number"
                          step="any"
                          inputMode="decimal"
                          placeholder="1.00"
                          value={swapDraft.avxReferencePriceUsd}
                          onChange={(e) => { setSwapDraft((prev) => ({ ...prev, avxReferencePriceUsd: e.target.value })); setSwapMessage(null); }}
                          disabled={swapSaving || swapToggleSaving}
                          className="w-full rounded-xl border xvn-hairline-border bg-[var(--xvn-surface-input)] pl-7 pr-3 py-2 text-sm tabular-nums text-white outline-none focus:border-xvn-teal/60 disabled:opacity-50"
                        />
                      </div>
                      <p className="mt-1 text-[11px] text-gray-500 leading-snug">
                        AVX → TON = AVX USD / Live TON USD · TON → AVX = Live TON USD / AVX USD
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border xvn-hairline-border bg-[var(--xvn-surface-inset)] px-3 py-2 text-[11px] text-gray-400">
                      <span>Custom fixed rates inactive (1 AVX = {swapDraft.mnxToTonRate || '1'} TON · 1 TON = {swapDraft.tonToMnxRate || '1'} AVX)</span>
                      <button
                        type="button"
                        onClick={() => { setSwapDraft((prev) => ({ ...prev, rateMode: 'fixed' })); setSwapMessage(null); }}
                        disabled={swapSaving || swapToggleSaving}
                        className="font-semibold text-xvn-volt hover:underline disabled:opacity-50"
                      >
                        Switch to Custom Fixed Rates
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5 pt-1">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-gray-300">AVX → TON Rate (1 AVX = ? TON)</label>
                        <input
                          type="number"
                          step="any"
                          inputMode="decimal"
                          value={swapDraft.mnxToTonRate}
                          onChange={(e) => { setSwapDraft((prev) => ({ ...prev, mnxToTonRate: e.target.value })); setSwapMessage(null); }}
                          disabled={swapSaving || swapToggleSaving}
                          className="w-full rounded-xl border xvn-hairline-border bg-[var(--xvn-surface-input)] px-3 py-2 text-sm tabular-nums text-white outline-none focus:border-xvn-teal/60 disabled:opacity-50"
                        />
                      </div>
                      <div>
                        <div className="mb-1 flex items-center justify-between gap-2">
                          <label className="text-[11px] font-medium text-gray-300">TON → AVX Rate (1 TON = ? AVX)</label>
                          <button
                            type="button"
                            onClick={handleFillInverseRate}
                            disabled={swapSaving || swapToggleSaving}
                            className="text-[10px] font-semibold text-xvn-volt hover:underline disabled:opacity-40"
                          >
                            Use Inverse (1/x)
                          </button>
                        </div>
                        <input
                          type="number"
                          step="any"
                          inputMode="decimal"
                          value={swapDraft.tonToMnxRate}
                          onChange={(e) => { setSwapDraft((prev) => ({ ...prev, tonToMnxRate: e.target.value })); setSwapMessage(null); }}
                          disabled={swapSaving || swapToggleSaving}
                          className="w-full rounded-xl border xvn-hairline-border bg-[var(--xvn-surface-input)] px-3 py-2 text-sm tabular-nums text-white outline-none focus:border-xvn-teal/60 disabled:opacity-50"
                        />
                      </div>
                    </div>
                    <div className="rounded-lg border xvn-hairline-border bg-[var(--xvn-surface-inset)] px-3 py-2 text-[11px] text-gray-400">
                      AVX Reference Price (${swapDraft.avxReferencePriceUsd || '1.00'}) is inactive while Custom Fixed Rates are active.
                    </div>
                  </div>
                )}
              </div>

              {/* Swap Fees */}
              <div className="p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-gray-300">Swap Fees</h4>
                  <span className="text-[11px] text-gray-400">
                    {swapDraft.feeType === 'fixed' ? 'Fixed Amount' : 'Percentage (%)'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => { setSwapDraft((prev) => ({ ...prev, feeType: 'fixed' })); setSwapMessage(null); }}
                    disabled={swapSaving || swapToggleSaving}
                    className={`min-h-[40px] rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                      swapDraft.feeType === 'fixed'
                        ? 'border-xvn-teal/60 bg-xvn-teal/15 text-xvn-volt'
                        : 'xvn-hairline-border bg-[var(--xvn-surface-inset)] text-gray-400 hover:text-gray-200'
                    }`}
                  >
                    Fixed Amount
                  </button>
                  <button
                    type="button"
                    onClick={() => { setSwapDraft((prev) => ({ ...prev, feeType: 'percentage' })); setSwapMessage(null); }}
                    disabled={swapSaving || swapToggleSaving}
                    className={`min-h-[40px] rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                      swapDraft.feeType === 'percentage'
                        ? 'border-xvn-teal/60 bg-xvn-teal/15 text-xvn-volt'
                        : 'xvn-hairline-border bg-[var(--xvn-surface-inset)] text-gray-400 hover:text-gray-200'
                    }`}
                  >
                    Percentage (%)
                  </button>
                </div>

                {swapDraft.feeType === 'fixed' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-gray-300">AVX → TON Fee (AVX)</label>
                      <input
                        type="number"
                        step="any"
                        inputMode="decimal"
                        value={swapDraft.swapFeeMnx}
                        onChange={(e) => { setSwapDraft((prev) => ({ ...prev, swapFeeMnx: e.target.value })); setSwapMessage(null); }}
                        disabled={swapSaving || swapToggleSaving}
                        className="w-full rounded-xl border xvn-hairline-border bg-[var(--xvn-surface-input)] px-3 py-2 text-sm tabular-nums text-white outline-none focus:border-xvn-teal/60 disabled:opacity-50"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-gray-300">TON → AVX Fee (TON)</label>
                      <input
                        type="number"
                        step="any"
                        inputMode="decimal"
                        value={swapDraft.swapFeeTon}
                        onChange={(e) => { setSwapDraft((prev) => ({ ...prev, swapFeeTon: e.target.value })); setSwapMessage(null); }}
                        disabled={swapSaving || swapToggleSaving}
                        className="w-full rounded-xl border xvn-hairline-border bg-[var(--xvn-surface-input)] px-3 py-2 text-sm tabular-nums text-white outline-none focus:border-xvn-teal/60 disabled:opacity-50"
                      />
                    </div>
                  </div>
                ) : (
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-gray-300">Fee Percentage (% of input token, 0 to &lt; 100)</label>
                    <input
                      type="number"
                      step="any"
                      inputMode="decimal"
                      value={swapDraft.feePercentage}
                      onChange={(e) => { setSwapDraft((prev) => ({ ...prev, feePercentage: e.target.value })); setSwapMessage(null); }}
                      disabled={swapSaving || swapToggleSaving}
                      className="w-full rounded-xl border xvn-hairline-border bg-[var(--xvn-surface-input)] px-3 py-2 text-sm tabular-nums text-white outline-none focus:border-xvn-teal/60 disabled:opacity-50"
                    />
                  </div>
                )}
              </div>

              {/* Minimum & Maximum Swap Limits */}
              <div className="p-4 space-y-3">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-gray-300">Minimum &amp; Maximum Swap Limits</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-gray-300">Minimum Swap Amount</label>
                    <input
                      type="number"
                      step="any"
                      inputMode="decimal"
                      value={swapDraft.minSwapAmount}
                      onChange={(e) => { setSwapDraft((prev) => ({ ...prev, minSwapAmount: e.target.value })); setSwapMessage(null); }}
                      disabled={swapSaving || swapToggleSaving}
                      className="w-full rounded-xl border xvn-hairline-border bg-[var(--xvn-surface-input)] px-3 py-2 text-sm tabular-nums text-white outline-none focus:border-xvn-teal/60 disabled:opacity-50"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-gray-300">Maximum Swap (blank = unlimited)</label>
                    <input
                      type="number"
                      step="any"
                      inputMode="decimal"
                      placeholder="No limit"
                      value={swapDraft.maxSwapAmount}
                      onChange={(e) => { setSwapDraft((prev) => ({ ...prev, maxSwapAmount: e.target.value })); setSwapMessage(null); }}
                      disabled={swapSaving || swapToggleSaving}
                      className="w-full rounded-xl border xvn-hairline-border bg-[var(--xvn-surface-input)] px-3 py-2 text-sm tabular-nums text-white outline-none focus:border-xvn-teal/60 disabled:opacity-50 placeholder:text-gray-600"
                    />
                  </div>
                </div>
              </div>

              {/* Save / Cancel Bar */}
              <div className="p-4 bg-[var(--xvn-surface-inset)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                <span className="text-[11px] text-gray-400">
                  {isSwapDirty ? 'Unsaved changes to rates, fees, or limits.' : 'All exchange settings match the saved configuration.'}
                </span>
                <div className="flex gap-2.5 sm:w-auto w-full">
                  <button
                    type="button"
                    onClick={handleCancelSwapSettings}
                    disabled={swapSaving || swapToggleSaving || !isSwapDirty}
                    className="flex-1 sm:flex-initial min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border xvn-hairline-border bg-[var(--xvn-surface-subtle)] px-4 py-2 text-xs font-semibold text-gray-300 hover:text-white disabled:opacity-40"
                  >
                    <X size={14} />
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSaveSwapSettings()}
                    disabled={swapSaving || swapToggleSaving || !isSwapDirty}
                    className="flex-1 sm:flex-initial min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-xvn-teal/45 bg-xvn-teal/15 px-5 py-2 text-xs font-semibold text-xvn-volt disabled:opacity-40"
                  >
                    {swapSaving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
                    {swapSaving ? 'Saving...' : 'Save'}
                  </button>
                </div>
              </div>
          </div>
        </div>
      )}

      <SectionHeader title="Telegram Configuration" />
      {message && <div className={`rounded-xl border px-3 py-2 text-xs ${message.type === 'error' ? 'border-red-500/20 bg-red-500/10 text-red-300' : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-400'}`}>{message.text}</div>}

      <div className="xvn-surface-panel rounded-xl p-4">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-white">Bot Configuration</h3>
            <p className="mt-1 text-xs text-gray-500">The bot token stays in backend secrets and is never shown or stored in the dashboard.</p>
          </div>
          <ShieldCheck size={20} className={status?.bot ? 'text-emerald-400' : 'text-gray-600'} />
        </div>
        <div className="space-y-2 text-xs">
          <StatusRow label="Bot connection" value={status?.bot ? `Connected as @${status.bot.username ?? 'unknown'}` : 'Unavailable'} good={Boolean(status?.bot)} />
          <StatusRow label="Webhook" value={webhookReady ? 'Configured' : 'Needs attention'} good={webhookReady} />
          <StatusRow
            label="Webhook secret"
            value={
              status?.webhookSecretValid === false
                ? 'Invalid characters — use only A-Z, a-z, 0-9, _, -'
                : status?.webhookSecretValid === true
                  ? 'Valid format'
                  : 'Not verified'
            }
            good={status?.webhookSecretValid === true}
          />
          <StatusRow label="Pending updates" value={String(status?.webhook?.pending_update_count ?? 0)} good />
          <StatusRow
            label="Required token"
            value={status?.bot ? 'Backend secret configured' : 'Check TELEGRAM_BOT_TOKEN'}
            good={Boolean(status?.bot)}
          />
        </div>
        <p className="mt-4 rounded-xl border border-yellow-400/20 bg-yellow-400/5 p-3 text-[11px] leading-relaxed text-yellow-200/80">
          To replace the bot, update the deployed backend Telegram token through the secure secret manager, then use Reconnect bot here. The token is intentionally never sent through or saved by the browser.
        </p>
        <button onClick={() => void reconnectBot()} disabled={reconnecting} className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-xvn-teal/40 bg-xvn-teal/15 py-3 text-sm font-semibold text-xvn-volt disabled:opacity-50">
          <RefreshCw size={15} className={reconnecting ? 'animate-spin' : ''} />
          {reconnecting ? 'Reconnecting...' : 'Reconnect and Verify Bot'}
        </button>
      </div>

      <div className="xvn-surface-panel rounded-xl p-4">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-white">Official Channel Configuration</h3>
            <p className="mt-1 text-xs text-gray-500 leading-relaxed">Supports both Channel Join and Channel Join Request. Changing the official channel automatically updates the task Action URL.</p>
          </div>
          <Send size={20} className={`shrink-0 ${botAdmin ? 'text-emerald-400' : 'text-gray-600'}`} />
        </div>
        <label className="mb-1 block text-[11px] text-gray-500">Verification mode</label>
        <select
          value={channelVerificationType}
          onChange={(event) => setChannelVerificationType(event.target.value as OfficialChannelVerificationType)}
          className="mb-3 w-full rounded-xl border xvn-hairline-border bg-[var(--xvn-surface-input)] px-3 py-2.5 text-sm text-white outline-none focus:border-xvn-teal/60"
        >
          <option value="channel_join">Channel Join</option>
          <option value="channel_join_request">Channel Join Request</option>
        </select>
        {channelVerificationType === 'channel_join' && (
          <>
            <label className="mb-1 block text-[11px] text-gray-500">Channel username</label>
            <input value={channelUsername} onChange={event => setChannelUsername(event.target.value)} placeholder="XevionNetwork" className="mb-3 w-full rounded-xl border xvn-hairline-border bg-[var(--xvn-surface-input)] px-3 py-2.5 text-sm text-white outline-none focus:border-xvn-teal/60" />
          </>
        )}
        <label className="mb-1 block text-[11px] text-gray-500">Channel ID</label>
        <input value={channelId} onChange={event => setChannelId(event.target.value)} placeholder="-1001234567890" className="w-full rounded-xl border xvn-hairline-border bg-[var(--xvn-surface-input)] px-3 py-2.5 text-sm text-white outline-none focus:border-xvn-teal/60" />
        <p className="mt-2 text-[11px] text-gray-500 leading-relaxed">
          {channelVerificationType === 'channel_join'
            ? `Action URL updates automatically on save${channelUsername.trim() ? ` to https://t.me/${channelUsername.trim().replace(/^@/, '')}` : ' (cleared when username is empty)'}.`
            : 'Saving automatically generates and updates a Telegram join-request invite link as the task Action URL when the channel changes or mode switches.'}
        </p>
        {officialTask?.action_url && (
          <div className="mt-2 flex min-w-0 items-center justify-between gap-2 rounded-xl border xvn-hairline-border bg-[var(--xvn-surface-inset)] px-3 py-2 text-[11px]">
            <span className="text-gray-500 flex-shrink-0">Current Action URL</span>
            <a href={officialTask.action_url} target="_blank" rel="noopener noreferrer" className="text-xvn-volt min-w-0 truncate flex items-center gap-1">
              <span className="truncate">{officialTask.action_url}</span> <ExternalLink size={10} className="flex-shrink-0" />
            </a>
          </div>
        )}
        <div className="mt-4 space-y-2 text-xs">
          <StatusRow label="Official channel access" value={officialStatus?.bot_status ?? 'Not checked'} good={botAdmin} />
          <StatusRow label="Manage channel permission" value={botPermissions?.can_manage_chat ? 'Granted' : 'Not confirmed'} good={Boolean(botPermissions?.can_manage_chat)} />
          <StatusRow label="Invite users permission" value={botPermissions?.can_invite_users ? 'Granted' : 'Not confirmed'} good={Boolean(botPermissions?.can_invite_users)} />
        </div>
        <button onClick={() => void saveChannel()} disabled={saving || !officialTask} className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border border-xvn-teal/40 bg-xvn-teal/15 py-3 text-sm font-semibold text-xvn-volt disabled:opacity-50">
          <Check size={15} />
          {saving ? 'Saving...' : 'Save Official Channel'}
        </button>
      </div>

      <button onClick={() => void load()} className="flex w-full items-center justify-center gap-2 py-2 text-xs text-gray-500 hover:text-gray-300">
        <RefreshCw size={13} /> Refresh Telegram Status
      </button>
    </div>
  );
}

function AdminConfirmModal({
  title,
  message,
  confirmLabel = 'Confirm',
  danger = false,
  loading = false,
  onCancel,
  onConfirm,
}: {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  loading?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 xvn-backdrop-in" onClick={onCancel}>
      <div className="bg-[var(--xvn-surface)] rounded-xl p-5 w-full max-w-sm border xvn-hairline-border shadow-xvn xvn-modal-in" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-base font-bold text-white">{title}</h3>
          <button type="button" onClick={onCancel} disabled={loading} className="text-gray-400 hover:text-white disabled:opacity-50">
            <X size={18} />
          </button>
        </div>
        <p className="text-xs text-gray-300 leading-relaxed mb-5">{message}</p>
        <div className="flex gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="flex-1 py-2.5 rounded-xl border border-white/10 text-gray-300 text-sm font-medium hover:bg-white/5 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className={`flex-1 py-2.5 rounded-xl border font-semibold text-sm btn-press disabled:opacity-50 ${
              danger
                ? 'bg-red-500/15 border-red-500/35 text-red-400'
                : 'bg-xvn-teal/15 border-xvn-teal/40 text-xvn-volt'
            }`}
          >
            {loading ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

function StatusRow({ label, value, good }: { label: string; value: string; good: boolean }) {
  return <div className="flex items-center justify-between gap-3"><span className="text-gray-500">{label}</span><span className={good ? 'text-emerald-400' : 'text-orange-300'}>{value}</span></div>;
}

function OverviewTab({ stats, loading, onStatsRefresh }: { stats: AdminStats | null; loading: boolean; onStatsRefresh: () => void }) {
  const [bannedUsers, setBannedUsers] = useState<BannedUser[]>([]);
  const [bannedLoading, setBannedLoading] = useState(false);
  const [unbanning, setUnbanning] = useState<string | null>(null);
  const [confirmUnbanUser, setConfirmUnbanUser] = useState<BannedUser | null>(null);
  const [banNotice, setBanNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const loadBanned = useCallback(async () => {
    setBannedLoading(true);
    const data = await fetchBannedUsers();
    setBannedUsers(data);
    setBannedLoading(false);
  }, []);

  useEffect(() => { void loadBanned(); }, [loadBanned]);

  const executeUnban = async (user: BannedUser) => {
    setUnbanning(user.id);
    setBanNotice(null);
    const result = await setUserBanStatus(user.id, false);
    setUnbanning(null);
    setConfirmUnbanUser(null);
    if (result.error) {
      setBanNotice({ type: 'error', message: result.error });
      return;
    }
    setBannedUsers((current) => current.filter((u) => u.id !== user.id));
    setBanNotice({ type: 'success', message: `${user.username ? `@${user.username}` : user.first_name ?? 'User'} has been unbanned.` });
    onStatsRefresh();
  };

  if (loading && !stats) {
    return <div className="text-center text-gray-500 py-12">Loading...</div>;
  }
  if (!stats) return null;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard icon={Users} label="Total Users" value={String(stats.totalUsers)} color="bg-xvn-teal" />
        <StatCard icon={ArrowDownToLine} label="Total Deposited" value={formatBalance(stats.totalDeposited)} color="bg-emerald-600" />
        <StatCard icon={ArrowUpFromLine} label="Total Withdrawn" value={formatBalance(stats.totalWithdrawn)} color="bg-sky-600" />
        <StatCard icon={Clock} label="Pending Deposits" value={String(stats.pendingDeposits)} color="bg-amber-600" />
        <StatCard icon={Clock} label="Pending Withdrawals" value={String(stats.pendingWithdrawals)} color="bg-red-600" />
        <StatCard icon={TrendingUp} label="Total Mined" value={formatBalance(stats.totalMined)} color="bg-indigo-600" />
        <StatCard icon={Wallet} label="Active Plans" value={String(stats.activePlans)} color="bg-violet-600" />
        <StatCard icon={Gift} label="Total Referrals" value={String(stats.totalReferrals)} color="bg-teal-600" />
      </div>

      <div>
        <SectionHeader title="Banned Users" count={bannedUsers.length} />
        {banNotice && (
          <div className={`mb-3 rounded-xl border px-3 py-2 text-xs ${banNotice.type === 'error' ? 'border-red-500/20 bg-red-500/10 text-red-300' : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-400'}`}>
            {banNotice.message}
          </div>
        )}
        {bannedLoading ? (
          <div className="text-center text-gray-500 py-8">Loading...</div>
        ) : bannedUsers.length === 0 ? (
          <EmptyState message="No banned users" />
        ) : (
          <div className="space-y-2">
            {bannedUsers.map((user) => (
              <div key={user.id} className="xvn-surface-panel rounded-xl p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-red-500/10 border border-red-500/20 flex items-center justify-center flex-shrink-0">
                      <Ban size={16} className="text-red-400" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white truncate">{user.username ? `@${user.username}` : user.first_name ?? 'Unknown'}</p>
                      <p className="text-[10px] text-gray-500 mt-0.5">TG: {user.tg_id} · Joined {formatDateTime(user.created_at)}</p>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-[10px] text-gray-500">
                        <span>Balance: <span className="numeric-display">{formatBalance(user.balance)}</span></span>
                        <span>Deposited: <span className="numeric-display">{formatBalance(user.total_deposited)}</span></span>
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() => setConfirmUnbanUser(user)}
                    disabled={unbanning === user.id}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-semibold btn-press disabled:opacity-50 flex-shrink-0"
                  >
                    {unbanning === user.id ? <RefreshCw size={12} className="animate-spin" /> : <ShieldOff size={12} />}
                    Unban
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      {confirmUnbanUser && (
        <AdminConfirmModal
          title="Unban User"
          message={`Unban ${confirmUnbanUser.username ? `@${confirmUnbanUser.username}` : confirmUnbanUser.first_name ?? 'this user'}? They will regain full access to the app.`}
          confirmLabel="Unban User"
          loading={unbanning === confirmUnbanUser.id}
          onCancel={() => setConfirmUnbanUser(null)}
          onConfirm={() => void executeUnban(confirmUnbanUser)}
        />
      )}
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const colors: Record<string, string> = {
    pending: 'bg-orange-500/10 text-orange-400 border-orange-500/20',
    pending_send: 'bg-orange-500/10 text-orange-400 border-orange-500/20',
    review: 'bg-amber-500/10 text-amber-300 border-amber-500/30',
    confirmed: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25',
    credited: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25',
    approved: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25',
    paid: 'bg-xvn-teal/15 text-xvn-volt border-xvn-teal/30',
    completed: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25',
    failed: 'bg-red-500/10 text-red-400 border-red-500/20',
    rejected: 'bg-red-500/10 text-red-400 border-red-500/20',
    deleted: 'bg-gray-500/10 text-gray-400 border-gray-500/20',
    active: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25',
    recalled: 'bg-orange-500/10 text-orange-400 border-orange-500/20',
    open: 'bg-orange-500/10 text-orange-400 border-orange-500/20',
    answered: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25',
    closed: 'bg-gray-500/10 text-gray-400 border-gray-500/20',
  };
  const cls = colors[status] || 'bg-gray-500/10 text-gray-400 border-gray-500/20';
  return (
    <span className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${cls} capitalize`}>
      {status}
    </span>
  );
}

function SectionHeader({ title, count }: { title: string; count?: number }) {
  return (
    <div className="flex items-center justify-between mb-4 pb-2.5 border-b xvn-hairline-border">
      <h2 className="font-display text-base font-bold text-white tracking-tight">{title}</h2>
      {count !== undefined && <span className="font-mono text-xs text-gray-500 tabular-nums">{count} records</span>}
    </div>
  );
}

function EmptyState({ message }: { message: string }) {
  return (
    <div className="xvn-surface-panel rounded-xl p-12 text-center">
      <p className="text-sm text-gray-500">{message}</p>
    </div>
  );
}

const USERS_PAGE_SIZE = 50;

const userSortOptions: { value: `${AdminUserSort}:${AdminUserSortDirection}`; label: string }[] = [
  { value: 'newest:desc', label: 'Newest first' },
  { value: 'referrals:desc', label: 'Referrals: High to low' },
  { value: 'referrals:asc', label: 'Referrals: Low to high' },
  { value: 'mnx:desc', label: 'AVX balance: High to low' },
  { value: 'mnx:asc', label: 'AVX balance: Low to high' },
  { value: 'ton:desc', label: 'TON balance: High to low' },
  { value: 'ton:asc', label: 'TON balance: Low to high' },
];

function UsersTab({ onUserOpen }: { onUserOpen: (profileId: string) => void }) {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [sortValue, setSortValue] = useState<(typeof userSortOptions)[number]['value']>('newest:desc');
  const requestIdRef = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const [sort, direction] = sortValue.split(':') as [AdminUserSort, AdminUserSortDirection];
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setLoadingMore(false);
    setError('');
    void fetchAdminUsersPage({ search: debouncedSearch, sort, direction, offset: 0, limit: USERS_PAGE_SIZE }).then((page) => {
      if (requestId !== requestIdRef.current) return;
      setUsers(page.users);
      setTotal(page.total);
      setError(page.error ?? '');
      setLoading(false);
    });
  }, [debouncedSearch, sortValue]);

  const loadMore = async () => {
    const [sort, direction] = sortValue.split(':') as [AdminUserSort, AdminUserSortDirection];
    const requestId = requestIdRef.current;
    setLoadingMore(true);
    const page = await fetchAdminUsersPage({ search: debouncedSearch, sort, direction, offset: users.length, limit: USERS_PAGE_SIZE });
    if (requestId !== requestIdRef.current) return;
    setLoadingMore(false);
    if (page.error) {
      setError(page.error);
      return;
    }
    setUsers((current) => [...current, ...page.users]);
    setTotal(page.total);
  };

  return (
    <div>
      <SectionHeader title="Users" count={total} />
      <div className="mb-4 flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by username, name, or referral code..."
              className="w-full bg-[var(--xvn-surface-input)] border xvn-hairline-border rounded-xl pl-10 pr-4 py-2.5 text-sm text-white placeholder-gray-600 focus:border-xvn-teal/60 focus:outline-none"
            />
          </div>
          <select
            value={sortValue}
            onChange={(e) => setSortValue(e.target.value as (typeof userSortOptions)[number]['value'])}
            aria-label="Sort users"
            className="w-full sm:w-64 bg-[var(--xvn-surface-input)] border xvn-hairline-border rounded-xl px-3 py-2.5 text-sm text-white focus:border-xvn-teal/60 focus:outline-none"
          >
          {userSortOptions.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
      </div>

      {error && <p className="mb-4 text-sm text-red-400">{error}</p>}

      {loading ? (
        <div className="text-center text-gray-500 py-8">Loading...</div>
      ) : users.length === 0 ? (
        <EmptyState message="No users found" />
      ) : (
        <>
          {/* Desktop table */}
          <div className="hidden md:block overflow-x-auto xvn-surface-panel rounded-xl">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b xvn-hairline-border text-gray-500 text-xs">
                  <th className="text-left p-3">User</th>
                  <th className="text-left p-3">AVX</th>
                  <th className="text-left p-3">TON</th>
                  <th className="text-left p-3">Withdrawable</th>
                  <th className="text-left p-3">Deposited</th>
                  <th className="text-left p-3">Plan</th>
                  <th className="text-left p-3">Refs</th>
                  <th className="text-left p-3">Joined</th>
                  <th className="p-3"></th>
                </tr>
              </thead>
              <tbody>
                {users.map(u => (
                  <tr key={u.id} className="border-b xvn-hairline-border hover:bg-[var(--xvn-surface-subtle)]">
                    <td className="p-3">
                      <button type="button" onClick={() => onUserOpen(u.id)} className="text-white font-medium hover:text-xvn-volt transition-colors text-left">{u.username ? `@${u.username}` : u.first_name || 'Unknown'}</button>
                      <p className="text-[10px] text-gray-600">TG: {u.tg_id}</p>
                    </td>
                    <td className="numeric-display whitespace-nowrap p-3 text-emerald-400 font-mono">{formatBalance(u.balance)}</td>
                    <td className="numeric-display whitespace-nowrap p-3 text-white font-mono">{formatBalance(u.ton_balance)}</td>
                    <td className="numeric-display whitespace-nowrap p-3 text-xvn-volt font-mono">{formatBalance(u.withdrawable_balance)}</td>
                    <td className="numeric-display whitespace-nowrap p-3 text-white font-mono">{formatBalance(u.total_deposited)}</td>
                    <td className="p-3">
                      {u.plan_name ? (
                        <span className="text-xs px-2 py-0.5 rounded bg-xvn-teal/15 text-xvn-volt">{u.plan_name}</span>
                      ) : (
                        <span className="text-xs text-gray-600">Free</span>
                      )}
                    </td>
                    <td className="p-3 text-gray-400">{u.referral_count}</td>
                    <td className="p-3 text-gray-500 text-xs">{formatDateTime(u.created_at)}</td>
                    <td className="p-3">
                      <button onClick={() => onUserOpen(u.id)} className="text-gray-400 hover:text-xvn-volt">
                        <Eye size={16} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="md:hidden space-y-2">
            {users.map(u => (
              <button
                key={u.id}
                onClick={() => onUserOpen(u.id)}
                className="w-full xvn-surface-panel rounded-xl p-3 text-left btn-press"
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-sm font-medium text-white min-w-0 truncate">{u.username ? `@${u.username}` : u.first_name}</span>
                  <span className="numeric-display text-xs text-emerald-400 font-mono shrink-0">{formatBalance(u.balance)}</span>
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-gray-500">
                  <span>TON: {formatBalance(u.ton_balance)}</span>
                  <span>Deposited: {formatBalance(u.total_deposited)}</span>
                  <span>Refs: {u.referral_count}</span>
                </div>
              </button>
            ))}
          </div>
          <div className="mt-4 flex flex-col items-center gap-2">
            <p className="text-xs text-gray-500">Showing {users.length} of {total} users</p>
            {users.length < total && (
              <button
                type="button"
                onClick={() => void loadMore()}
                disabled={loadingMore}
                className="rounded-xl border xvn-hairline-border bg-[var(--xvn-surface-inset)] px-5 py-2.5 text-sm text-gray-200 transition-colors hover:border-xvn-teal/50 hover:text-white disabled:opacity-50"
              >
                {loadingMore ? 'Loading...' : 'Load more'}
              </button>
            )}
          </div>
        </>
      )}

    </div>
  );
}

function AdminUserDetailModal({ profileId, onClose }: { profileId: string; onClose: () => void }) {
  const [detail, setDetail] = useState<AdminUserDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [referralProfileId, setReferralProfileId] = useState<string | null>(null);

  const loadDetail = useCallback(() => {
    setLoading(true);
    setError(null);
    let cancelled = false;
    void fetchAdminUserDetailResult(profileId).then((result) => {
      if (cancelled) return;
      setDetail(result.data);
      setError(result.error);
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, [profileId]);

  useEffect(() => loadDetail(), [loadDetail]);

  if (loading) {
    return <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"><div className="bg-[var(--xvn-surface)] border xvn-hairline-border shadow-xvn rounded-xl p-6 text-sm text-gray-400">Loading user details...</div></div>;
  }
  if (!detail) {
    return (
      <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
        <div className="bg-[var(--xvn-surface)] border xvn-hairline-border shadow-xvn rounded-xl p-6 max-w-sm w-full text-sm text-red-400" onClick={(event) => event.stopPropagation()}>
          <p>{error || 'Could not load user details'}</p>
          <div className="mt-4 flex items-center gap-4">
            <button type="button" onClick={() => { void loadDetail(); }} className="text-xs font-semibold text-xvn-volt hover:text-white">
              Retry
            </button>
            <button type="button" onClick={onClose} className="text-xs text-gray-400 hover:text-white">
              Close
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      <UserDetailModal
        user={detail.user}
        detail={detail}
        onClose={onClose}
        onDetailChange={setDetail}
        onReferralOpen={setReferralProfileId}
        onBanStatusChange={async (isBanned) => {
          const result = await setUserBanStatus(detail.user.id, isBanned);
          if (!result.error) setDetail((current) => current ? { ...current, user: { ...current.user, is_banned: isBanned } } : current);
          return result.error;
        }}
      />
      {referralProfileId && <AdminUserDetailModal profileId={referralProfileId} onClose={() => setReferralProfileId(null)} />}
    </>
  );
}

function UserDetailModal({ user, detail, onClose, onBanStatusChange, onDetailChange, onReferralOpen }: {
  user: AdminUser;
  detail?: AdminUserDetail | null;
  onClose: () => void;
  onBanStatusChange: (isBanned: boolean) => Promise<string | null>;
  onDetailChange: (updater: (current: AdminUserDetail | null) => AdminUserDetail | null) => void;
  onReferralOpen: (profileId: string) => void;
}) {
  const [banLoading, setBanLoading] = useState(false);
  const [banError, setBanError] = useState('');
  const [confirmBanNext, setConfirmBanNext] = useState<boolean | null>(null);
  const [walletCopied, setWalletCopied] = useState(false);
  const [bonusBalance, setBonusBalance] = useState(user.bonus_spins);
  useEffect(() => { setBonusBalance(user.bonus_spins); }, [user.bonus_spins]);
  const displayWalletAddress = user.wallet_address ? toUserFriendlyAddress(user.wallet_address, false) : null;
  const referrerLabel = user.referrer
    ? user.referrer.username
      ? `@${user.referrer.username}${user.referrer.tg_id ? ` · TG ${user.referrer.tg_id}` : ''}`
      : user.referrer.first_name
        ? `${user.referrer.first_name} · TG ${user.referrer.tg_id}`
        : `TG ${user.referrer.tg_id}`
    : user.referred_by
      ? 'Unknown referrer'
      : '—';
  const fields: { label: string; value: string }[] = [
    { label: 'TG ID', value: String(user.tg_id) },
    { label: 'Username', value: user.username ? `@${user.username}` : '—' },
    { label: 'First Name', value: user.first_name ?? '—' },
    { label: 'Last Name', value: user.last_name ?? '—' },
    { label: 'AVX Balance', value: formatBalance(user.balance) },
    { label: 'TON Balance', value: formatBalance(user.ton_balance) },
    { label: 'Withdrawable', value: formatBalance(user.withdrawable_balance) },
    { label: 'Total Mined', value: formatBalance(user.total_mined) },
    { label: 'Total Deposited', value: formatBalance(user.total_deposited) },
    { label: 'Daily Streak', value: String(user.daily_streak) },
    { label: 'Plan', value: user.plan_name ?? 'Free' },
    { label: 'Referral Code', value: user.referral_code },
    { label: 'Referred By', value: referrerLabel },
    { label: 'Wallet Address', value: displayWalletAddress ?? 'Not connected' },
    { label: 'Wallet Verified', value: user.withdrawal_verified ? 'Yes' : 'No' },
    { label: 'Account Status', value: user.is_banned ? 'Banned' : 'Active' },
    { label: 'Verified Deposit', value: user.verified_deposit ? 'Yes' : 'No' },
    { label: 'Spin Count', value: String(user.spin_count) },
    { label: 'Bonus Spins', value: String(bonusBalance) },
    { label: 'Last Spin', value: user.last_spin_at ?? 'Never' },
    { label: 'Last Daily Claim', value: user.last_daily_claim ?? 'Never' },
    { label: 'Joined', value: formatDateTime(user.created_at) },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-[var(--xvn-surface)] border xvn-hairline-border shadow-xvn rounded-xl p-5 w-full max-w-md max-h-[85vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-bold text-white">User Details</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-white"><X size={20} /></button>
        </div>
        {detail?.warnings && detail.warnings.length > 0 && (
          <div className="mb-3 rounded-xl border border-yellow-400/25 bg-yellow-400/10 px-3 py-2 text-[11px] text-yellow-200">
            Some activity sections could not be loaded: {detail.warnings.join(', ')}.
          </div>
        )}
        {banError && <p className="text-xs text-red-400 mb-3">{banError}</p>}
        <button
          onClick={() => setConfirmBanNext(!user.is_banned)}
          disabled={banLoading}
          className={`w-full mb-4 py-2.5 rounded-xl text-sm font-semibold btn-press disabled:opacity-50 ${
            user.is_banned
              ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-400'
              : 'bg-red-500/10 border border-red-500/20 text-red-400'
          }`}
        >
          {banLoading ? 'Updating...' : user.is_banned ? 'Unban User' : 'Ban User'}
        </button>
        {confirmBanNext !== null && (
          <AdminConfirmModal
            title={confirmBanNext ? 'Ban User' : 'Unban User'}
            message={`Are you sure you want to ${confirmBanNext ? 'ban' : 'unban'} this user?`}
            confirmLabel={confirmBanNext ? 'Ban User' : 'Unban User'}
            danger={confirmBanNext}
            loading={banLoading}
            onCancel={() => setConfirmBanNext(null)}
            onConfirm={async () => {
              const target = confirmBanNext;
              setBanLoading(true);
              setBanError('');
              const error = await onBanStatusChange(target);
              setBanLoading(false);
              setConfirmBanNext(null);
              if (error) setBanError(error);
            }}
          />
        )}
        {detail && (
          <SpecialSpinAccessSection
            profileId={user.id}
            access={detail.specialSpinAccess ?? { exists: false, enabled: false, eligible_5: false, eligible_10: false, eligible_25: false, eligible_50: false, granted_at: null, updated_at: null, granted_by: null }}
            onAccessChanged={(newAccess) => {
              onDetailChange((current) => current ? { ...current, specialSpinAccess: newAccess } : current);
            }}
          />
        )}
        <FreeWithdrawalOverrideSection
          profileId={user.id}
          override={user.free_withdrawal_override ?? null}
          onOverrideChanged={(next) => {
            onDetailChange((current) => current ? { ...current, user: { ...current.user, free_withdrawal_override: next } } : current);
          }}
        />
        {detail && detail.bonusSpinGrants && (
          <BonusSpinsSection
            profileId={user.id}
            balance={bonusBalance}
            grants={detail.bonusSpinGrants.grants}
            onChanged={(newBalance) => {
              setBonusBalance(newBalance);
              onDetailChange((current) => current ? { ...current, bonusSpinGrants: { ...current.bonusSpinGrants!, balance: newBalance } } : current);
            }}
          />
        )}
        <div className="space-y-2">
          {fields.map(f => (
            <div key={f.label} className="flex items-start justify-between gap-3 text-sm py-2 border-b border-white/5">
              <span className="text-gray-500 flex-shrink-0">{f.label}</span>
              {f.label === 'Wallet Address' && user.wallet_address ? (
                <div className="flex items-start gap-2 max-w-[68%]">
                  <span className="text-white font-mono text-xs break-all text-right">{f.value}</span>
                  <button
                    type="button"
                    onClick={async () => {
                      const copied = await copyText(displayWalletAddress ?? '');
                      if (copied) {
                        setWalletCopied(true);
                        window.setTimeout(() => setWalletCopied(false), 1600);
                      }
                    }}
                    className="flex-shrink-0 p-1 rounded-md text-xvn-volt hover:bg-xvn-teal/10"
                    title="Copy wallet address"
                    aria-label="Copy wallet address"
                  >
                    {walletCopied ? <Check size={14} /> : <Copy size={14} />}
                  </button>
                </div>
              ) : (
                <span className="text-white font-mono text-xs break-all text-right max-w-[68%]">{f.value}</span>
              )}
            </div>
          ))}
        </div>
        {detail && (
          <div className="mt-5 space-y-4">
            <AdminReferralHistory profileId={user.id} onReferralOpen={onReferralOpen} />
            <div className="grid grid-cols-2 gap-2">
              <DetailStat label="Pending withdrawals" value={String(detail.withdrawals.filter((item) => item.status === 'pending').length)} />
              <DetailStat label="Total withdrawn" value={formatBalance(detail.withdrawals.filter((item) => item.status === 'paid').reduce((sum, item) => sum + Number(item.amount), 0))} />
              <DetailStat label="Withdrawal requests" value={String(detail.withdrawals.length)} />
              <DetailStat label="Transactions" value={String(detail.transactions.length)} />
              <DetailStat label="Swaps" value={String(detail.swaps.length)} />
            </div>
            <HistoryList title="Withdrawal history" empty="No withdrawals" items={detail.withdrawals.map((item) => ({ id: item.id, label: `${formatBalance(item.amount)} ${item.token}`, meta: `${item.status} · ${formatDateTime(item.created_at)}` }))} />
            <HistoryList title="Deposit history" empty="No deposits" items={detail.deposits.map((item) => ({ id: item.id, label: `${formatBalance(item.amount)} ${item.token}`, meta: `${item.status} · ${formatDateTime(item.created_at)}` }))} />
            <HistoryList title="Recent transactions" empty="No transactions" items={detail.transactions.slice(0, 10).map((item) => ({ id: item.id, label: `${item.type} ${item.amount >= 0 ? '+' : ''}${formatBalance(item.amount)}`, meta: `${item.status} · ${formatDateTime(item.created_at)}` }))} />
            <HistoryList title="Swap history" empty="No swaps" items={detail.swaps.slice(0, 10).map((item) => ({ id: item.id, label: `${item.direction === 'mnx_to_ton' ? 'AVX → TON' : 'TON → AVX'} · ${formatBalance(item.amount_in)} → ${formatBalance(item.amount_out)}`, meta: `${item.status} · Fee ${formatBalance(item.fee)} · ${formatDateTime(item.created_at)}` }))} />
            <HistoryList title="Plans and activity" empty="No plan or spin activity" items={[
              ...detail.plans.map((item) => {
                const planStatus = resolveUserPlanStatus({
                  isActive: item.is_active,
                  planId: item.plan_id,
                  currentProfilePlanId: detail.user.plan_id,
                });
                return {
                  id: item.id,
                  label: item.plan?.name ?? 'Unknown plan',
                  meta: `${planStatus.label} · ${formatDateTime(item.created_at)}`,
                };
              }),
              ...detail.spins.slice(0, 10).map((item) => ({ id: item.id, label: `Spin +${formatBalance(item.prize_amount)}`, meta: `${item.reward_status} · ${formatDateTime(item.spun_at)}` })),
            ]} />
          </div>
        )}
      </div>
    </div>
  );
}

type FreeWithdrawalChoice = 'follow' | 'allow' | 'deny';

const FREE_WITHDRAWAL_CHOICES: { value: FreeWithdrawalChoice; label: string }[] = [
  { value: 'follow', label: 'Follow global' },
  { value: 'allow', label: 'Always free' },
  { value: 'deny', label: 'Never free' },
];

function choiceFromOverride(override: boolean | null): FreeWithdrawalChoice {
  if (override === null) return 'follow';
  return override ? 'allow' : 'deny';
}

function FreeWithdrawalOverrideSection({ profileId, override, onOverrideChanged }: { profileId: string; override: boolean | null; onOverrideChanged: (next: boolean | null) => void }) {
  const [globalEnabled, setGlobalEnabled] = useState<boolean | null>(null);
  const [choice, setChoice] = useState<FreeWithdrawalChoice>(choiceFromOverride(override));
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => { setChoice(choiceFromOverride(override)); }, [override]);

  useEffect(() => {
    let active = true;
    void fetchWithdrawalSettings().then((settings) => {
      if (active) setGlobalEnabled(settings ? settings.free_withdrawal_enabled : null);
    });
    return () => { active = false; };
  }, []);

  const handleSelect = async (next: FreeWithdrawalChoice) => {
    if (next === choice || saving) return;
    const value = next === 'follow' ? null : next === 'allow';
    setSaving(true);
    setMsg(null);
    const result = await updateUserFreeWithdrawalOverride(profileId, value);
    setSaving(false);
    if (result.error) {
      setMsg({ type: 'error', text: result.error });
      return;
    }
    setChoice(next);
    onOverrideChanged(result.override ?? null);
    setMsg({ type: 'success', text: 'Saved for this member.' });
  };

  const globalLabel = globalEnabled === null ? 'unknown' : globalEnabled ? 'on' : 'off';

  return (
    <div className="mb-4 rounded-xl border border-xvn-teal/25 bg-xvn-teal/5 p-4">
      <div className="flex items-center gap-2 mb-1">
        <Wallet size={16} className="text-xvn-volt" />
        <h4 className="text-sm font-semibold text-white">Free Withdrawal Override</h4>
      </div>
      <p className="text-[10px] text-gray-500 mb-3">
        Overrides the global free-withdrawal setting for this member only. Global is currently {globalLabel}. The minimum withdrawal always applies.
      </p>
      <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[var(--xvn-surface-inset)] border xvn-hairline-border">
        {FREE_WITHDRAWAL_CHOICES.map((option) => (
          <button
            key={option.value}
            type="button"
            onClick={() => void handleSelect(option.value)}
            disabled={saving}
            aria-pressed={choice === option.value}
            className={`py-2 rounded-md text-[11px] font-semibold transition-colors disabled:opacity-50 ${
              choice === option.value ? 'bg-xvn-teal/20 text-xvn-volt' : 'text-gray-400 hover:text-white'
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
      {saving && <p className="text-[11px] text-gray-400 mt-2">Saving...</p>}
      {msg && <p className={`text-[11px] mt-2 ${msg.type === 'error' ? 'text-red-400' : 'text-emerald-400'}`}>{msg.text}</p>}
    </div>
  );
}

function SpecialSpinAccessSection({ profileId, access, onAccessChanged }: { profileId: string; access: SpecialSpinAccess; onAccessChanged?: (access: SpecialSpinAccess) => void }) {
  const [enabled, setEnabled] = useState(access.enabled);
  const [eligible5, setEligible5] = useState(access.eligible_5);
  const [eligible10, setEligible10] = useState(access.eligible_10);
  const [eligible25, setEligible25] = useState(access.eligible_25);
  const [eligible50, setEligible50] = useState(access.eligible_50);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    setEnabled(access.enabled);
    setEligible5(access.eligible_5);
    setEligible10(access.eligible_10);
    setEligible25(access.eligible_25);
    setEligible50(access.eligible_50);
  }, [access.enabled, access.eligible_5, access.eligible_10, access.eligible_25, access.eligible_50]);

  const dirty = enabled !== access.enabled || eligible5 !== access.eligible_5 || eligible10 !== access.eligible_10 || eligible25 !== access.eligible_25 || eligible50 !== access.eligible_50;

  const handleSave = async () => {
    if (enabled && !eligible5 && !eligible10 && !eligible25 && !eligible50) {
      setMsg({ type: 'error', text: 'Select at least one reward tier when enabling access.' });
      return;
    }
    setSaving(true);
    setMsg(null);
    const result = await setSpecialSpinAccess(profileId, enabled, eligible5, eligible10, eligible25, eligible50);
    setSaving(false);
    if (result.error) {
      setMsg({ type: 'error', text: result.error });
    } else {
      setMsg({ type: 'success', text: enabled ? 'Special spin access saved. Member is now eligible for the selected rewards.' : 'Special spin access revoked. Normal probabilities restored.' });
      if (result.data) onAccessChanged?.(result.data);
    }
  };

  const statusLabel = !access.exists || !access.enabled
    ? 'Inactive — normal probabilities'
    : `Active · ${[
      access.eligible_5 && '5',
      access.eligible_10 && '10',
      access.eligible_25 && '25',
      access.eligible_50 && '50',
    ].filter(Boolean).join(' + ')} AVX`;

  return (
    <div className="mb-4 rounded-xl border border-yellow-500/20 bg-yellow-500/5 p-4">
      <div className="flex items-center gap-2 mb-3">
        <Coins size={16} className="text-yellow-400" />
        <h4 className="text-sm font-semibold text-white">Special Spin Access</h4>
      </div>
      <p className="text-[10px] text-gray-500 mb-3">Choose exactly which reward tiers this member can receive. Normal odds apply to all other members.</p>

      <div className="flex items-center justify-between py-2 border-b border-white/5">
        <span className="text-xs text-gray-300">Enable Special Access</span>
        <button
          type="button"
          onClick={() => setEnabled((v) => !v)}
          className={`relative w-11 h-6 rounded-full transition-colors ${enabled ? 'bg-xvn-teal' : 'bg-gray-600'}`}
          aria-label="Toggle special spin access"
        >
          <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white transition-transform ${enabled ? 'translate-x-5' : ''}`} />
        </button>
      </div>

      <label className="flex items-center justify-between py-2 border-b border-white/5 cursor-pointer">
        <span className="text-xs text-gray-300">Eligible for 5 AVX reward</span>
        <input
          type="checkbox"
          checked={eligible5}
          disabled={!enabled}
          onChange={(e) => setEligible5(e.target.checked)}
          className="w-4 h-4 accent-xvn-teal disabled:opacity-40"
        />
      </label>

      <label className="flex items-center justify-between py-2 border-b border-white/5 cursor-pointer">
        <span className="text-xs text-gray-300">Eligible for 10 AVX reward</span>
        <input
          type="checkbox"
          checked={eligible10}
          disabled={!enabled}
          onChange={(e) => setEligible10(e.target.checked)}
          className="w-4 h-4 accent-xvn-teal disabled:opacity-40"
        />
      </label>

      <label className="flex items-center justify-between py-2 border-b border-white/5 cursor-pointer">
        <span className="text-xs text-gray-300">Eligible for 25 AVX reward</span>
        <input
          type="checkbox"
          checked={eligible25}
          disabled={!enabled}
          onChange={(e) => setEligible25(e.target.checked)}
          className="w-4 h-4 accent-xvn-teal disabled:opacity-40"
        />
      </label>

      <label className="flex items-center justify-between py-2 border-b border-white/5 cursor-pointer">
        <span className="text-xs text-gray-300">Eligible for 50 AVX reward</span>
        <input
          type="checkbox"
          checked={eligible50}
          disabled={!enabled}
          onChange={(e) => setEligible50(e.target.checked)}
          className="w-4 h-4 accent-xvn-teal disabled:opacity-40"
        />
      </label>

      <div className="mt-2 text-[10px] text-gray-500">
        Current status: <span className={access.enabled ? 'text-yellow-400' : 'text-gray-400'}>{statusLabel}</span>
      </div>
      {access.granted_at && <div className="text-[10px] text-gray-600">Granted: {formatDateTime(access.granted_at)}</div>}

      {msg && <p className={`text-[11px] mt-2 ${msg.type === 'error' ? 'text-red-400' : 'text-emerald-400'}`}>{msg.text}</p>}

      <div className="flex gap-2 mt-3">
        <button
          type="button"
          onClick={handleSave}
          disabled={saving || !dirty}
          className="flex-1 py-2 rounded-lg bg-yellow-500/10 border border-yellow-500/30 text-yellow-400 text-xs font-semibold btn-press disabled:opacity-40"
        >
          {saving ? 'Saving...' : enabled ? 'Save Access' : 'Revoke Access'}
        </button>
        
      </div>
    </div>
  );
}

function SpecialSpinAccessTab({ onUserOpen }: { onUserOpen: (profileId: string) => void }) {
  const [users, setUsers] = useState<SpecialSpinAccessUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [onlyEnabled, setOnlyEnabled] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const data = await fetchSpecialSpinAccessUsers();
    setUsers(data);
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const filtered = onlyEnabled ? users.filter((u) => u.enabled) : users;

  return (
    <div>
      <SectionHeader title="Special Spin Access" count={filtered.length} />
      <div className="flex items-center gap-2 mb-4">
        <button
          type="button"
          onClick={() => setOnlyEnabled((v) => !v)}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
            onlyEnabled
              ? 'bg-xvn-teal/15 border-xvn-teal/40 text-xvn-volt'
              : 'border-white/10 text-gray-400 hover:text-gray-200'
          }`}
        >
          {onlyEnabled ? 'Showing enabled only' : 'Showing all granted'}
        </button>
        <button onClick={() => void load()} className="ml-auto p-2 rounded-lg xvn-surface-panel btn-press hover:border-xvn-teal/40" title="Refresh">
          <RefreshCw size={14} className={`text-gray-400 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>
      {loading ? (
        <div className="text-center text-gray-500 py-8">Loading...</div>
      ) : filtered.length === 0 ? (
        <EmptyState message={onlyEnabled ? 'No members have special spin access enabled.' : 'No members have ever been granted special spin access.'} />
      ) : (
        <div className="space-y-2">
          {filtered.map((entry) => {
            const profile = entry.profile;
            const tier = [
              entry.eligible_5 && '5',
              entry.eligible_10 && '10',
              entry.eligible_25 && '25',
              entry.eligible_50 && '50',
            ].filter(Boolean).join(' + ') || 'No tier selected';
            return (
              <div key={entry.id} className="xvn-surface-panel rounded-xl p-4">
                <div className="flex items-start justify-between gap-3">
                  <button type="button" onClick={() => profile && onUserOpen(profile.id)} className="flex items-start gap-3 min-w-0 text-left btn-press">
                    <div className="w-9 h-9 rounded-xl bg-yellow-500/10 border border-yellow-500/20 flex items-center justify-center flex-shrink-0">
                      <Coins size={16} className="text-yellow-400" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white truncate hover:text-xvn-volt transition-colors">
                        {profile ? (profile.username ? `@${profile.username}` : profile.first_name ?? 'Unknown') : 'Unknown user'}
                      </p>
                      <p className="text-[10px] text-gray-500 mt-0.5">TG: {profile?.tg_id ?? '—'}</p>
                      <div className="flex flex-wrap items-center gap-2 mt-1.5">
                        <span className={`text-[10px] px-2 py-0.5 rounded border ${entry.enabled ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25' : 'bg-gray-500/10 text-gray-400 border-gray-500/20'}`}>
                          {entry.enabled ? 'Enabled' : 'Disabled'}
                        </span>
                        <span className="text-[10px] px-2 py-0.5 rounded border bg-yellow-500/10 text-yellow-400 border-yellow-500/20">{tier}</span>
                        {profile?.plan_name && <span className="text-[10px] px-2 py-0.5 rounded bg-xvn-teal/15 text-xvn-volt border border-xvn-teal/30">{profile.plan_name}</span>}
                      </div>
                      <p className="text-[10px] text-gray-600 mt-1.5">
                        Granted: {entry.granted_at ? formatDateTime(entry.granted_at) : '—'}
                        {entry.updated_at && entry.updated_at !== entry.granted_at ? ` · Updated ${formatDateTime(entry.updated_at)}` : ''}
                      </p>
                    </div>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function BonusSpinsTab({ onUserOpen }: { onUserOpen: (profileId: string) => void }) {
  const [grants, setGrants] = useState<BonusSpinGrant[]>([]);
  const [summary, setSummary] = useState<BonusSpinUserSummary[]>([]);
  const [totalGrantedAllTime, setTotalGrantedAllTime] = useState(0);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<'balances' | 'history'>('balances');
  const [grantFilter, setGrantFilter] = useState<'all' | 'active' | 'expired' | 'revoked' | 'claimed'>('all');
  const [showGrantModal, setShowGrantModal] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const [grantResult, s] = await Promise.all([fetchBonusSpinGrants(), fetchBonusSpinUsersSummary()]);
    setGrants(grantResult.grants);
    setTotalGrantedAllTime(grantResult.totalGrantedAllTime);
    setSummary(s);
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const now = Date.now();
  const totalActive = summary.reduce((sum, u) => sum + u.bonus_spins, 0);

  const isGrantExpired = (g: BonusSpinGrant) =>
    g.status === 'expired' || (g.expires_at && new Date(g.expires_at).getTime() <= now && g.status === 'granted');

  const filteredGrants = grants.filter((g) => {
    if (grantFilter === 'all') return true;
    if (grantFilter === 'active') return g.status === 'granted' && !isGrantExpired(g) && g.is_active;
    if (grantFilter === 'expired') return isGrantExpired(g);
    if (grantFilter === 'revoked') return g.status === 'revoked' || !g.is_active;
    if (grantFilter === 'claimed') return g.status === 'claimed';
    return true;
  });

  return (
    <div>
      <SectionHeader title="Bonus Spins" count={summary.length} />
      <div className="grid grid-cols-2 gap-3 mb-4">
        <StatCard icon={Gift} label="Active bonus spins" value={String(totalActive)} color="bg-xvn-teal" />
        <StatCard icon={Plus} label="Grants (all time)" value={String(totalGrantedAllTime)} color="bg-emerald-600" />
      </div>

      <div className="flex items-center gap-2 mb-4">
        <button
          type="button"
          onClick={() => setView('balances')}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${view === 'balances' ? 'bg-xvn-teal/15 border-xvn-teal/40 text-xvn-volt' : 'border-white/10 text-gray-400 hover:text-gray-200'}`}
        >Members with spins</button>
        <button
          type="button"
          onClick={() => setView('history')}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${view === 'history' ? 'bg-xvn-teal/15 border-xvn-teal/40 text-xvn-volt' : 'border-white/10 text-gray-400 hover:text-gray-200'}`}
        >Grant history</button>
        <button onClick={() => void load()} className="ml-auto p-2 rounded-lg xvn-surface-panel btn-press hover:border-xvn-teal/40" title="Refresh">
          <RefreshCw size={14} className={`text-gray-400 ${loading ? 'animate-spin' : ''}`} />
        </button>
        <button
          type="button"
          onClick={() => setShowGrantModal(true)}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-xvn-teal/15 border border-xvn-teal/40 text-xvn-volt text-xs font-semibold btn-press"
        >
          <Plus size={14} /> Grant spins
        </button>
      </div>

      {loading ? (
        <div className="text-center text-gray-500 py-8">Loading...</div>
      ) : view === 'balances' ? (
        summary.length === 0 ? (
          <EmptyState message="No members currently hold bonus spins." />
        ) : (
          <div className="space-y-2">
            {summary.map((u) => (
              <div key={u.id} className="xvn-surface-panel rounded-xl p-4">
                <div className="flex items-center justify-between gap-3">
                  <button type="button" onClick={() => onUserOpen(u.id)} className="flex items-start gap-3 min-w-0 text-left btn-press">
                    <div className="w-9 h-9 rounded-xl bg-xvn-teal/10 border border-xvn-teal/25 flex items-center justify-center flex-shrink-0">
                      <Gift size={16} className="text-xvn-volt" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white truncate hover:text-xvn-volt transition-colors">
                        {u.username ? `@${u.username}` : u.first_name ?? 'Unknown'}
                      </p>
                      <p className="text-[10px] text-gray-500 mt-0.5">TG: {u.tg_id}</p>
                      {u.plan_name && <span className="inline-block mt-1 text-[10px] px-2 py-0.5 rounded bg-xvn-teal/15 text-xvn-volt border border-xvn-teal/30">{u.plan_name}</span>}
                    </div>
                  </button>
                  <div className="text-right flex-shrink-0">
                    <p className="numeric-display text-lg font-bold text-emerald-400">{u.bonus_spins}</p>
                    <p className="text-[10px] text-gray-500">spins left</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )
      ) : grants.length === 0 ? (
        <EmptyState message="No bonus spin grants yet." />
      ) : (
        <>
          <div className="flex items-center gap-1.5 mb-3 flex-wrap">
            {(['all', 'active', 'claimed', 'expired', 'revoked'] as const).map((f) => {
              const count = f === 'all' ? grants.length : grants.filter((g) => {
                if (f === 'active') return g.status === 'granted' && !isGrantExpired(g) && g.is_active;
                if (f === 'expired') return isGrantExpired(g);
                if (f === 'revoked') return g.status === 'revoked' || !g.is_active;
                if (f === 'claimed') return g.status === 'claimed';
                return true;
              }).length;
              return (
                <button
                  key={f}
                  type="button"
                  onClick={() => setGrantFilter(f)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors capitalize ${grantFilter === f ? 'bg-xvn-teal/15 border-xvn-teal/40 text-xvn-volt' : 'border-white/10 text-gray-400 hover:text-gray-200'}`}
                >
                  {f}{count > 0 && <span className="ml-1 text-gray-500">{count}</span>}
                </button>
              );
            })}
          </div>
          {filteredGrants.length === 0 ? (
            <EmptyState message={`No ${grantFilter} grants.`} />
          ) : (
            <div className="space-y-2">
              {filteredGrants.map((g) => (
            <div key={g.id} className="xvn-surface-panel rounded-xl p-4">
              <div className="flex items-center justify-between gap-3">
                <button type="button" onClick={() => g.profile && onUserOpen(g.profile.id)} className="flex items-start gap-3 min-w-0 text-left btn-press">
                  <div className={`w-9 h-9 rounded-xl border flex items-center justify-center flex-shrink-0 ${g.is_active && g.status === 'granted' && (!g.expires_at || new Date(g.expires_at).getTime() > now) ? 'bg-emerald-500/10 border-emerald-500/25' : 'bg-gray-500/10 border-gray-500/20'}`}>
                    <Gift size={16} className={g.is_active && g.status === 'granted' && (!g.expires_at || new Date(g.expires_at).getTime() > now) ? 'text-emerald-400' : 'text-gray-400'} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white truncate hover:text-xvn-volt transition-colors">
                      {g.profile ? (g.profile.username ? `@${g.profile.username}` : g.profile.first_name ?? 'Unknown') : 'Unknown'}
                    </p>
                    <p className="text-[10px] text-gray-500 mt-0.5">TG: {g.profile?.tg_id ?? '—'}</p>
                    <div className="flex flex-wrap items-center gap-2 mt-1.5">
                      <span className="text-[10px] px-2 py-0.5 rounded border bg-xvn-teal/15 text-xvn-volt border-xvn-teal/30">{g.amount} granted</span>
                      <span className={`text-[10px] px-2 py-0.5 rounded border ${g.remaining > 0 && g.status !== 'expired' && (!g.expires_at || new Date(g.expires_at).getTime() > now) ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25' : 'bg-gray-500/10 text-gray-400 border-gray-500/20'}`}>{g.status === 'expired' || (g.expires_at && new Date(g.expires_at).getTime() <= now) ? 0 : g.remaining} left</span>
                      <span className={`text-[10px] px-2 py-0.5 rounded border capitalize ${g.status === 'claimed' ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25' : g.status === 'granted' && (!g.expires_at || new Date(g.expires_at).getTime() > now) ? 'bg-yellow-400/10 text-yellow-400 border-yellow-400/20' : 'bg-gray-500/10 text-gray-400 border-gray-500/20'}`}>{g.expires_at && new Date(g.expires_at).getTime() <= now && g.status === 'granted' ? 'expired' : g.status}</span>
                    </div>
                    <p className="text-[10px] text-gray-600 mt-1.5">
                      {formatDateTime(g.granted_at)}{g.reason ? ` · ${g.reason}` : ''}
                      {g.claim_deadline ? ` · Claim by ${formatDateTime(g.claim_deadline)}` : ''}
                      {g.expires_at ? ` · Expires ${formatDateTime(g.expires_at)}` : ''}
                    </p>
                  </div>
                </button>
              </div>
            </div>
              ))}
            </div>
          )}
        </>
      )}

      {showGrantModal && (
        <GrantBonusSpinsModal
          onClose={() => setShowGrantModal(false)}
          onGranted={() => { setShowGrantModal(false); void load(); }}
        />
      )}
    </div>
  );
}

type GrantBatchRow = {
  batchNumber: number;
  status: 'running' | 'done' | 'failed';
  granted: number;
  alreadyGranted: number;
};

function GrantBatchList({ batches, totalBatches }: { batches: GrantBatchRow[]; totalBatches: number | null }) {
  const doneCount = batches.filter((b) => b.status === 'done').length;
  const queuedCount = totalBatches === null ? 0 : Math.max(0, totalBatches - batches.length);
  return (
    <div className="mb-4">
      {totalBatches !== null && (
        <div className="mb-2">
          <div className="flex justify-between text-[10px] text-gray-400 mb-1">
            <span>{doneCount} of {totalBatches} batches done</span>
            <span>{Math.round((doneCount / totalBatches) * 100)}%</span>
          </div>
          <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
            <div className="h-full bg-xvn-teal transition-all duration-500" style={{ width: `${(doneCount / totalBatches) * 100}%` }} />
          </div>
        </div>
      )}
      <div className="space-y-1.5">
        {batches.map((b) => (
          <div key={b.batchNumber} className="flex items-center justify-between text-xs rounded-lg border border-white/10 px-3 py-2">
            <div className="flex items-center gap-2 text-gray-200">
              {b.status === 'running' && <Loader2 size={14} className="animate-spin text-xvn-volt" />}
              {b.status === 'done' && <Check size={14} className="text-emerald-400" />}
              {b.status === 'failed' && <AlertTriangle size={14} className="text-red-400" />}
              <span>Batch {b.batchNumber}{totalBatches !== null ? ` of ${totalBatches}` : ''}</span>
            </div>
            <span className={b.status === 'failed' ? 'text-red-400' : 'text-gray-400'}>
              {b.status === 'running' && 'Sending...'}
              {b.status === 'failed' && 'Failed'}
              {b.status === 'done' && `${b.granted} granted${b.alreadyGranted > 0 ? `, ${b.alreadyGranted} already had spins` : ''}`}
            </span>
          </div>
        ))}
        {Array.from({ length: queuedCount }, (_, i) => (
          <div key={`queued-${i}`} className="flex items-center justify-between text-xs rounded-lg border border-white/5 px-3 py-2 text-gray-500">
            <span>Batch {batches.length + i + 1} of {totalBatches}</span>
            <span>Queued</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function GrantBonusSpinsModal({ onClose, onGranted }: { onClose: () => void; onGranted: () => void }) {
  const [scope, setScope] = useState<'all' | 'selected'>('selected');
  const [amount, setAmount] = useState('1');
  const [reason, setReason] = useState('');
  const [claimDeadlineHours, setClaimDeadlineHours] = useState('');
  const [usageExpiryHours, setUsageExpiryHours] = useState('');
  const [search, setSearch] = useState('');
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [batches, setBatches] = useState<GrantBatchRow[]>([]);
  const [totalBatches, setTotalBatches] = useState<number | null>(null);
  const [completed, setCompleted] = useState(false);
  const [error, setError] = useState('');

  const loadUsers = useCallback(async () => {
    setLoadingUsers(true);
    const data = await fetchAdminUsers(search);
    setUsers(data);
    setLoadingUsers(false);
  }, [search]);

  useEffect(() => {
    if (scope !== 'selected') {
      setLoadingUsers(false);
      return;
    }
    const timer = setTimeout(loadUsers, 300);
    return () => clearTimeout(timer);
  }, [loadUsers, scope]);

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const [confirmGrantOpen, setConfirmGrantOpen] = useState(false);

  const handleSubmit = () => {
    const amt = parseInt(amount, 10);
    if (!Number.isInteger(amt) || amt <= 0 || amt > 1000) {
      setError('Enter a whole number between 1 and 1000.');
      return;
    }
    const targetIds = scope === 'all' ? [] : [...selected];
    if (scope === 'selected' && targetIds.length === 0) {
      setError('Select at least one member.');
      return;
    }
    const cdh = parseFloat(claimDeadlineHours);
    const ueh = parseFloat(usageExpiryHours);
    if (claimDeadlineHours.trim() !== '' && (!Number.isFinite(cdh) || cdh <= 0)) {
      setError('Claim deadline must be a positive number of hours (or leave blank for none).');
      return;
    }
    if (usageExpiryHours.trim() !== '' && (!Number.isFinite(ueh) || ueh <= 0)) {
      setError('Usage expiry must be a positive number of hours (or leave blank for none).');
      return;
    }
    setError('');
    setConfirmGrantOpen(true);
  };

  const executeGrant = async () => {
    setConfirmGrantOpen(false);
    const amt = parseInt(amount, 10);
    const targetIds = scope === 'all' ? [] : [...selected];
    const trimmedReason = reason.trim() || undefined;
    const cdh = parseFloat(claimDeadlineHours);
    const ueh = parseFloat(usageExpiryHours);
    const claimDeadlineSeconds = claimDeadlineHours.trim() !== '' ? Math.round(cdh * 3600) : null;
    const usageExpirySeconds = usageExpiryHours.trim() !== '' ? Math.round(ueh * 3600) : null;
    const sendKey = JSON.stringify([scope, [...targetIds].sort(), amt, trimmedReason ?? '', claimDeadlineSeconds, usageExpirySeconds]);
    const pending = loadPendingBonusSend();
    const sendId = pending?.key === sendKey ? pending.sendId : crypto.randomUUID();
    savePendingBonusSend({ key: sendKey, sendId });
    setSubmitting(true);
    setError('');
    setBatches([]);
    setTotalBatches(null);
    const result = await sendBonusSpins(
      scope === 'all' ? { allMembers: true } : { profileIds: targetIds },
      amt,
      sendId,
      { reason: trimmedReason, claimDeadlineSeconds, usageExpirySeconds },
      {
        onBatchStart: (batchNumber, total) => {
          setTotalBatches(total);
          setBatches((prev) => [...prev, { batchNumber, status: 'running', granted: 0, alreadyGranted: 0 }]);
        },
        onBatchDone: (batchNumber, counts) => {
          setBatches((prev) => prev.map((b) => (
            b.batchNumber === batchNumber
              ? { ...b, status: 'done', granted: counts.granted, alreadyGranted: counts.alreadyGranted }
              : b
          )));
        },
        onBatchFailed: (batchNumber) => {
          setBatches((prev) => prev.map((b) => (b.batchNumber === batchNumber ? { ...b, status: 'failed' } : b)));
        },
      },
    );
    setSubmitting(false);
    if (result.error) {
      setError(`${result.error} Pressing Send again finishes the rest without granting anyone twice.`);
      return;
    }
    clearPendingBonusSend();
    setCompleted(true);
  };

  const handleClose = () => {
    if (completed) onGranted();
    else onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4" onClick={handleClose}>
      <div className="bg-[var(--xvn-surface)] border xvn-hairline-border shadow-xvn rounded-xl p-5 w-full max-w-md max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-bold text-white">Grant Bonus Spins</h3>
          <button onClick={handleClose} className="text-gray-400 hover:text-white"><X size={20} /></button>
        </div>

        <div className="flex gap-2 mb-4">
          <button
            type="button"
            onClick={() => setScope('selected')}
            className={`flex-1 py-2 rounded-lg text-xs font-semibold border transition-colors ${scope === 'selected' ? 'bg-xvn-teal/15 border-xvn-teal/40 text-xvn-volt' : 'border-white/10 text-gray-400'}`}
          >
            <Users2 size={14} className="inline mr-1" /> Specific members
          </button>
          <button
            type="button"
            onClick={() => setScope('all')}
            className={`flex-1 py-2 rounded-lg text-xs font-semibold border transition-colors ${scope === 'all' ? 'bg-xvn-teal/15 border-xvn-teal/40 text-xvn-volt' : 'border-white/10 text-gray-400'}`}
          >
            <Users size={14} className="inline mr-1" /> All members
          </button>
        </div>

        {scope === 'all' && (
          <p className="text-[11px] text-yellow-400/80 bg-yellow-500/5 border border-yellow-500/20 rounded-lg p-2.5 mb-3">
            This will grant spins to every member in the database, not just the currently displayed search results. Use with care.
          </p>
        )}

        <label className="text-xs text-gray-400 block mb-1">Spins per member</label>
        <input
          type="number"
          min={1}
          max={1000}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          className="w-full bg-[var(--xvn-surface-input)] border xvn-hairline-border rounded-xl px-3 py-2.5 text-sm text-white focus:border-xvn-teal/60 focus:outline-none mb-3"
        />

        <label className="text-xs text-gray-400 block mb-1">Reason (optional)</label>
        <input
          type="text"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="e.g. promo, compensation"
          className="w-full bg-[var(--xvn-surface-input)] border xvn-hairline-border rounded-xl px-3 py-2.5 text-sm text-white placeholder-gray-600 focus:border-xvn-teal/60 focus:outline-none mb-3"
        />

        <div className="grid grid-cols-2 gap-3 mb-3">
          <div>
            <label className="text-xs text-gray-400 block mb-1">Claim deadline (h)</label>
            <input
              type="number"
              min={1}
              step={1}
              value={claimDeadlineHours}
              onChange={(e) => setClaimDeadlineHours(e.target.value)}
              placeholder="None"
              className="w-full bg-[var(--xvn-surface-input)] border xvn-hairline-border rounded-xl px-3 py-2.5 text-sm text-white placeholder-gray-600 focus:border-xvn-teal/60 focus:outline-none"
            />
          </div>
          <div>
            <label className="text-xs text-gray-400 block mb-1">Usage expiry (h)</label>
            <input
              type="number"
              min={1}
              step={1}
              value={usageExpiryHours}
              onChange={(e) => setUsageExpiryHours(e.target.value)}
              placeholder="None"
              className="w-full bg-[var(--xvn-surface-input)] border xvn-hairline-border rounded-xl px-3 py-2.5 text-sm text-white placeholder-gray-600 focus:border-xvn-teal/60 focus:outline-none"
            />
          </div>
        </div>
        <p className="text-[10px] text-gray-500 mb-3 -mt-1">Set how long members have to claim the spins, and how long the spins remain usable after claiming. Leave blank for no deadline.</p>

        {scope === 'selected' && (
          <div className="mb-3">
            <div className="relative mb-2">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search members..."
                className="w-full bg-[var(--xvn-surface-input)] border xvn-hairline-border rounded-xl pl-10 pr-4 py-2 text-sm text-white placeholder-gray-600 focus:border-xvn-teal/60 focus:outline-none"
              />
            </div>
            <div className="max-h-52 overflow-y-auto rounded-xl border xvn-hairline-border bg-[var(--xvn-surface-inset)]">
              {loadingUsers ? (
                <p className="text-center text-xs text-gray-500 py-4">Loading...</p>
              ) : users.length === 0 ? (
                <p className="text-center text-xs text-gray-500 py-4">No members found</p>
              ) : users.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => toggle(u.id)}
                  className={`w-full flex items-center gap-2 px-3 py-2 text-left border-b border-white/5 last:border-0 transition-colors ${selected.has(u.id) ? 'bg-xvn-teal/10' : 'hover:bg-white/5'}`}
                >
                  <div className={`w-4 h-4 rounded border flex-shrink-0 flex items-center justify-center ${selected.has(u.id) ? 'bg-xvn-teal border-xvn-teal' : 'border-white/20'}`}>
                    {selected.has(u.id) && <Check size={10} className="text-white text-on-accent" />}
                  </div>
                  <span className="text-xs text-white truncate">{u.username ? `@${u.username}` : u.first_name ?? 'Unknown'}</span>
                  <span className="text-[10px] text-gray-500 ml-auto">TG: {u.tg_id}</span>
                </button>
              ))}
            </div>
            <p className="text-[10px] text-gray-500 mt-1">{selected.size} selected</p>
          </div>
        )}

        {batches.length > 0 && <GrantBatchList batches={batches} totalBatches={totalBatches} />}

        {error && <p className="text-xs text-red-400 mb-3">{error}</p>}

        {completed && <p className="text-xs text-emerald-400 text-center mb-3">All batches completed. Review the results above, then close this window.</p>}

        <button
          type="button"
          onClick={completed ? onGranted : handleSubmit}
          disabled={submitting}
          className="w-full py-3 rounded-xl bg-xvn-teal/15 border border-xvn-teal/40 text-xvn-volt font-semibold text-sm btn-press disabled:opacity-50"
        >
          {submitting
            ? `Granting... ${batches.reduce((sum, b) => sum + b.granted, 0)} granted`
            : completed ? 'Done' : `Grant ${amount || '0'} spins${scope === 'all' ? ' to all' : ''}`}
        </button>
      </div>
      {confirmGrantOpen && (
        <AdminConfirmModal
          title="Confirm Bonus Spin Grant"
          message={scope === 'all'
            ? `Grant ${parseInt(amount, 10) || 0} bonus spins to ALL members?`
            : `Grant ${parseInt(amount, 10) || 0} bonus spins to ${selected.size} member${selected.size > 1 ? 's' : ''}?`}
          confirmLabel="Grant Spins"
          onCancel={() => setConfirmGrantOpen(false)}
          onConfirm={() => void executeGrant()}
        />
      )}
    </div>
  );
}

function BonusSpinsSection({ profileId, balance, grants, onChanged }: { profileId: string; balance: number; grants: BonusSpinGrantsForUser['grants']; onChanged?: (balance: number) => void }) {
  const now = Date.now();
  const pendingSpins = grants.reduce((total, grant) => {
    const expiresAt = grant.expires_at ? new Date(grant.expires_at).getTime() : null;
    const isAvailable = grant.is_active && grant.status === 'granted' && grant.remaining > 0 && (expiresAt === null || expiresAt > Date.now());
    return total + (isAvailable ? grant.remaining : 0);
  }, 0);
  const revocableBalance = grants.reduce((total, grant) => {
    const expiresAt = grant.expires_at ? new Date(grant.expires_at).getTime() : null;
    const isUsable = grant.is_active && grant.status !== 'expired' && grant.status !== 'revoked' && grant.remaining > 0 && (expiresAt === null || expiresAt > now);
    return total + (isUsable ? grant.remaining : 0);
  }, 0);
  const [revokeAmount, setRevokeAmount] = useState('1');
  const [submitting, setSubmitting] = useState(false);
  const [confirmRevokeAmt, setConfirmRevokeAmt] = useState<number | null>(null);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const handleRevoke = () => {
    const amt = parseInt(revokeAmount, 10);
    if (!Number.isInteger(amt) || amt <= 0) {
      setMsg({ type: 'error', text: 'Enter a positive whole number.' });
      return;
    }
    if (amt > revocableBalance) {
      setMsg({ type: 'error', text: `Only ${revocableBalance} usable spins remain.` });
      return;
    }
    setConfirmRevokeAmt(amt);
  };

  const executeRevoke = async (amt: number) => {
    setSubmitting(true);
    setMsg(null);
    const result = await revokeBonusSpins(profileId, amt);
    setSubmitting(false);
    setConfirmRevokeAmt(null);
    if (result.error) {
      setMsg({ type: 'error', text: result.error });
      return;
    }
    const newBalance = Math.max(balance - (result.revokedCount ?? 0), 0);
    setMsg({ type: 'success', text: `Revoked ${result.revokedCount ?? 0} bonus spins.` });
    onChanged?.(newBalance);
  };

  return (
    <div className="mb-4 rounded-xl border border-xvn-teal/25 bg-xvn-teal/5 p-4">
      <div className="flex items-center gap-2 mb-3">
        <Gift size={16} className="text-xvn-volt" />
        <h4 className="text-sm font-semibold text-white">Bonus Spins</h4>
        <div className="ml-auto text-right">
          <span className="block numeric-display text-sm font-bold text-emerald-400">{balance} claimed</span>
          {pendingSpins > 0 && <span className="block text-[10px] font-medium text-xvn-volt">{pendingSpins} pending claim</span>}
        </div>
      </div>
      <p className="text-[10px] text-gray-500 mb-3">Pending spins must be claimed by the member from Spin &amp; Win. Claimed spins can then be used there. Spins already used cannot be recovered.</p>

      {grants.length > 0 && (
        <div className="mb-3 space-y-1.5 max-h-32 overflow-y-auto">
          {grants.map((g) => (
            <div key={g.id} className="flex items-center justify-between rounded-lg bg-white/[0.03] px-3 py-2">
              <div className="min-w-0">
                <p className="text-xs text-white">{g.amount} spins{g.reason ? ` · ${g.reason}` : ''}</p>
                <p className="text-[10px] text-gray-500">
                  {formatDateTime(g.granted_at)}{g.granted_by ? ` · by ${g.granted_by}` : ''}
                  {g.claim_deadline ? ` · Claim by ${formatDateTime(g.claim_deadline)}` : ''}
                  {g.expires_at ? ` · Expires ${formatDateTime(g.expires_at)}` : ''}
                  {g.status ? ` · ${g.status}` : ''}
                </p>
              </div>
              <span className={`text-[10px] px-2 py-0.5 rounded border flex-shrink-0 ml-2 ${(g.is_active && g.remaining > 0 && g.status !== 'expired' && g.status !== 'revoked' && (!g.expires_at || new Date(g.expires_at).getTime() > now)) ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25' : 'bg-gray-500/10 text-gray-400 border-gray-500/20'}`}>
                {(g.status === 'expired' || g.status === 'revoked' || (g.expires_at && new Date(g.expires_at).getTime() <= now)) ? 0 : g.remaining}/{g.amount} left
              </span>
            </div>
          ))}
        </div>
      )}

      {revocableBalance > 0 && (
        <div className="flex gap-2 items-end">
          <div className="flex-1">
            <label className="text-[10px] text-gray-400 block mb-1">Revoke amount</label>
            <input
              type="number"
              min={1}
              max={revocableBalance}
              value={revokeAmount}
              onChange={(e) => setRevokeAmount(e.target.value)}
              className="w-full bg-[var(--xvn-surface-input)] border xvn-hairline-border rounded-lg px-3 py-2 text-sm text-white focus:border-xvn-teal/60 focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={handleRevoke}
            disabled={submitting}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-xs font-semibold btn-press disabled:opacity-50"
          >
            <RotateCcw size={12} /> {submitting ? 'Revoking...' : 'Revoke'}
          </button>
        </div>
      )}

      {msg && <p className={`text-[11px] mt-2 ${msg.type === 'error' ? 'text-red-400' : 'text-emerald-400'}`}>{msg.text}</p>}
      {confirmRevokeAmt !== null && (
        <AdminConfirmModal
          title="Revoke Bonus Spins"
          message={`Revoke ${Math.min(confirmRevokeAmt, revocableBalance)} unused bonus spins from this member?`}
          confirmLabel="Revoke Spins"
          danger
          loading={submitting}
          onCancel={() => setConfirmRevokeAmt(null)}
          onConfirm={() => void executeRevoke(confirmRevokeAmt)}
        />
      )}
    </div>
  );
}

function DetailStat({ label, value }: { label: string; value: string }) {
  return <div className="rounded-xl border xvn-hairline-border bg-[var(--xvn-surface-inset)] p-3 min-w-0"><p className="text-[10px] text-gray-500 truncate">{label}</p><p className="numeric-display text-sm font-semibold text-white mt-1 break-words">{value}</p></div>;
}

function HistoryList({ title, empty, items }: { title: string; empty: string; items: { id: string; label: string; meta: string }[] }) {
  return (
    <div>
      <div className="flex items-center justify-between mb-2"><h4 className="text-xs font-semibold text-gray-300">{title}</h4><span className="numeric-display text-[10px] text-gray-600">{items.length}</span></div>
      {items.length === 0 ? <p className="text-[10px] text-gray-600">{empty}</p> : <div className="space-y-1.5">{items.slice(0, 10).map((item) => <div key={item.id} className="flex items-center justify-between gap-3 rounded-lg bg-white/[0.03] px-3 py-2"><span className="text-xs text-white capitalize truncate">{item.label}</span><span className="text-[10px] text-gray-500 text-right flex-shrink-0">{item.meta}</span></div>)}</div>}
    </div>
  );
}

function DepositsTab({ onUserOpen }: { onUserOpen: (profileId: string) => void }) {
  const [deposits, setDeposits] = useState<AdminDeposit[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [confirmDeposit, setConfirmDeposit] = useState<AdminDeposit | null>(null);
  const [failDepositId, setFailDepositId] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [depositNotice, setDepositNotice] = useState<{ type: 'error' | 'success'; message: string } | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const loadVersionRef = useRef(0);

  const load = useCallback(async (runBackgroundRetry = true) => {
    const version = ++loadVersionRef.current;
    setLoading(true);
    setDepositNotice(null);
    const result = await fetchAdminDepositsResult(filter);
    if (loadVersionRef.current !== version) return;
    if (result.error) {
      setDeposits([]);
      setDepositNotice({ type: 'error', message: result.error });
    } else {
      setDeposits(result.deposits);
    }
    setLoading(false);

    if (runBackgroundRetry && !result.error && (filter === 'all' || filter === 'pending')) {
      void retryAdminPendingDeposits().then(async ({ error: retryError, results }) => {
        if (loadVersionRef.current !== version || retryError) return;
        const anyUpdated = (results ?? []).some((row) => row.status !== 'pending');
        if (!anyUpdated) return;
        const latest = await fetchAdminDepositsResult(filter);
        if (loadVersionRef.current !== version || latest.error) return;
        setDeposits(latest.deposits);
      });
    }
  }, [filter]);

  useEffect(() => { void load(true); }, [load]);

  const handleCopy = async (value: string, field: string) => {
    if (!value) return;
    const copied = await copyText(value);
    if (!copied) return;
    setCopiedField(field);
    window.setTimeout(() => setCopiedField(null), 1600);
  };

  const handleFailDeposit = async (depositId: string) => {
    setActionLoading(depositId);
    setDepositNotice(null);
    const { error } = await failAdminDeposit(depositId);
    setActionLoading(null);
    setFailDepositId(null);
    if (error) {
      setDepositNotice({ type: 'error', message: error });
    } else {
      setDepositNotice({ type: 'success', message: 'Deposit marked as failed.' });
      load();
    }
  };

  const handleConfirmDeposit = async (depositId: string, onChainTxHash?: string) => {
    setActionLoading(depositId);
    setConfirmError(null);
    setDepositNotice(null);
    const { error } = await confirmAdminDeposit(depositId, onChainTxHash);
    setActionLoading(null);
    if (error) {
      setConfirmError(error);
    } else {
      setConfirmDeposit(null);
      setDepositNotice({ type: 'success', message: 'Deposit confirmed and credited.' });
      load();
    }
  };

  const filters = ['all', 'pending', 'review', 'confirmed', 'failed'];

  return (
    <div>
      <SectionHeader title="Deposits" count={deposits.length} />
      {depositNotice && (
        <div className={`mb-4 rounded-xl border px-3 py-2 text-xs ${depositNotice.type === 'error' ? 'border-red-500/20 bg-red-500/10 text-red-300' : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-400'}`}>
          {depositNotice.message}
        </div>
      )}
      <div className="flex flex-wrap gap-2 mb-4">
        {filters.map(f => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`px-3 py-1 rounded-lg text-xs capitalize transition-all ${
              filter === f ? 'bg-xvn-teal/15 border border-xvn-teal/40 text-xvn-volt font-medium' : 'text-gray-500 border border-transparent'
            }`}
          >
            {f}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="text-center text-gray-500 py-8">Loading...</div>
      ) : deposits.length === 0 ? (
        <EmptyState message="No deposits found" />
      ) : (
        <div className="space-y-2">
          {deposits.map(d => (
            <div key={d.id} className="xvn-surface-panel rounded-xl p-3">
              <div className="flex items-center justify-between mb-1">
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => d.profile?.id && onUserOpen(d.profile.id)} className="text-sm font-medium text-white hover:text-xvn-volt transition-colors">
                    {d.profile?.username ? `@${d.profile.username}` : d.profile?.first_name ?? 'Unknown'}
                  </button>
                  <StatusBadge status={d.status} />
                </div>
                <span className="text-sm font-bold text-emerald-400">{formatBalance(d.amount)} {d.token}</span>
              </div>
              <div className="grid grid-cols-1 gap-1 text-[10px] text-gray-500 mb-1">
                <div className="flex items-center gap-1 min-w-0">
                  <span className="text-gray-600 shrink-0">On-chain TX:</span>
                  {d.on_chain_tx_hash ? (
                    <>
                      <span className="truncate font-mono">{d.on_chain_tx_hash.slice(0, 24)}...{d.on_chain_tx_hash.slice(-6)}</span>
                      <button
                        type="button"
                        onClick={() => void handleCopy(d.on_chain_tx_hash ?? '', `${d.id}:onchain`)}
                        className="flex-shrink-0 p-1 rounded text-xvn-volt hover:bg-xvn-teal/10"
                        title="Copy on-chain transaction hash"
                        aria-label="Copy on-chain transaction hash"
                      >
                        {copiedField === `${d.id}:onchain` ? <Check size={12} /> : <Copy size={12} />}
                      </button>
                    </>
                  ) : (
                    <span className="text-gray-600 italic">Not matched yet</span>
                  )}
                </div>
                <div className="flex items-center gap-1 min-w-0">
                  <span className="text-gray-600 shrink-0">Submitted:</span>
                  <span className="truncate font-mono">{d.tx_hash ? d.tx_hash.slice(0, 24) : 'N/A'}{d.tx_hash && d.tx_hash.length > 24 ? '...' : ''}</span>
                  {d.tx_hash && (
                    <button
                      type="button"
                      onClick={() => void handleCopy(d.tx_hash, `${d.id}:submitted`)}
                      className="flex-shrink-0 p-1 rounded text-gray-400 hover:bg-white/10"
                      title="Copy submitted transaction hash"
                      aria-label="Copy submitted transaction hash"
                    >
                      {copiedField === `${d.id}:submitted` ? <Check size={12} /> : <Copy size={12} />}
                    </button>
                  )}
                </div>
                <span>{formatDateTime(d.created_at)}</span>
                {d.credited && <span className="text-emerald-400">Credited</span>}
                {d.failure_reason && <span className="text-red-400/80">Reason: {d.failure_reason}</span>}
              </div>
              {((d.status === 'pending' || d.status === 'review' || d.status === 'failed') && !d.credited) && (
                <div className="flex gap-2 mt-2">
                  <button
                    onClick={() => setConfirmDeposit(d)}
                    disabled={actionLoading === d.id}
                    className="flex-1 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-medium btn-press disabled:opacity-50"
                  >
                    Confirm Deposit
                  </button>
                  {(d.status === 'pending' || d.status === 'review') && (
                    <button
                      onClick={() => setFailDepositId(d.id)}
                      disabled={actionLoading === d.id}
                      className="flex-1 py-1.5 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-xs font-medium btn-press disabled:opacity-50"
                    >
                      Fail Deposit
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {failDepositId && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setFailDepositId(null)}>
          <div className="bg-[var(--xvn-surface)] border xvn-hairline-border shadow-xvn rounded-xl p-5 w-full max-w-sm" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-white">Fail Deposit</h3>
              <button onClick={() => setFailDepositId(null)} className="text-gray-400 hover:text-white"><X size={20} /></button>
            </div>
            <p className="text-xs text-gray-400 mb-5">This marks the deposit as <span className="text-red-400 font-semibold">failed</span> without crediting the user. Use this when no payment was received for this submission.</p>
            <div className="flex gap-3">
              <button onClick={() => setFailDepositId(null)} className="flex-1 py-2.5 rounded-xl border xvn-hairline-border text-gray-400 text-sm">Cancel</button>
              <button
                onClick={() => void handleFailDeposit(failDepositId)}
                disabled={actionLoading === failDepositId}
                className="flex-1 py-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 font-semibold text-sm btn-press disabled:opacity-50"
              >
                {actionLoading === failDepositId ? 'Failing...' : 'Mark as Failed'}
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmDeposit && (
        <ConfirmDepositModal
          deposit={confirmDeposit}
          onClose={() => { setConfirmDeposit(null); setConfirmError(null); }}
          onConfirm={(onChainTxHash) => handleConfirmDeposit(confirmDeposit.id, onChainTxHash)}
          loading={actionLoading === confirmDeposit.id}
          error={confirmError}
        />
      )}
    </div>
  );
}

function ConfirmDepositModal({
  deposit, onClose, onConfirm, loading, error,
}: {
  deposit: AdminDeposit;
  onClose: () => void;
  onConfirm: (onChainTxHash: string) => void;
  loading: boolean;
  error: string | null;
}) {
  const [onChainTxHash, setOnChainTxHash] = useState(deposit.on_chain_tx_hash ?? '');

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-[var(--xvn-surface)] border xvn-hairline-border shadow-xvn rounded-xl p-5 w-full max-w-sm" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-bold text-white">Confirm Deposit</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-white"><X size={20} /></button>
        </div>

        <div className="space-y-3 mb-4">
          <div className="text-xs text-gray-400">
            <p>This will manually credit <span className="text-emerald-400 font-bold">{formatBalance(deposit.amount)} {deposit.token}</span> to the user's account.</p>
            <p className="mt-1 text-gray-500">Use this when on-chain verification failed or was delayed, but you have confirmed the transaction on the TON blockchain yourself.</p>
          </div>
          {(deposit.status === 'failed' || deposit.status === 'review') && (
            <div className="text-[10px] text-yellow-400/80 bg-yellow-500/5 border border-yellow-500/10 rounded-lg p-2">
              {deposit.status === 'review'
                ? 'Automatic verification moved this deposit to review after repeated retries. Confirming it will manually credit the user.'
                : 'This deposit was marked as failed by the automatic verification. Confirming it will override that result and credit the user.'}
            </div>
          )}
          <div>
            <label className="text-xs text-gray-400 mb-1 block">On-chain transaction hash</label>
            <input
              type="text"
              value={onChainTxHash}
              onChange={(e) => setOnChainTxHash(e.target.value)}
              placeholder="Paste the actual blockchain TX hash"
              className="w-full bg-[var(--xvn-surface-input)] border xvn-hairline-border rounded-xl px-3 py-2 text-xs text-white placeholder-gray-600 font-mono focus:border-xvn-teal/60 focus:outline-none transition-colors"
            />
            <p className="text-[10px] text-gray-600 mt-1">Paste the actual transaction hash from the TON blockchain. The submitted wallet payload is not a blockchain transaction hash.</p>
          </div>
        </div>

        {error && (
          <div className="mb-3 rounded-xl border border-red-500/25 bg-red-500/10 px-3 py-2 text-xs text-red-300">
            {error}
          </div>
        )}

        <button
          onClick={() => onConfirm(onChainTxHash.trim())}
          disabled={loading || !onChainTxHash.trim()}
          className="w-full py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-400 font-semibold text-sm btn-press disabled:opacity-50"
        >
          {loading ? 'Confirming...' : 'Confirm & Credit Deposit'}
        </button>
      </div>
    </div>
  );
}

function WithdrawalsTab({ onUserOpen }: { onUserOpen: (profileId: string) => void }) {
  const [withdrawals, setWithdrawals] = useState<AdminWithdrawal[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('pending');
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [actionModal, setActionModal] = useState<{ withdrawal: AdminWithdrawal; action: 'approve' | 'reject' | 'paid' | 'undo_paid' | 'correct_hash' } | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [withdrawalNotice, setWithdrawalNotice] = useState<{ type: 'error' | 'warning' | 'success'; message: string } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setWithdrawalNotice(null);
    const result = await fetchAdminWithdrawalsResult(filter);
    if (result.error) {
      setWithdrawals([]);
      setWithdrawalNotice({ type: 'error', message: result.error });
    } else {
      setWithdrawals(result.withdrawals);
    }
    setLoading(false);
  }, [filter]);

  useEffect(() => { load(); }, [load]);

  const handleCopy = async (value: string, field: string) => {
    if (!value) return;
    const copied = await copyText(value);
    if (!copied) return;
    setCopiedField(field);
    window.setTimeout(() => setCopiedField(null), 1600);
  };

  const handleAction = async (requestId: string, action: 'approve' | 'reject' | 'paid' | 'undo_paid' | 'correct_hash', adminNote?: string, txHash?: string) => {
    setActionLoading(requestId);
    setActionError(null);
    setWithdrawalNotice(null);
    const { error, warning } = await processWithdrawalAction(requestId, action, adminNote, txHash);
    setActionLoading(null);
    if (error) {
      setActionError(error);
    } else {
      setActionModal(null);
      load();
      if (warning) {
        setWithdrawalNotice({ type: 'warning', message: warning });
      }
    }
  };

  const filters = ['pending', 'approved', 'paid', 'rejected', 'all'];

  return (
    <div>
      <SectionHeader title="Withdrawals" count={withdrawals.length} />
      {withdrawalNotice && (
        <div className={`mb-4 rounded-xl border px-3 py-2 text-xs ${
          withdrawalNotice.type === 'error'
            ? 'border-red-500/20 bg-red-500/10 text-red-300'
            : withdrawalNotice.type === 'warning'
              ? 'border-amber-500/25 bg-amber-500/10 text-amber-300'
              : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-400'
        }`}>
          {withdrawalNotice.message}
        </div>
      )}
      <div className="flex gap-2 mb-4 overflow-x-auto no-scrollbar">
        {filters.map(f => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`px-3 py-1 rounded-lg text-xs capitalize transition-all whitespace-nowrap ${
              filter === f ? 'bg-xvn-teal/15 border border-xvn-teal/40 text-xvn-volt font-medium' : 'text-gray-500 border border-transparent'
            }`}
          >
            {f}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="text-center text-gray-500 py-8">Loading...</div>
      ) : withdrawals.length === 0 ? (
        <EmptyState message="No withdrawals found" />
      ) : (
        <div className="space-y-2">
          {withdrawals.map(w => (
            <div key={w.id} className="xvn-surface-panel rounded-xl p-4">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => w.profile?.id && onUserOpen(w.profile.id)} className="text-sm font-medium text-white hover:text-xvn-volt transition-colors">
                    {w.profile?.username ? `@${w.profile.username}` : w.profile?.first_name ?? 'Unknown'}
                  </button>
                  <StatusBadge status={w.status} />
                </div>
                <div className="flex items-center gap-1">
                  <span className="text-sm font-bold text-xvn-volt">{formatBalance(w.amount)} {w.token}</span>
                  <button
                    type="button"
                    onClick={() => void handleCopy(formatBalance(w.amount), `${w.id}:amount`)}
                    className="flex-shrink-0 p-1 rounded text-xvn-volt hover:bg-xvn-teal/10"
                    title="Copy withdrawal amount"
                    aria-label="Copy withdrawal amount"
                  >
                    {copiedField === `${w.id}:amount` ? <Check size={13} /> : <Copy size={13} />}
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 text-[10px] text-gray-500 mb-2">
                <div className="flex items-center gap-1 min-w-0">
                  <span className="truncate">Wallet: {(() => { const a = toUserFriendlyAddress(w.wallet_address, false); return a.slice(0, 8) + '...' + a.slice(-6); })()}</span>
                  <button
                    type="button"
                    onClick={() => void handleCopy(toUserFriendlyAddress(w.wallet_address, false), `${w.id}:wallet`)}
                    className="flex-shrink-0 p-1 rounded text-xvn-volt hover:bg-xvn-teal/10"
                    title="Copy full withdrawal address"
                    aria-label="Copy full withdrawal address"
                  >
                    {copiedField === `${w.id}:wallet` ? <Check size={13} /> : <Copy size={13} />}
                  </button>
                </div>
                <span>TG: {w.profile?.tg_id ?? '—'}</span>
                <span>Requested: {formatDateTime(w.created_at)}</span>
                <span>Processed: {w.processed_at ? formatDateTime(w.processed_at) : '—'}</span>
                {w.tx_hash && (
                  <div className="col-span-2 flex items-center gap-1 min-w-0">
                    <span className="truncate">TX: {w.tx_hash.slice(0, 30)}...</span>
                    <button
                      type="button"
                      onClick={() => void handleCopy(w.tx_hash ?? '', `${w.id}:tx`)}
                      className="flex-shrink-0 p-1 rounded text-xvn-volt hover:bg-xvn-teal/10"
                      title="Copy full transaction hash"
                      aria-label="Copy full transaction hash"
                    >
                      {copiedField === `${w.id}:tx` ? <Check size={13} /> : <Copy size={13} />}
                    </button>
                  </div>
                )}
                {w.admin_note && <span className="col-span-2 text-yellow-400/80">Note: {w.admin_note}</span>}
              </div>
              {w.status === 'pending' && (
                <div className="flex gap-2 mt-2">
                  <button
                    onClick={() => setActionModal({ withdrawal: w, action: 'approve' })}
                    disabled={actionLoading === w.id}
                    className="flex-1 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-medium btn-press disabled:opacity-50"
                  >
                    Approve
                  </button>
                  <button
                    onClick={() => setActionModal({ withdrawal: w, action: 'reject' })}
                    disabled={actionLoading === w.id}
                    className="flex-1 py-1.5 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-xs font-medium btn-press disabled:opacity-50"
                  >
                    Reject
                  </button>
                </div>
              )}
              {w.status === 'approved' && (
                <div className="flex gap-2 mt-2">
                  <button
                    onClick={() => setActionModal({ withdrawal: w, action: 'paid' })}
                    disabled={actionLoading === w.id}
                    className="flex-1 py-1.5 rounded-lg bg-xvn-teal/15 border border-xvn-teal/35 text-xvn-volt text-xs font-medium btn-press disabled:opacity-50"
                  >
                    Mark as Paid
                  </button>
                  <button
                    onClick={() => setActionModal({ withdrawal: w, action: 'reject' })}
                    disabled={actionLoading === w.id}
                    className="flex-1 py-1.5 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-xs font-medium btn-press disabled:opacity-50"
                  >
                    Reject
                  </button>
                </div>
              )}
              {w.status === 'paid' && (
                <div className="grid grid-cols-2 gap-2 mt-2">
                  <button
                    onClick={() => setActionModal({ withdrawal: w, action: 'correct_hash' })}
                    disabled={actionLoading === w.id}
                    className="py-1.5 rounded-lg bg-yellow-500/10 border border-yellow-500/20 text-yellow-300 text-xs font-medium btn-press disabled:opacity-50"
                  >
                    Correct Hash
                  </button>
                  <button
                    onClick={() => setActionModal({ withdrawal: w, action: 'undo_paid' })}
                    disabled={actionLoading === w.id}
                    className="py-1.5 rounded-lg bg-orange-500/10 border border-orange-500/20 text-orange-300 text-xs font-medium btn-press disabled:opacity-50"
                  >
                    Undo Paid
                  </button>
                </div>
              )}
              {w.status === 'rejected' && (
                <button
                  onClick={() => setActionModal({ withdrawal: w, action: 'approve' })}
                  disabled={actionLoading === w.id}
                  className="w-full mt-2 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-medium btn-press disabled:opacity-50"
                >
                  Approve Again
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {actionModal && (
        <WithdrawalActionModal
          withdrawal={actionModal.withdrawal}
          action={actionModal.action}
          onClose={() => { setActionModal(null); setActionError(null); }}
          onConfirm={(note, txHash) => handleAction(actionModal.withdrawal.id, actionModal.action, note, txHash)}
          loading={actionLoading === actionModal.withdrawal.id}
          error={actionError}
        />
      )}
    </div>
  );
}

function WithdrawalActionModal({
  withdrawal, action, onClose, onConfirm, loading, error,
}: {
  withdrawal: AdminWithdrawal;
  action: 'approve' | 'reject' | 'paid' | 'undo_paid' | 'correct_hash';
  onClose: () => void;
  onConfirm: (note: string, txHash: string) => void;
  loading: boolean;
  error: string | null;
}) {
  const [note, setNote] = useState('');
  const [txHash, setTxHash] = useState(action === 'correct_hash' ? withdrawal.tx_hash ?? '' : '');

  const actionLabel = action === 'approve'
    ? 'Approve'
    : action === 'reject'
      ? 'Reject'
      : action === 'paid'
        ? 'Mark as Paid'
        : action === 'correct_hash'
          ? 'Correct Hash'
          : 'Undo Paid';
  const actionStyle = action === 'reject'
    ? 'bg-red-500/10 border-red-500/30 text-red-400'
    : action === 'paid'
      ? 'bg-xvn-teal/15 border-xvn-teal/40 text-xvn-volt'
      : action === 'correct_hash'
        ? 'bg-yellow-500/10 border-yellow-500/20 text-yellow-300'
        : action === 'undo_paid'
          ? 'bg-orange-500/10 border-orange-500/20 text-orange-300'
          : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-400';

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-[var(--xvn-surface)] border xvn-hairline-border shadow-xvn rounded-xl p-5 w-full max-w-sm" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-bold text-white">{actionLabel} Withdrawal</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-white"><X size={20} /></button>
        </div>
        <div className="mb-4 text-sm text-gray-400">
          <p>{formatBalance(withdrawal.amount)} {withdrawal.token}</p>
          <p className="text-xs text-gray-600 mt-1">Wallet: {toUserFriendlyAddress(withdrawal.wallet_address, false)}</p>
          {action === 'approve' && withdrawal.status === 'rejected' && (
            <p className="text-xs text-yellow-400/80 mt-2">This withdrawal was previously rejected. Approving will re-deduct the amount from the user's balance.</p>
          )}
          {action === 'undo_paid' && (
            <p className="text-xs text-orange-300/90 mt-2">This returns the request to Approved, clears the hash, removes the paid notifications, and does not change the user's balance.</p>
          )}
          {action === 'correct_hash' && (
            <p className="text-xs text-yellow-300/90 mt-2">Only the transaction hash will change. The withdrawal remains Paid.</p>
          )}
        </div>
        {(action === 'paid' || action === 'correct_hash') && (
          <div className="mb-3">
            <label className="text-xs text-gray-400 mb-1 block">Transaction Hash *</label>
            <input
              type="text"
              value={txHash}
              onChange={(e) => setTxHash(e.target.value)}
              placeholder="Enter TX hash"
              className="w-full bg-[var(--xvn-surface-input)] border xvn-hairline-border rounded-xl px-3 py-2 text-sm text-white placeholder-gray-600 focus:border-xvn-teal/60 focus:outline-none"
            />
          </div>
        )}
        <div className="mb-4">
          <label className="text-xs text-gray-400 mb-1 block">Admin Note</label>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Optional note..."
            rows={2}
            className="w-full bg-[var(--xvn-surface-input)] border xvn-hairline-border rounded-xl px-3 py-2 text-sm text-white placeholder-gray-600 focus:border-xvn-teal/60 focus:outline-none resize-none"
          />
        </div>
        {error && (
          <div className="mb-3 rounded-xl border border-red-500/25 bg-red-500/10 px-3 py-2 text-xs text-red-300">
            {error}
          </div>
        )}
        <button
          onClick={() => onConfirm(note, txHash)}
          disabled={loading || ((action === 'paid' || action === 'correct_hash') && !txHash.trim())}
          className={`w-full py-2.5 rounded-xl ${actionStyle} font-semibold text-sm btn-press disabled:opacity-50`}
        >
          {loading ? 'Processing...' : actionLabel}
        </button>
      </div>
    </div>
  );
}

const TRANSACTIONS_PAGE_SIZE = 50;

function TransactionsTab({ onUserOpen }: { onUserOpen: (profileId: string) => void }) {
  const [transactions, setTransactions] = useState<AdminTransactionRow[]>([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const requestIdRef = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      const nextSearch = search.trim();
      setDebouncedSearch(nextSearch);
      setPage(0);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setError('');
    void fetchAdminTransactionsPage({
      search: debouncedSearch,
      offset: page * TRANSACTIONS_PAGE_SIZE,
      limit: TRANSACTIONS_PAGE_SIZE,
    }).then((result) => {
      if (requestId !== requestIdRef.current) return;
      setTransactions(result.transactions);
      setTotal(result.total);
      setHasMore(result.hasMore);
      setError(result.error ?? '');
      setLoading(false);
    });
  }, [debouncedSearch, page]);

  const totalPages = Math.max(1, Math.ceil(total / TRANSACTIONS_PAGE_SIZE));
  const rangeStart = total === 0 ? 0 : page * TRANSACTIONS_PAGE_SIZE + 1;
  const rangeEnd = page * TRANSACTIONS_PAGE_SIZE + transactions.length;

  return (
    <div>
      <SectionHeader title="Transactions" count={total} />
      <div className="relative mb-4">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by user, @username, TG ID, type, status, or description..."
          className="w-full bg-[var(--xvn-surface-input)] border xvn-hairline-border rounded-xl pl-10 pr-9 py-2.5 text-sm text-white placeholder-gray-600 focus:border-xvn-teal/60 focus:outline-none"
        />
        {search && (
          <button
            type="button"
            onClick={() => setSearch('')}
            aria-label="Clear transaction search"
            className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-white"
          >
            <X size={15} />
          </button>
        )}
      </div>
      {error && <p className="mb-4 text-xs text-red-400">{error}</p>}
      {loading ? (
        <div className="text-center text-gray-500 py-8">Loading...</div>
      ) : transactions.length === 0 ? (
        <EmptyState message="No transactions found" />
      ) : (
        <>
          <div className="space-y-1">
            {transactions.map(tx => (
              <div key={tx.id} className="xvn-surface-panel rounded-lg p-3 flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className={`text-xs font-semibold capitalize ${getAdminTransactionTypeColor(tx.type)}`}>
                      {getAdminTransactionTypeLabel(tx.type)}
                    </span>
                    <StatusBadge status={tx.status} />
                  </div>
                  <p className="text-[10px] text-gray-500 mt-0.5">
                    <button type="button" onClick={() => tx.profile?.id && onUserOpen(tx.profile.id)} className="hover:text-xvn-volt transition-colors">
                      {tx.profile?.username ? `@${tx.profile.username}` : tx.profile?.first_name ?? 'Unknown'}
                    </button>
                    {' · '}
                    {formatDateTime(tx.created_at)}
                  </p>
                  {tx.description && <p className="text-[10px] text-gray-600 mt-0.5 truncate">{tx.description}</p>}
                </div>
                {(() => {
                  const txCurrency = tx.token
                    ? (tx.token.toUpperCase() === 'MNX' ? 'AVX' : tx.token.toUpperCase())
                    : tx.type === 'task' || tx.type === 'daily' || tx.type === 'spin' || tx.type === 'mining'
                    ? 'AVX'
                    : null;
                  return (
                    <span className={`text-sm font-bold flex-shrink-0 ${tx.amount >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                      {tx.amount >= 0 ? '+' : ''}{formatBalance(tx.amount)}{txCurrency ? ` ${txCurrency}` : ''}
                    </span>
                  );
                })()}
              </div>
            ))}
          </div>
          <div className="mt-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-gray-500">
            <span>
              Showing {rangeStart}–{rangeEnd} of {total} transactions (Page {page + 1} of {totalPages})
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                disabled={page === 0 || loading}
                className="flex items-center gap-1 rounded-xl border xvn-hairline-border bg-[var(--xvn-surface-inset)] px-3 py-1.5 text-xs text-gray-200 hover:border-xvn-teal/50 hover:text-white disabled:opacity-40"
              >
                <ChevronLeft size={14} /> Previous
              </button>
              <button
                type="button"
                onClick={() => setPage((p) => p + 1)}
                disabled={!hasMore || loading}
                className="flex items-center gap-1 rounded-xl border xvn-hairline-border bg-[var(--xvn-surface-inset)] px-3 py-1.5 text-xs text-gray-200 hover:border-xvn-teal/50 hover:text-white disabled:opacity-40"
              >
                Next <ChevronRight size={14} />
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function TasksTab() {
  const [tasks, setTasks] = useState<(Task & { completion_count?: number })[]>([]);
  const [loading, setLoading] = useState(true);
  const [section, setSection] = useState<'active' | 'inactive'>('active');
  const [editReward, setEditReward] = useState('');
  const [editRewardCurrency, setEditRewardCurrency] = useState<TaskRewardCurrency>('AVX');
  const [editError, setEditError] = useState<string | null>(null);
  const [editingTask, setEditingTask] = useState<(Task & { completion_count?: number }) | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editActionUrl, setEditActionUrl] = useState('');
  const [editIcon, setEditIcon] = useState('check-square');
  const [editVerificationType, setEditVerificationType] = useState('');
  const [editSortOrder, setEditSortOrder] = useState('100');
  const [editRequirement, setEditRequirement] = useState('1');
  const [editChannelId, setEditChannelId] = useState('');
  const [editChannelUsername, setEditChannelUsername] = useState('');
  const [taskSaving, setTaskSaving] = useState(false);
  const [taskNotice, setTaskNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [pendingTaskUpdates, setPendingTaskUpdates] = useState<{
    taskId: string;
    updates: {
      title?: string;
      description?: string | null;
      actionUrl?: string | null;
      icon?: string;
      sortOrder?: number;
      verificationType?: string | null;
      verificationRequirement?: number | null;
      verificationChannelId?: string;
      verificationChannelUsername?: string | null;
      ensureInviteLink?: boolean;
      reward?: number;
      rewardCurrency?: TaskRewardCurrency;
    };
  } | null>(null);

  const [creatingTask, setCreatingTask] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newReward, setNewReward] = useState('0.5');
  const [newRewardCurrency, setNewRewardCurrency] = useState<TaskRewardCurrency>('AVX');
  const [newIcon, setNewIcon] = useState('check-square');
  const [newVerificationType, setNewVerificationType] = useState('');
  const [newRequirement, setNewRequirement] = useState('1');
  const [newChannelId, setNewChannelId] = useState('');
  const [newChannelUsername, setNewChannelUsername] = useState('');
  const [newActionUrl, setNewActionUrl] = useState('');
  const [newSortOrder, setNewSortOrder] = useState('100');
  const [newIsActive, setNewIsActive] = useState(true);
  const [createError, setCreateError] = useState<string | null>(null);
  const [taskCreating, setTaskCreating] = useState(false);

  const loadTasks = useCallback(async () => {
    setLoading(true);
    const result = await fetchAdminTasksResult();
    setTasks(result.tasks);
    if (result.error) {
      setTaskNotice({ type: 'error', message: result.error });
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadTasks();
  }, [loadTasks]);

  const sortTasksList = (list: (Task & { completion_count?: number })[]) =>
    [...list].sort((a, b) => {
      if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
      return new Date(a.created_at ?? 0).getTime() - new Date(b.created_at ?? 0).getTime();
    });

  const applyTaskUpdate = (updated: Task) => {
    setTasks((current) =>
      sortTasksList(current.map((item) => (item.id === updated.id ? { ...item, ...updated } : item))),
    );
  };

  const openCreateModal = () => {
    setNewTitle('');
    setNewDescription('');
    setNewReward('0.5');
    setNewRewardCurrency('AVX');
    setNewIcon('check-square');
    setNewVerificationType('');
    setNewRequirement('1');
    setNewChannelId('');
    setNewChannelUsername('');
    setNewActionUrl('');
    setNewSortOrder('100');
    setNewIsActive(true);
    setCreateError(null);
    setTaskNotice(null);
    setCreatingTask(true);
  };

  const handleCreateTask = async () => {
    const title = newTitle.trim();
    if (!title) {
      setCreateError('Title is required.');
      return;
    }
    const reward = Number(newReward);
    if (!Number.isFinite(reward) || reward <= 0 || reward > 1000) {
      setCreateError(`Reward must be greater than 0 and up to 1000 ${newRewardCurrency}.`);
      return;
    }
    const sortOrder = Number(newSortOrder);
    if (!Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 10000) {
      setCreateError('Sort order must be a whole number between 0 and 10000.');
      return;
    }
    const requiresCount =
      newVerificationType === 'referral_count'
      || newVerificationType === 'referral_deposit_count'
      || newVerificationType === 'swap_count';
    const requirementNum = requiresCount ? Number(newRequirement) : undefined;
    if (requiresCount && (!Number.isInteger(requirementNum) || (requirementNum ?? 0) < 1 || (requirementNum ?? 0) > 10000)) {
      setCreateError('Required count must be a whole number between 1 and 10000.');
      return;
    }

    setTaskCreating(true);
    setCreateError(null);
    const result = await createAdminTask({
      title,
      description: newDescription.trim() || null,
      reward,
      rewardCurrency: newRewardCurrency,
      icon: newIcon,
      sortOrder,
      isActive: newIsActive,
      verificationType: newVerificationType || null,
      verificationRequirement: requirementNum ?? null,
      verificationChannelId:
        newVerificationType === 'channel_join' || newVerificationType === 'channel_join_request'
          ? newChannelId.trim()
          : undefined,
      verificationChannelUsername:
        newVerificationType === 'channel_join' && newChannelUsername.trim()
          ? newChannelUsername.trim()
          : undefined,
      actionUrl: newActionUrl.trim() || null,
      ensureInviteLink: newVerificationType === 'channel_join_request' && !newActionUrl.trim(),
    });
    setTaskCreating(false);
    if (result.error || !result.task) {
      setCreateError(result.error ?? 'Could not create task.');
      return;
    }
    setTasks((current) => sortTasksList([...current, { ...result.task!, completion_count: 0 }]));
    setSection(result.task.is_active ? 'active' : 'inactive');
    setCreatingTask(false);
    setTaskNotice({ type: 'success', message: 'Task created.' });
  };

  const handleToggleTask = async (task: Task) => {
    setTaskNotice(null);
    const result = await updateAdminTask(task.id, { isActive: !task.is_active });
    if (result.error || !result.task) {
      setTaskNotice({ type: 'error', message: result.error ?? 'Could not update task.' });
      return;
    }
    applyTaskUpdate(result.task);
    setTaskNotice({ type: 'success', message: result.task.is_active ? 'Task turned on and moved to Active.' : 'Task turned off and moved to Inactive.' });
  };

  const handleCreateInviteLink = async (task: Task) => {
    setTaskNotice(null);
    const result = await updateAdminTask(task.id, { ensureInviteLink: true });
    if (result.error || !result.task) {
      setTaskNotice({ type: 'error', message: result.error ?? 'Could not create invite link.' });
      return;
    }
    applyTaskUpdate(result.task);
    setTaskNotice({ type: 'success', message: 'Invite link created.' });
  };

  const openTaskEditor = (task: Task & { completion_count?: number }) => {
    setEditingTask(task);
    setEditTitle(task.title);
    setEditDescription(task.description ?? '');
    setEditActionUrl(task.action_url ?? '');
    setEditIcon(task.icon || 'check-square');
    setEditVerificationType(task.verification_type ?? '');
    setEditSortOrder(String(task.sort_order ?? 100));
    setEditRequirement(String(task.verification_requirement ?? 1));
    setEditChannelId(task.verification_channel_id ?? '');
    setEditChannelUsername(task.verification_channel_username ?? '');
    setEditReward(String(task.reward));
    setEditRewardCurrency(getTaskRewardCurrency(task.reward_currency));
    setEditError(null);
    setTaskNotice(null);
  };

  const executeSaveTask = async (
    taskId: string,
    updates: {
      title?: string;
      description?: string | null;
      actionUrl?: string | null;
      icon?: string;
      sortOrder?: number;
      verificationType?: string | null;
      verificationRequirement?: number | null;
      verificationChannelId?: string;
      verificationChannelUsername?: string | null;
      ensureInviteLink?: boolean;
      reward?: number;
      rewardCurrency?: TaskRewardCurrency;
    },
  ) => {
    setTaskSaving(true);
    const result = await updateAdminTask(taskId, updates);
    setTaskSaving(false);
    setPendingTaskUpdates(null);
    if (result.error || !result.task) {
      setEditError(result.error ?? 'Could not update task.');
      return;
    }
    applyTaskUpdate(result.task);
    setEditingTask(null);
    setTaskNotice({ type: 'success', message: 'Task updated.' });
  };

  const handleSaveTask = async () => {
    if (!editingTask) return;
    const updates: {
      title?: string;
      description?: string | null;
      actionUrl?: string | null;
      icon?: string;
      sortOrder?: number;
      verificationType?: string | null;
      verificationRequirement?: number | null;
      verificationChannelId?: string;
      verificationChannelUsername?: string | null;
      ensureInviteLink?: boolean;
      reward?: number;
      rewardCurrency?: TaskRewardCurrency;
    } = {};
    const title = editTitle.trim();
    if (!title) {
      setEditError('Title is required.');
      return;
    }
    if (title !== editingTask.title) updates.title = title;
    const trimmedDesc = editDescription.trim();
    if (trimmedDesc !== (editingTask.description ?? '').trim()) {
      updates.description = trimmedDesc || null;
    }
    const trimmedUrl = editActionUrl.trim();
    if (trimmedUrl !== (editingTask.action_url ?? '').trim()) {
      updates.actionUrl = trimmedUrl || null;
    }
    if (editIcon !== (editingTask.icon || 'check-square')) {
      updates.icon = editIcon;
    }
    const sortOrder = Number(editSortOrder);
    if (!Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 10000) {
      setEditError('Sort order must be a whole number between 0 and 10000.');
      return;
    }
    if (sortOrder !== (editingTask.sort_order ?? 100)) {
      updates.sortOrder = sortOrder;
    }
    const nextVerificationType = editVerificationType || null;
    const prevVerificationType = editingTask.verification_type ?? null;
    if (nextVerificationType !== prevVerificationType) {
      updates.verificationType = nextVerificationType;
    }
    const isCountTask =
      nextVerificationType === 'referral_count'
      || nextVerificationType === 'referral_deposit_count'
      || nextVerificationType === 'swap_count';
    if (isCountTask) {
      const reqCount = Number(editRequirement);
      if (!Number.isInteger(reqCount) || reqCount < 1 || reqCount > 10000) {
        setEditError('Required count must be a whole number between 1 and 10000.');
        return;
      }
      if (reqCount !== editingTask.verification_requirement || updates.verificationType !== undefined) {
        updates.verificationRequirement = reqCount;
      }
    }
    const reward = Number(editReward);
    if (!Number.isFinite(reward) || reward <= 0 || reward > 1000) {
      setEditError(`Reward must be greater than 0 and up to 1000 ${editRewardCurrency}.`);
      return;
    }
    if (reward !== Number(editingTask.reward)) updates.reward = reward;
    if (editRewardCurrency !== getTaskRewardCurrency(editingTask.reward_currency)) {
      updates.rewardCurrency = editRewardCurrency;
    }
    const hasChannel = nextVerificationType === 'channel_join' || nextVerificationType === 'channel_join_request';
    const channelId = editChannelId.trim();
    if (hasChannel && !/^-?\d{5,20}$/.test(channelId)) {
      setEditError('Channel ID must be a numeric Telegram chat ID such as -1001234567890.');
      return;
    }
    const channelChanged = hasChannel && channelId !== (editingTask.verification_channel_id ?? '');
    if (nextVerificationType === 'channel_join') {
      const username = editChannelUsername.trim().replace(/^@/, '');
      if (username !== (editingTask.verification_channel_username ?? '')) {
        updates.verificationChannelUsername = username || null;
      }
    }
    if (nextVerificationType === 'channel_join_request' && !trimmedUrl) {
      updates.ensureInviteLink = true;
    }
    if (channelChanged) {
      updates.verificationChannelId = channelId;
      if (editingTask.verification_channel_id) {
        setPendingTaskUpdates({ taskId: editingTask.id, updates });
        return;
      }
    }
    if (Object.keys(updates).length === 0) {
      setEditingTask(null);
      return;
    }
    await executeSaveTask(editingTask.id, updates);
  };

  const activeTasks = tasks.filter((task) => task.is_active);
  const inactiveTasks = tasks.filter((task) => !task.is_active);
  const visibleTasks = section === 'active' ? activeTasks : inactiveTasks;

  return (
    <div>
      <div className="flex items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-bold text-white">Tasks</h2>
          <span className="text-xs text-gray-500">{tasks.length} total</span>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-xvn-teal/40 bg-xvn-teal/15 text-xvn-volt flex items-center gap-1.5 hover:bg-xvn-teal/25 transition-colors"
        >
          <Plus size={14} /> New Task
        </button>
      </div>
      <div className="grid grid-cols-2 gap-1 p-1 mb-4 rounded-xl bg-[var(--xvn-surface-inset)] border xvn-hairline-border">
        {([
          { key: 'active', label: 'Active', count: activeTasks.length },
          { key: 'inactive', label: 'Inactive', count: inactiveTasks.length },
        ] as const).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setSection(tab.key)}
              className={`py-2 rounded-lg text-xs font-semibold transition-colors ${section === tab.key ? 'bg-xvn-teal/20 text-xvn-volt' : 'text-gray-400 hover:text-white'}`}
            >
              {tab.label} ({tab.count})
            </button>
          ))}
        </div>
        {taskNotice && (
          <div className={`mb-4 rounded-xl border px-3 py-2 text-xs ${taskNotice.type === 'error' ? 'border-red-500/20 bg-red-500/10 text-red-300' : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-400'}`}>
            {taskNotice.message}
          </div>
        )}
        {loading ? (
          <div className="text-center text-gray-500 py-8">Loading...</div>
        ) : visibleTasks.length === 0 ? (
          <EmptyState message={section === 'active' ? 'No active tasks found' : 'No inactive tasks found'} />
        ) : (
          <div className="space-y-2">
            {visibleTasks.map(t => (
              <div key={t.id} className="xvn-surface-panel rounded-xl p-4">
                <div className="flex items-start justify-between gap-3 mb-2">
                  <div className="flex items-start gap-2 min-w-0">
                    {(() => {
                      const Icon = adminTaskIconMap[t.icon] || CheckSquare;
                      return (
                        <span className="w-8 h-8 rounded-lg bg-[var(--xvn-surface-inset)] border xvn-hairline-border flex-shrink-0 flex items-center justify-center">
                          <Icon size={16} className="text-xvn-volt" />
                        </span>
                      );
                    })()}
                    <span className="text-sm font-medium text-white break-words">{t.title}</span>
                  </div>
                  <span className="text-sm font-bold text-emerald-400 flex-shrink-0">
                    +{formatBalance(t.reward)} {getTaskRewardCurrency(t.reward_currency)}
                  </span>
                </div>
                {t.description && <p className="text-xs text-gray-500 mb-2 break-words">{t.description}</p>}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-gray-500">
                  <span className={t.is_active ? 'text-emerald-400' : 'text-red-400'}>
                    {t.is_active ? 'Active' : 'Inactive'}
                  </span>
                  <span>Completions: {t.completion_count ?? 0}</span>
                  <span>Order: {t.sort_order}</span>
                  {t.verification_type && (
                    <span>
                      Verify:{' '}
                      {t.verification_type === 'referral_count'
                        ? `${t.verification_requirement ?? 1} Standard Referrals (No Deposit)`
                        : t.verification_type === 'referral_deposit_count'
                        ? `${t.verification_requirement ?? 1} Referral Deposits`
                        : t.verification_type === 'swap_count'
                        ? `${t.verification_requirement ?? 1} Swaps`
                        : t.verification_type === 'first_deposit'
                        ? 'First Deposit'
                        : t.verification_type === 'first_withdrawal'
                        ? 'First Withdrawal'
                        : t.verification_type === 'channel_join'
                        ? 'Channel Join'
                        : t.verification_type === 'channel_join_request'
                        ? 'Channel Join Request'
                        : t.verification_type}
                    </span>
                  )}
                  {t.action_url && (
                    <a href={t.action_url} target="_blank" rel="noopener noreferrer" className="text-xvn-volt flex items-center gap-1">
                      Link <ExternalLink size={10} />
                    </a>
                  )}
                </div>
                <div className="flex items-center gap-2 mt-3">
                  <button
                    type="button"
                    onClick={() => void handleToggleTask(t)}
                    className={`px-3 py-1 rounded-lg text-xs border transition-colors ${t.is_active ? 'border-red-500/20 bg-red-500/10 text-red-400' : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'}`}
                  >
                    {t.is_active ? 'Turn off' : 'Turn on'}
                  </button>
                  <button
                    type="button"
                    onClick={() => openTaskEditor(t)}
                    className="px-3 py-1 rounded-lg text-xs border border-xvn-teal/30 bg-xvn-teal/15 text-xvn-volt"
                  >
                    Edit
                  </button>
                  {t.verification_type === 'channel_join_request' && !t.action_url && (
                    <button
                      type="button"
                      onClick={() => void handleCreateInviteLink(t)}
                      className="px-3 py-1 rounded-lg text-xs border border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
                    >
                      Create invite link
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
        {creatingTask && (
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setCreatingTask(false)}>
            <div className="bg-[var(--xvn-surface)] border xvn-hairline-border shadow-xvn rounded-xl p-5 w-full max-w-md max-h-[90vh] overflow-y-auto" onClick={(event) => event.stopPropagation()}>
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-base font-bold text-white">Create task</h3>
                <button onClick={() => setCreatingTask(false)} className="text-gray-400 hover:text-white"><X size={20} /></button>
              </div>
              <label className="text-xs text-gray-400 mb-1 block">Title</label>
              <input
                value={newTitle}
                onChange={(event) => { setNewTitle(event.target.value); setCreateError(null); }}
                maxLength={120}
                placeholder="Join XEVION Official Channel"
                className="w-full bg-[var(--xvn-surface-input)] border xvn-hairline-border rounded-xl px-3 py-2.5 text-sm text-white mb-3 focus:border-xvn-teal/60 focus:outline-none"
              />
              <label className="text-xs text-gray-400 mb-1 block">Description</label>
              <input
                value={newDescription}
                onChange={(event) => setNewDescription(event.target.value)}
                maxLength={300}
                placeholder="Join our official channel to earn AVX"
                className="w-full bg-[var(--xvn-surface-input)] border xvn-hairline-border rounded-xl px-3 py-2.5 text-sm text-white mb-3 focus:border-xvn-teal/60 focus:outline-none"
              />
              <div className="grid grid-cols-2 gap-3 mb-3">
                <div>
                  <label className="text-xs text-gray-400 mb-1 block">Reward Amount</label>
                  <input
                    value={newReward}
                    onChange={(event) => { setNewReward(event.target.value); setCreateError(null); }}
                    inputMode="decimal"
                    placeholder="0.5"
                    className="w-full bg-[var(--xvn-surface-input)] border xvn-hairline-border rounded-xl px-3 py-2.5 text-sm text-white focus:border-xvn-teal/60 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs text-gray-400 mb-1 block">Reward Currency</label>
                  <select
                    value={newRewardCurrency}
                    onChange={(event) => { setNewRewardCurrency(getTaskRewardCurrency(event.target.value)); setCreateError(null); }}
                    className="w-full bg-[var(--xvn-surface-input)] border xvn-hairline-border rounded-xl px-3 py-2.5 text-sm text-white focus:border-xvn-teal/60 focus:outline-none"
                  >
                    <option value="AVX">AVX</option>
                    <option value="TON">TON</option>
                  </select>
                </div>
              </div>
              <label className="text-xs text-gray-400 mb-1 block">Sort Order</label>
              <input
                value={newSortOrder}
                onChange={(event) => setNewSortOrder(event.target.value)}
                inputMode="numeric"
                placeholder="100"
                className="w-full bg-[var(--xvn-surface-input)] border xvn-hairline-border rounded-xl px-3 py-2.5 text-sm text-white mb-3 focus:border-xvn-teal/60 focus:outline-none"
              />
              <div className="grid grid-cols-2 gap-3 mb-3">
                <div>
                  <label className="text-xs text-gray-400 mb-1 block">Icon</label>
                  <select
                    value={newIcon}
                    onChange={(event) => setNewIcon(event.target.value)}
                    className="w-full bg-[var(--xvn-surface-input)] border xvn-hairline-border rounded-xl px-3 py-2.5 text-sm text-white focus:border-xvn-teal/60 focus:outline-none"
                  >
                    <option value="check-square">Check Square</option>
                    <option value="send">Telegram</option>
                    <option value="twitter">X / Twitter</option>
                    <option value="youtube">YouTube</option>
                    <option value="users">Referrals / Users</option>
                    <option value="wallet">Wallet / Deposit</option>
                    <option value="repeat-2">Swap</option>
                    <option value="trophy">Trophy</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs text-gray-400 mb-1 block">Verification</label>
                  <select
                    value={newVerificationType}
                    onChange={(event) => { setNewVerificationType(event.target.value); setCreateError(null); }}
                    className="w-full bg-[var(--xvn-surface-input)] border xvn-hairline-border rounded-xl px-3 py-2.5 text-sm text-white focus:border-xvn-teal/60 focus:outline-none"
                  >
                    <option value="">Link / Standard Claim</option>
                    <option value="channel_join">Channel Join</option>
                    <option value="channel_join_request">Channel Join Request</option>
                    <option value="first_deposit">First Deposit</option>
                    <option value="first_withdrawal">First Withdrawal</option>
                    <option value="swap_count">Swap Count</option>
                    <option value="referral_count">Standard Referral (No Deposit)</option>
                    <option value="referral_deposit_count">Referral Deposits</option>
                  </select>
                </div>
              </div>
              {(newVerificationType === 'referral_count' || newVerificationType === 'referral_deposit_count' || newVerificationType === 'swap_count') && (
                <>
                  <label className="text-xs text-gray-400 mb-1 block">
                    {newVerificationType === 'swap_count'
                      ? 'Required Swaps'
                      : newVerificationType === 'referral_count'
                      ? 'Required Referrals (No Deposit Needed)'
                      : 'Required Qualified Referrals (With Deposit)'}
                  </label>
                  <input
                    value={newRequirement}
                    onChange={(event) => { setNewRequirement(event.target.value); setCreateError(null); }}
                    inputMode="numeric"
                    placeholder={newVerificationType === 'swap_count' ? '5' : '3'}
                    className="w-full bg-[var(--xvn-surface-input)] border xvn-hairline-border rounded-xl px-3 py-2.5 text-sm text-white mb-1 focus:border-xvn-teal/60 focus:outline-none"
                  />
                  <p className="text-[10px] text-gray-500 mb-3">
                    {newVerificationType === 'referral_count'
                      ? 'Referrers can claim the exact reward once they invite this many friends — no deposit required.'
                      : newVerificationType === 'referral_deposit_count'
                      ? 'Only counts referrals who complete a confirmed deposit.'
                      : 'Users must complete this many swaps before claiming.'}
                  </p>
                </>
              )}
              {(newVerificationType === 'channel_join' || newVerificationType === 'channel_join_request') && (
                <>
                  <label className="text-xs text-gray-400 mb-1 block">Channel ID</label>
                  <input
                    value={newChannelId}
                    onChange={(event) => { setNewChannelId(event.target.value); setCreateError(null); }}
                    placeholder="-1001234567890"
                    className="w-full bg-[var(--xvn-surface-input)] border xvn-hairline-border rounded-xl px-3 py-2.5 text-sm text-white mb-3 focus:border-xvn-teal/60 focus:outline-none"
                  />
                  {newVerificationType === 'channel_join' && (
                    <>
                      <label className="text-xs text-gray-400 mb-1 block">Channel Username</label>
                      <input
                        value={newChannelUsername}
                        onChange={(event) => setNewChannelUsername(event.target.value)}
                        placeholder="XevionNetwork"
                        className="w-full bg-[var(--xvn-surface-input)] border xvn-hairline-border rounded-xl px-3 py-2.5 text-sm text-white mb-3 focus:border-xvn-teal/60 focus:outline-none"
                      />
                    </>
                  )}
                </>
              )}
              <label className="text-xs text-gray-400 mb-1 block">Action URL (optional)</label>
              <input
                value={newActionUrl}
                onChange={(event) => setNewActionUrl(event.target.value)}
                placeholder={newVerificationType === 'channel_join_request' ? 'Leave empty to auto-create invite link' : 'https://...'}
                className="w-full bg-[var(--xvn-surface-input)] border xvn-hairline-border rounded-xl px-3 py-2.5 text-sm text-white mb-3 focus:border-xvn-teal/60 focus:outline-none"
              />
              <label className="flex items-center gap-2 text-xs text-gray-300 mb-4 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={newIsActive}
                  onChange={(event) => setNewIsActive(event.target.checked)}
                  className="rounded border-white/20 bg-[var(--xvn-surface-input)]"
                />
                Active immediately
              </label>
              {createError && <p className="text-xs text-red-300 mb-3">{createError}</p>}
              <div className="flex gap-2">
                <button onClick={() => setCreatingTask(false)} className="flex-1 py-2.5 rounded-xl bg-gray-500/10 border border-gray-500/20 text-gray-400 font-medium text-sm">Cancel</button>
                <button onClick={() => void handleCreateTask()} disabled={taskCreating || !newTitle.trim()} className="flex-1 py-2.5 rounded-xl bg-xvn-teal/15 border border-xvn-teal/40 text-xvn-volt font-semibold text-sm disabled:opacity-50">{taskCreating ? 'Creating...' : 'Create task'}</button>
              </div>
            </div>
          </div>
        )}
        {editingTask && (
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setEditingTask(null)}>
            <div className="bg-[var(--xvn-surface)] border xvn-hairline-border shadow-xvn rounded-xl p-5 w-full max-w-md max-h-[90vh] overflow-y-auto" onClick={(event) => event.stopPropagation()}>
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-base font-bold text-white">Edit task</h3>
                <button onClick={() => setEditingTask(null)} className="text-gray-400 hover:text-white"><X size={20} /></button>
              </div>
              <label className="text-xs text-gray-400 mb-1 block">Title</label>
              <input
                value={editTitle}
                onChange={(event) => setEditTitle(event.target.value)}
                maxLength={120}
                className="w-full bg-[var(--xvn-surface-input)] border xvn-hairline-border rounded-xl px-3 py-2.5 text-sm text-white mb-3 focus:border-xvn-teal/60 focus:outline-none"
              />
              <label className="text-xs text-gray-400 mb-1 block">Description</label>
              <input
                value={editDescription}
                onChange={(event) => setEditDescription(event.target.value)}
                maxLength={300}
                className="w-full bg-[var(--xvn-surface-input)] border xvn-hairline-border rounded-xl px-3 py-2.5 text-sm text-white mb-3 focus:border-xvn-teal/60 focus:outline-none"
              />
              <div className="grid grid-cols-2 gap-3 mb-3">
                <div>
                  <label className="text-xs text-gray-400 mb-1 block">Reward Amount</label>
                  <input
                    value={editReward}
                    onChange={(event) => { setEditReward(event.target.value); setEditError(null); }}
                    inputMode="decimal"
                    placeholder="0.5"
                    className="w-full bg-[var(--xvn-surface-input)] border xvn-hairline-border rounded-xl px-3 py-2.5 text-sm text-white focus:border-xvn-teal/60 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs text-gray-400 mb-1 block">Reward Currency</label>
                  <select
                    value={editRewardCurrency}
                    onChange={(event) => { setEditRewardCurrency(getTaskRewardCurrency(event.target.value)); setEditError(null); }}
                    className="w-full bg-[var(--xvn-surface-input)] border xvn-hairline-border rounded-xl px-3 py-2.5 text-sm text-white focus:border-xvn-teal/60 focus:outline-none"
                  >
                    <option value="AVX">AVX</option>
                    <option value="TON">TON</option>
                  </select>
                </div>
              </div>
              <label className="text-xs text-gray-400 mb-1 block">Sort Order</label>
              <input
                value={editSortOrder}
                onChange={(event) => { setEditSortOrder(event.target.value); setEditError(null); }}
                inputMode="numeric"
                placeholder="100"
                className="w-full bg-[var(--xvn-surface-input)] border xvn-hairline-border rounded-xl px-3 py-2.5 text-sm text-white mb-1 focus:border-xvn-teal/60 focus:outline-none"
              />
              <p className="text-[10px] text-gray-500 mb-3">Applies to future completions only. Past rewards are not changed.</p>
              <div className="grid grid-cols-2 gap-3 mb-3">
                <div>
                  <label className="text-xs text-gray-400 mb-1 block">Icon</label>
                  <select
                    value={editIcon}
                    onChange={(event) => setEditIcon(event.target.value)}
                    className="w-full bg-[var(--xvn-surface-input)] border xvn-hairline-border rounded-xl px-3 py-2.5 text-sm text-white focus:border-xvn-teal/60 focus:outline-none"
                  >
                    <option value="check-square">Check Square</option>
                    <option value="send">Telegram</option>
                    <option value="twitter">X / Twitter</option>
                    <option value="youtube">YouTube</option>
                    <option value="users">Referrals / Users</option>
                    <option value="wallet">Wallet / Deposit</option>
                    <option value="repeat-2">Swap</option>
                    <option value="trophy">Trophy</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs text-gray-400 mb-1 block">Verification</label>
                  <select
                    value={editVerificationType}
                    onChange={(event) => {
                      const next = event.target.value;
                      setEditVerificationType(next);
                      setEditError(null);
                      if (
                        (next === 'referral_count' || next === 'referral_deposit_count' || next === 'swap_count')
                        && (!Number.isInteger(Number(editRequirement)) || Number(editRequirement) < 1)
                      ) {
                        setEditRequirement('1');
                      }
                    }}
                    className="w-full bg-[var(--xvn-surface-input)] border xvn-hairline-border rounded-xl px-3 py-2.5 text-sm text-white focus:border-xvn-teal/60 focus:outline-none"
                  >
                    <option value="">Link / Standard Claim</option>
                    <option value="channel_join">Channel Join</option>
                    <option value="channel_join_request">Channel Join Request</option>
                    <option value="first_deposit">First Deposit</option>
                    <option value="first_withdrawal">First Withdrawal</option>
                    <option value="swap_count">Swap Count</option>
                    <option value="referral_count">Standard Referral (No Deposit)</option>
                    <option value="referral_deposit_count">Referral Deposits</option>
                  </select>
                </div>
              </div>
              {(editVerificationType === 'referral_count'
                || editVerificationType === 'referral_deposit_count'
                || editVerificationType === 'swap_count') && (
                <>
                  <label className="text-xs text-gray-400 mb-1 block">
                    {editVerificationType === 'swap_count'
                      ? 'Required Swaps'
                      : editVerificationType === 'referral_count'
                      ? 'Required Referrals (No Deposit Needed)'
                      : 'Required Qualified Referrals (With Deposit)'}
                  </label>
                  <input
                    value={editRequirement}
                    onChange={(event) => { setEditRequirement(event.target.value); setEditError(null); }}
                    inputMode="numeric"
                    placeholder="3"
                    className="w-full bg-[var(--xvn-surface-input)] border xvn-hairline-border rounded-xl px-3 py-2.5 text-sm text-white mb-1 focus:border-xvn-teal/60 focus:outline-none"
                  />
                  <p className="text-[10px] text-gray-500 mb-3">
                    {editVerificationType === 'referral_count'
                      ? 'Referrers can claim the exact reward once they invite this many friends — no deposit required.'
                      : editVerificationType === 'referral_deposit_count'
                      ? 'Only counts referrals who complete a confirmed deposit.'
                      : 'Users must complete this many swaps before claiming.'}
                  </p>
                </>
              )}
              {(editVerificationType === 'channel_join' || editVerificationType === 'channel_join_request') && (
                <>
                  <label className="text-xs text-gray-400 mb-1 block">Channel ID</label>
                  <input
                    value={editChannelId}
                    onChange={(event) => { setEditChannelId(event.target.value); setEditError(null); }}
                    placeholder="-1001234567890"
                    className="w-full bg-[var(--xvn-surface-input)] border xvn-hairline-border rounded-xl px-3 py-2.5 text-sm text-white mb-3 focus:border-xvn-teal/60 focus:outline-none"
                  />
                  {editVerificationType === 'channel_join' && (
                    <>
                      <label className="text-xs text-gray-400 mb-1 block">Channel Username</label>
                      <input
                        value={editChannelUsername}
                        onChange={(event) => setEditChannelUsername(event.target.value)}
                        placeholder="XevionNetwork"
                        className="w-full bg-[var(--xvn-surface-input)] border xvn-hairline-border rounded-xl px-3 py-2.5 text-sm text-white mb-2 focus:border-xvn-teal/60 focus:outline-none"
                      />
                    </>
                  )}
                  {editVerificationType === 'channel_join_request' && (
                    <p className="text-[10px] text-gray-500 mb-3">Changing the channel ID re-opens join-request tasks for everyone and creates a new join-request invite link.</p>
                  )}
                </>
              )}
              <label className="text-xs text-gray-400 mb-1 block">Action URL</label>
              <input
                value={editActionUrl}
                onChange={(event) => { setEditActionUrl(event.target.value); setEditError(null); }}
                placeholder={editVerificationType === 'channel_join_request' ? 'Leave empty to auto-create invite link' : 'https://...'}
                className="w-full bg-[var(--xvn-surface-input)] border xvn-hairline-border rounded-xl px-3 py-2.5 text-sm text-white mb-3 focus:border-xvn-teal/60 focus:outline-none"
              />
              {editError && <p className="text-xs text-red-300 mb-3">{editError}</p>}
              <div className="flex gap-2">
                <button onClick={() => setEditingTask(null)} className="flex-1 py-2.5 rounded-xl bg-gray-500/10 border border-gray-500/20 text-gray-400 font-medium text-sm">Cancel</button>
                <button onClick={() => void handleSaveTask()} disabled={taskSaving || !editTitle.trim()} className="flex-1 py-2.5 rounded-xl bg-xvn-teal/15 border border-xvn-teal/40 text-xvn-volt font-semibold text-sm disabled:opacity-50">{taskSaving ? 'Saving...' : 'Save changes'}</button>
              </div>
            </div>
          </div>
        )}
        {pendingTaskUpdates && (
          <AdminConfirmModal
            title="Re-open Task For All Users?"
            message="Changing the channel ID re-opens this task for every user, including those who already completed it. Continue?"
            confirmLabel="Save & Re-open"
            danger
            loading={taskSaving}
            onCancel={() => setPendingTaskUpdates(null)}
            onConfirm={() => void executeSaveTask(pendingTaskUpdates.taskId, pendingTaskUpdates.updates)}
          />
        )}
    </div>
  );
}

function ReferralsTab({ onUserOpen }: { onUserOpen: (profileId: string) => void }) {
  const [referrals, setReferrals] = useState<(Referral & {
    referrer?: { id: string; username: string | null; first_name: string | null; tg_id: number } | null;
    referred?: { id: string; username: string | null; first_name: string | null; tg_id: number } | null;
  })[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchAdminReferrals().then(data => {
      setReferrals(data);
      setLoading(false);
    });
  }, []);

  const name = (p?: { username: string | null; first_name: string | null } | null) =>
    p?.username ? `@${p.username}` : p?.first_name ?? 'Unknown';

  return (
    <div>
      <SectionHeader title="Referrals" count={referrals.length} />
      {loading ? (
        <div className="text-center text-gray-500 py-8">Loading...</div>
      ) : referrals.length === 0 ? (
        <EmptyState message="No referrals found" />
      ) : (
        <div className="space-y-1">
          {referrals.map(r => (
            <div key={r.id} className="xvn-surface-panel rounded-lg p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm min-w-0">
                <button type="button" onClick={() => r.referrer?.id && onUserOpen(r.referrer.id)} className="text-white font-medium hover:text-xvn-volt transition-colors truncate">{name(r.referrer)}</button>
                <ChevronRight size={14} className="text-gray-600 shrink-0" />
                <button type="button" onClick={() => r.referred?.id && onUserOpen(r.referred.id)} className="text-gray-300 hover:text-xvn-volt transition-colors truncate">{name(r.referred)}</button>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {r.bonus_paid ? (
                  <span className="text-[10px] text-emerald-400 flex items-center gap-1">
                    <CheckCircle2 size={12} /> Paid
                  </span>
                ) : (
                  <span className="text-[10px] text-gray-600 flex items-center gap-1">
                    <XCircle size={12} /> Unpaid
                  </span>
                )}
                <span className="text-[10px] text-gray-500">{formatDateTime(r.created_at)}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function PlansTab({ onUserOpen }: { onUserOpen: (profileId: string) => void }) {
  const [plans, setPlans] = useState<InvestmentPlan[]>([]);
  const [userPlans, setUserPlans] = useState<(UserPlan & {
    profile?: { id: string; username: string | null; first_name: string | null; plan_id?: string | null } | null;
    plan?: { name: string } | null;
  })[]>([]);
  const [loading, setLoading] = useState(true);
  const [subTab, setSubTab] = useState<'plans' | 'userPlans'>('plans');
  const [planNotice, setPlanNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [togglingPlanId, setTogglingPlanId] = useState<string | null>(null);
  const [editingPlan, setEditingPlan] = useState<InvestmentPlan | null>(null);
  const [editPlanName, setEditPlanName] = useState('');
  const [editPlanIcon, setEditPlanIcon] = useState<PlanIconId>('pickaxe');
  const [editPlanInitialIcon, setEditPlanInitialIcon] = useState<PlanIconId>('pickaxe');
  const [editPlanPrice, setEditPlanPrice] = useState('');
  const [editPlanDailyRate, setEditPlanDailyRate] = useState('');
  const [editPlanDailyRoi, setEditPlanDailyRoi] = useState('');
  const [editPlanActive, setEditPlanActive] = useState(true);
  const [editPlanError, setEditPlanError] = useState<string | null>(null);
  const [planSaving, setPlanSaving] = useState(false);

  const loadPlansData = useCallback(async () => {
    setLoading(true);
    const [p, up] = await Promise.all([fetchAdminPlans(), fetchAdminUserPlans()]);
    setPlans(p);
    setUserPlans(up);
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadPlansData();
  }, [loadPlansData]);

  const openPlanEditor = (plan: InvestmentPlan) => {
    const resolvedIcon = resolvePlanIconId(plan.icon, plan.name, plan.sort_order);
    setEditingPlan(plan);
    setEditPlanName(plan.name);
    setEditPlanIcon(resolvedIcon);
    setEditPlanInitialIcon(resolvedIcon);
    setEditPlanPrice(String(plan.price));
    setEditPlanDailyRate(String(hourlyRateToDaily(plan.mining_rate)));
    setEditPlanDailyRoi(String(plan.daily_roi));
    setEditPlanActive(plan.is_active !== false);
    setEditPlanError(null);
  };

  const handleTogglePlan = async (plan: InvestmentPlan) => {
    if (togglingPlanId) return;
    const nextActive = !(plan.is_active !== false);
    setTogglingPlanId(plan.id);
    setPlanNotice(null);
    const { error, plan: updatedPlan } = await updateAdminPlan(plan.id, { isActive: nextActive });
    setTogglingPlanId(null);
    if (error) {
      setPlanNotice({ type: 'error', message: error });
      return;
    }
    invalidateInvestmentPlansCache();
    dispatchPlansChangedEvent();
    setPlans((prev) => prev.map((item) => (
      item.id === plan.id ? (updatedPlan ?? { ...item, is_active: nextActive }) : item
    )));
    setPlanNotice({
      type: 'success',
      message: `${updatedPlan?.name ?? plan.name} turned ${nextActive ? 'ON' : 'OFF'}.`,
    });
  };

  const handleSavePlan = async () => {
    if (!editingPlan || planSaving) return;
    const trimmedName = editPlanName.trim();
    if (!trimmedName || trimmedName.length > 60) {
      setEditPlanError('Plan name must be between 1 and 60 characters.');
      return;
    }
    const parsedPrice = Number(editPlanPrice.trim());
    if (editPlanPrice.trim() === '' || !Number.isFinite(parsedPrice) || parsedPrice < 0 || parsedPrice > 1_000_000) {
      setEditPlanError('TON price must be between 0 and 1,000,000.');
      return;
    }
    const parsedDailyRate = Number(editPlanDailyRate.trim());
    if (editPlanDailyRate.trim() === '' || !Number.isFinite(parsedDailyRate) || parsedDailyRate < 0 || parsedDailyRate > 10_000_000) {
      setEditPlanError('Daily mining rate (AVX/day) must be between 0 and 10,000,000.');
      return;
    }
    const parsedDailyRoi = Number(editPlanDailyRoi.trim());
    if (editPlanDailyRoi.trim() === '' || !Number.isFinite(parsedDailyRoi) || parsedDailyRoi < 0 || parsedDailyRoi > 1_000) {
      setEditPlanError('Daily ROI (%) must be between 0 and 1,000.');
      return;
    }

    setPlanSaving(true);
    setEditPlanError(null);
    const { error, plan: updatedPlan } = await updateAdminPlan(editingPlan.id, {
      isActive: editPlanActive,
      name: trimmedName,
      ...(editPlanIcon !== editPlanInitialIcon ? { icon: editPlanIcon } : {}),
      price: parsedPrice,
      dailyMiningRate: parsedDailyRate,
      dailyRoi: parsedDailyRoi,
    });
    setPlanSaving(false);

    if (error || !updatedPlan) {
      setEditPlanError(error ?? 'Could not save mining plan changes.');
      return;
    }

    invalidateInvestmentPlansCache();
    dispatchPlansChangedEvent();
    setPlans((prev) => prev.map((item) => (item.id === editingPlan.id ? updatedPlan : item)));
    setEditingPlan(null);
    setPlanNotice({ type: 'success', message: `${updatedPlan.name} mining plan updated.` });
    void fetchAdminUserPlans().then((up) => setUserPlans(up));
  };

  if (loading) return <div className="text-center text-gray-500 py-8">Loading...</div>;

  return (
    <div>
      <SectionHeader title="Mining Plans" />
      <div className="flex gap-2 mb-4">
        <button
          onClick={() => setSubTab('plans')}
          className={`px-3 py-1 rounded-lg text-xs ${subTab === 'plans' ? 'bg-xvn-teal/15 border border-xvn-teal/40 text-xvn-volt font-medium' : 'text-gray-500 border border-transparent'}`}
        >
          Plans ({plans.length})
        </button>
        <button
          onClick={() => setSubTab('userPlans')}
          className={`px-3 py-1 rounded-lg text-xs ${subTab === 'userPlans' ? 'bg-xvn-teal/15 border border-xvn-teal/40 text-xvn-volt font-medium' : 'text-gray-500 border border-transparent'}`}
        >
          User Plans ({userPlans.length})
        </button>
      </div>

      {planNotice && (
        <div className={`mb-4 rounded-xl border px-3 py-2 text-xs ${planNotice.type === 'error' ? 'border-red-500/20 bg-red-500/10 text-red-300' : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-400'}`}>
          {planNotice.message}
        </div>
      )}

      {subTab === 'plans' ? (
        <div className="space-y-2">
          {plans.map((p) => {
            const PlanIcon = resolvePlanIcon(p.icon, p.name, p.sort_order);
            const dailyRate = hourlyRateToDaily(p.mining_rate);
            const isToggling = togglingPlanId === p.id;
            const pActive = p.is_active !== false;
            return (
              <div key={p.id} className="xvn-surface-panel rounded-xl p-4">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-8 h-8 rounded-lg bg-[var(--xvn-surface-inset)] border xvn-hairline-border flex-shrink-0 flex items-center justify-center">
                      <PlanIcon size={16} className="text-xvn-volt" />
                    </span>
                    <span className="text-sm font-bold text-white truncate">{p.name}</span>
                  </div>
                  <span className={`text-[10px] font-semibold px-2 py-0.5 rounded shrink-0 ${pActive ? 'bg-emerald-500/10 text-emerald-400' : 'bg-red-500/10 text-red-400'}`}>
                    {pActive ? 'Active' : 'Inactive'}
                  </span>
                </div>
                <p className="text-xs text-gray-500 mb-2">{p.description}</p>
                <div className="grid grid-cols-3 gap-2 text-[10px] text-gray-500">
                  <div>
                    <span className="text-gray-600">TON Price</span>
                    <br />
                    <span className="text-white font-mono">{formatBalance(p.price)} TON</span>
                  </div>
                  <div>
                    <span className="text-gray-600">Daily Rate</span>
                    <br />
                    <span className="text-white font-mono">{formatMiningRate(dailyRate)} AVX/day</span>
                  </div>
                  <div>
                    <span className="text-gray-600">Daily ROI</span>
                    <br />
                    <span className="text-emerald-400 font-mono">{formatBalance(p.daily_roi)}%</span>
                  </div>
                </div>
                <div className="flex items-center gap-2 mt-3">
                  <button
                    type="button"
                    disabled={Boolean(togglingPlanId)}
                    onClick={() => void handleTogglePlan(p)}
                    className={`px-3 py-1 rounded-lg text-xs border transition-colors disabled:opacity-50 ${pActive ? 'border-red-500/20 bg-red-500/10 text-red-400' : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'}`}
                  >
                    {isToggling ? 'Updating...' : pActive ? 'Turn off' : 'Turn on'}
                  </button>
                  <button
                    type="button"
                    onClick={() => openPlanEditor(p)}
                    className="px-3 py-1 rounded-lg text-xs border border-xvn-teal/30 bg-xvn-teal/15 text-xvn-volt inline-flex items-center gap-1"
                  >
                    <Edit3 size={12} /> Edit
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="space-y-1">
          {userPlans.length === 0 ? (
            <EmptyState message="No active user plans" />
          ) : userPlans.map(up => {
            const planStatus = resolveUserPlanStatus({
              isActive: up.is_active,
              planId: up.plan_id,
              currentProfilePlanId: up.profile?.plan_id,
            });
            return (
              <div key={up.id} className="xvn-surface-panel rounded-lg p-3 flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <button type="button" onClick={() => up.profile?.id && onUserOpen(up.profile.id)} className="text-sm font-medium text-white hover:text-xvn-volt transition-colors truncate block max-w-full">
                    {up.profile?.username ? `@${up.profile.username}` : up.profile?.first_name ?? 'Unknown'}
                  </button>
                  <p className="text-[10px] text-gray-500 truncate">
                    {up.plan?.name ?? 'Unknown plan'} · {formatDateTime(up.created_at)}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className={`text-xs font-mono ${planStatus.isCurrentActive ? 'text-emerald-400' : 'text-gray-400'}`}>
                    {formatBalance(up.mining_rate)}/hr
                  </p>
                  <p className={`text-[10px] font-medium ${planStatus.isCurrentActive ? 'text-emerald-400' : 'text-gray-500'}`}>
                    {planStatus.label}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {editingPlan && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => !planSaving && setEditingPlan(null)}>
          <div className="bg-[var(--xvn-surface)] border xvn-hairline-border shadow-xvn rounded-xl p-5 w-full max-w-md max-h-[90vh] overflow-y-auto" onClick={(event) => event.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-white">Edit Mining Plan</h3>
              <button type="button" onClick={() => !planSaving && setEditingPlan(null)} className="text-gray-400 hover:text-white">
                <X size={20} />
              </button>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-xl bg-[var(--xvn-surface-inset)] border xvn-hairline-border px-3 py-2.5 mb-3">
              <div>
                <p className="text-xs font-medium text-white">Plan Status</p>
                <p className="text-[10px] text-gray-500">
                  {editPlanActive
                    ? 'Available on Mine & Deposit screens.'
                    : 'Hidden from new purchases and upgrades. Existing holders keep their plan.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditPlanActive((prev) => !prev)}
                className={`px-3 py-1 rounded-lg text-xs font-semibold border shrink-0 transition-colors ${editPlanActive ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-400' : 'border-red-500/25 bg-red-500/10 text-red-400'}`}
              >
                {editPlanActive ? 'ON' : 'OFF'}
              </button>
            </div>

            <label className="text-xs text-gray-400 mb-1 block">Plan Name</label>
            <input
              value={editPlanName}
              onChange={(event) => { setEditPlanName(event.target.value); setEditPlanError(null); }}
              maxLength={60}
              placeholder="Starter"
              className="w-full bg-[var(--xvn-surface-input)] border xvn-hairline-border rounded-xl px-3 py-2.5 text-sm text-white mb-3 focus:border-xvn-teal/60 focus:outline-none"
            />

            <label className="text-xs text-gray-400 mb-1.5 block">Plan Icon</label>
            <div className="grid grid-cols-4 gap-2 mb-3">
              {PLAN_ICON_OPTIONS.map((option) => {
                const IconComp = option.Icon;
                const selected = editPlanIcon === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => setEditPlanIcon(option.id)}
                    className={`flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl border text-[10px] transition-colors ${selected ? 'border-xvn-teal/60 bg-xvn-teal/15 text-xvn-volt font-semibold' : 'xvn-hairline-border bg-[var(--xvn-surface-inset)] text-gray-400 hover:text-white'}`}
                  >
                    <IconComp size={16} />
                    <span className="truncate max-w-full">{option.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-3 mb-3">
              <div>
                <label className="text-xs text-gray-400 mb-1 block">TON Price</label>
                <input
                  value={editPlanPrice}
                  onChange={(event) => { setEditPlanPrice(event.target.value); setEditPlanError(null); }}
                  inputMode="decimal"
                  placeholder="5"
                  className="w-full bg-[var(--xvn-surface-input)] border xvn-hairline-border rounded-xl px-3 py-2.5 text-sm text-white focus:border-xvn-teal/60 focus:outline-none"
                />
              </div>
              <div>
                <label className="text-xs text-gray-400 mb-1 block">Daily ROI (%)</label>
                <input
                  value={editPlanDailyRoi}
                  onChange={(event) => { setEditPlanDailyRoi(event.target.value); setEditPlanError(null); }}
                  inputMode="decimal"
                  placeholder="6"
                  className="w-full bg-[var(--xvn-surface-input)] border xvn-hairline-border rounded-xl px-3 py-2.5 text-sm text-white focus:border-xvn-teal/60 focus:outline-none"
                />
              </div>
            </div>

            <label className="text-xs text-gray-400 mb-1 block">Daily Mining Rate (AVX/day)</label>
            <input
              value={editPlanDailyRate}
              onChange={(event) => { setEditPlanDailyRate(event.target.value); setEditPlanError(null); }}
              inputMode="decimal"
              placeholder="0.3"
              className="w-full bg-[var(--xvn-surface-input)] border xvn-hairline-border rounded-xl px-3 py-2.5 text-sm text-white mb-1 focus:border-xvn-teal/60 focus:outline-none"
            />
            {editPlanDailyRate.trim() !== '' && Number.isFinite(Number(editPlanDailyRate)) && Number(editPlanDailyRate) >= 0 && (
              <p className="text-[10px] text-gray-500 mb-3">
                Equivalent hourly rate: {formatMiningRate(Number(editPlanDailyRate) / 24)} AVX/hr
              </p>
            )}

            {editPlanError && <p className="text-xs text-red-300 mb-3">{editPlanError}</p>}

            <div className="flex gap-2 mt-2">
              <button
                type="button"
                disabled={planSaving}
                onClick={() => setEditingPlan(null)}
                className="flex-1 py-2.5 rounded-xl bg-gray-500/10 border border-gray-500/20 text-gray-400 font-medium text-sm disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleSavePlan()}
                disabled={planSaving || !editPlanName.trim()}
                className="flex-1 py-2.5 rounded-xl bg-xvn-teal/15 border border-xvn-teal/40 text-xvn-volt font-semibold text-sm disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
              >
                <Save size={14} /> {planSaving ? 'Saving...' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function TaskCompletionsTab({ onUserOpen }: { onUserOpen: (profileId: string) => void }) {
  const [completions, setCompletions] = useState<AdminTaskCompletion[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');

  useEffect(() => {
    setLoading(true);
    setPage(1);
    fetchAdminTaskCompletions(1).then(({ completions: data, hasMore: more }) => {
      setCompletions(data);
      setHasMore(more);
      setLoading(false);
    });
  }, []);

  const handleLoadMore = async () => {
    const nextPage = page + 1;
    setLoadingMore(true);
    const { completions: more, hasMore: stillMore } = await fetchAdminTaskCompletions(nextPage);
    setCompletions(prev => [...prev, ...more]);
    setHasMore(stillMore);
    setPage(nextPage);
    setLoadingMore(false);
  };

  const filtered = search.trim()
    ? completions.filter(c => {
        const q = search.toLowerCase();
        const name = c.profile?.username?.toLowerCase() ?? c.profile?.first_name?.toLowerCase() ?? '';
        const task = c.task?.title?.toLowerCase() ?? '';
        const tg = String(c.profile?.tg_id ?? '');
        return name.includes(q) || task.includes(q) || tg.includes(q);
      })
    : completions;

  const getCompletionCurrency = (c: AdminTaskCompletion): TaskRewardCurrency =>
    getTaskRewardCurrency(c.reward_currency ?? c.task?.reward_currency);

  const totalAvxRewards = filtered
    .filter((c) => getCompletionCurrency(c) === 'AVX')
    .reduce((s, c) => s + Number(c.reward ?? c.task?.reward ?? 0), 0);
  const totalTonRewards = filtered
    .filter((c) => getCompletionCurrency(c) === 'TON')
    .reduce((s, c) => s + Number(c.reward ?? c.task?.reward ?? 0), 0);

  return (
    <div>
      <SectionHeader title="Task Completion History" count={filtered.length} />
      {completions.length > 0 && (
        <div className="xvn-surface-panel rounded-xl p-3 mb-4">
          <p className="text-xs text-gray-500">Total Rewards Awarded (shown)</p>
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <p className="text-lg font-bold text-emerald-400">{formatBalance(totalAvxRewards)} AVX</p>
            {totalTonRewards > 0 && (
              <p className="text-lg font-bold text-xvn-volt">{formatBalance(totalTonRewards)} TON</p>
            )}
          </div>
        </div>
      )}
      <div className="relative mb-4">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search loaded completions by user, task, or TG ID..."
          className="w-full bg-[var(--xvn-surface-input)] border xvn-hairline-border rounded-xl pl-10 pr-4 py-2.5 text-sm text-white placeholder-gray-600 focus:border-xvn-teal/60 focus:outline-none"
        />
      </div>
      {loading ? (
        <div className="text-center text-gray-500 py-8">Loading...</div>
      ) : filtered.length === 0 ? (
        <EmptyState message="No task completions found" />
      ) : (
        <>
          <div className="space-y-1">
            {filtered.map(c => {
              const Icon = adminTaskIconMap[c.task?.icon ?? 'check-square'] ?? CheckSquare;
              const completionCurrency = getCompletionCurrency(c);
              return (
                <div key={c.id} className="xvn-surface-panel rounded-lg p-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <div className="w-8 h-8 rounded-lg bg-xvn-teal/10 flex items-center justify-center flex-shrink-0">
                      <Icon size={14} className="text-xvn-volt" />
                    </div>
                    <div className="min-w-0">
                      <button type="button" onClick={() => c.profile?.id && onUserOpen(c.profile.id)} className="text-sm font-medium text-white hover:text-xvn-volt transition-colors truncate block">
                        {c.profile?.username ? `@${c.profile.username}` : c.profile?.first_name ?? 'Unknown'}
                      </button>
                      <p className="text-[10px] text-gray-500 truncate">{c.task?.title ?? 'Unknown task'}</p>
                      <p className="text-[10px] text-gray-600">{formatDateTime(c.completed_at)}{c.channel_id ? ` · ${c.channel_id}` : ''}</p>
                    </div>
                  </div>
                  <span className="text-sm font-bold text-emerald-400 flex-shrink-0 ml-2">+{formatBalance(c.reward ?? c.task?.reward ?? 0)} {completionCurrency}</span>
                </div>
              );
            })}
          </div>
          {hasMore && !search.trim() && (
            <button
              onClick={handleLoadMore}
              disabled={loadingMore}
              className="w-full mt-3 py-2.5 rounded-xl xvn-surface-panel text-sm text-gray-300 hover:text-xvn-volt hover:border-xvn-teal/40 transition-colors btn-press disabled:opacity-50"
            >
              {loadingMore ? 'Loading...' : 'Load More'}
            </button>
          )}
        </>
      )}
    </div>
  );
}

function SpinsManagementTab() {
  const [prizes, setPrizes] = useState<SpinPrize[]>([]);
  const [edits, setEdits] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    fetchAdminSpinPrizes().then(data => {
      setPrizes(data);
      setLoading(false);
    });
  }, []);

  const getProbability = (prize: SpinPrize): number => {
    const edited = edits[prize.id];
    return edited !== undefined ? edited : Number(prize.probability);
  };

  const { activePrizes, inactivePrizes } = partitionSpinPrizes(prizes);
  const { activeTotal: totalRounded, isValid } = computeActiveSpinProbabilitySummary(prizes, edits);
  const hasChanges = activePrizes.some((prize) => edits[prize.id] !== undefined);

  const handleChange = (prizeId: string, value: string) => {
    const num = parseFloat(value);
    if (!isNaN(num) && num >= 0 && num <= 100) {
      setEdits(prev => ({ ...prev, [prizeId]: num }));
    } else if (value === '') {
      setEdits(prev => ({ ...prev, [prizeId]: 0 }));
    }
  };

  const handleSave = async () => {
    if (!isValid || activePrizes.length === 0) return;
    setSaving(true);
    setNotice(null);
    const updates = activePrizes.map(p => ({
      id: p.id,
      probability: getProbability(p),
    }));
    const { error, prizes: refreshed } = await updateAdminSpinProbabilities(updates);
    setSaving(false);
    if (error) {
      setNotice({ type: 'error', message: error });
    } else {
      setEdits({});
      if (refreshed) setPrizes(refreshed);
      setNotice({ type: 'success', message: 'Active spin probabilities updated. New spins will use these odds immediately.' });
    }
  };

  if (loading) {
    return <div className="text-center text-gray-500 py-8">Loading...</div>;
  }

  return (
    <div>
      <SectionHeader title="Spin & Win Probabilities" count={activePrizes.length} />

      {notice && (
        <div className={`mb-4 rounded-xl border px-3 py-2 text-xs ${notice.type === 'error' ? 'border-red-500/20 bg-red-500/10 text-red-300' : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-400'}`}>
          {notice.message}
        </div>
      )}

      <div className="xvn-surface-panel rounded-xl p-3 mb-4">
        <div className="flex items-center justify-between">
          <div>
            <span className="text-xs text-gray-500">Active Slices Probability Total</span>
            {inactivePrizes.length > 0 && (
              <p className="text-[10px] text-gray-500 mt-0.5">
                {inactivePrizes.length} inactive slice{inactivePrizes.length === 1 ? '' : 's'} excluded from wheel &amp; 100% check
              </p>
            )}
          </div>
          <span className={`text-lg font-bold font-mono ${isValid ? 'text-emerald-400' : totalRounded > 100 ? 'text-red-400' : 'text-orange-400'}`}>
            {totalRounded.toFixed(2)}%
          </span>
        </div>
        {!isValid && (
          <div className="flex items-center gap-1.5 mt-2 text-[11px] text-orange-400">
            <AlertTriangle size={12} />
            Active slice probabilities must total exactly 100%. {totalRounded > 100 ? `Reduce by ${(totalRounded - 100).toFixed(2)}%` : `Add ${(100 - totalRounded).toFixed(2)}%`}
          </div>
        )}
      </div>

      <div className="space-y-2">
        {activePrizes.map(prize => {
          const prob = getProbability(prize);
          const edited = edits[prize.id] !== undefined;
          return (
            <div key={prize.id} className="xvn-surface-panel rounded-lg p-3 flex items-center gap-3">
              <div
                className="w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0 border border-white/20"
                style={{ background: `linear-gradient(145deg, ${prize.color} 0%, #101B30 130%)` }}
              >
                <Coins size={16} className="text-on-accent" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-medium text-white">{formatBalance(prize.prize_value)} AVX</p>
                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded border bg-emerald-500/10 text-emerald-400 border-emerald-500/25">Active</span>
                </div>
                <p className="text-[10px] text-gray-500 truncate">{prize.label}</p>
              </div>
              <div className="flex items-center gap-1.5 flex-shrink-0">
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  value={prob}
                  onChange={e => handleChange(prize.id, e.target.value)}
                  className={`w-20 bg-[var(--xvn-surface-input)] border rounded-lg px-2 py-1.5 text-sm text-white text-right font-mono focus:outline-none transition-colors ${
                    edited ? 'border-xvn-teal/60' : 'xvn-hairline-border focus:border-xvn-teal/60'
                  }`}
                />
                <span className="text-xs text-gray-500">%</span>
              </div>
            </div>
          );
        })}
      </div>

      {inactivePrizes.length > 0 && (
        <div className="mt-5">
          <p className="text-xs font-semibold text-gray-400 mb-2">
            Inactive Slices ({inactivePrizes.length}) — Excluded from Wheel &amp; 100% Total
          </p>
          <div className="space-y-2">
            {inactivePrizes.map(prize => (
              <div key={prize.id} className="xvn-surface-panel rounded-lg p-3 flex items-center gap-3 opacity-65">
                <div
                  className="w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0 border border-white/10 grayscale"
                  style={{ background: `linear-gradient(145deg, ${prize.color} 0%, #101B30 130%)` }}
                >
                  <Coins size={16} className="text-on-accent" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-medium text-gray-300">{formatBalance(prize.prize_value)} AVX</p>
                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded border bg-gray-500/10 text-gray-400 border-gray-500/20">Inactive</span>
                  </div>
                  <p className="text-[10px] text-gray-500 truncate">{prize.label}</p>
                </div>
                <div className="text-right flex-shrink-0">
                  <span className="text-xs font-mono text-gray-400 block">{Number(prize.probability).toFixed(2)}%</span>
                  <span className="text-[10px] text-gray-500">Excluded</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <button
        onClick={handleSave}
        disabled={!isValid || !hasChanges || saving}
        className="w-full mt-4 py-3 rounded-xl bg-xvn-teal/15 border border-xvn-teal/40 text-xvn-volt font-semibold text-sm btn-press disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2"
      >
        {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
        {saving ? 'Saving...' : 'Save Probabilities'}
      </button>

      <p className="text-[10px] text-gray-600 mt-3 text-center">
        Changes apply immediately to all active slices on future spins. Inactive slices are excluded and historical records are not affected.
      </p>
    </div>
  );
}

const SPINS_PAGE_SIZE = 50;

function SpinsTab({ onUserOpen }: { onUserOpen: (profileId: string) => void }) {
  const [spins, setSpins] = useState<AdminSpinHistoryRow[]>([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [totalAwarded, setTotalAwarded] = useState(0);
  const [totalSpinsAllTime, setTotalSpinsAllTime] = useState(0);
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [reloadTick, setReloadTick] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const requestIdRef = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      const nextSearch = search.trim();
      setDebouncedSearch((prev) => {
        if (prev !== nextSearch) setPage(0);
        return nextSearch;
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setError('');
    void fetchAdminSpinHistoryPage({
      search: debouncedSearch,
      offset: page * SPINS_PAGE_SIZE,
      limit: SPINS_PAGE_SIZE,
    }).then((result) => {
      if (requestId !== requestIdRef.current) return;
      setSpins(result.spins);
      setTotal(result.total);
      setHasMore(result.hasMore);
      setTotalAwarded(result.totalAwarded);
      setTotalSpinsAllTime(result.totalSpinsAllTime);
      setError(result.error ?? '');
      setLoading(false);
    });
  }, [debouncedSearch, page, reloadTick]);

  const totalPages = Math.max(1, Math.ceil(total / SPINS_PAGE_SIZE));
  const rangeStart = total === 0 ? 0 : page * SPINS_PAGE_SIZE + 1;
  const rangeEnd = page * SPINS_PAGE_SIZE + spins.length;

  return (
    <div>
      <SectionHeader title="Spin History" count={total} />
      {(!loading || totalSpinsAllTime > 0) && !error && (
        <div className="xvn-surface-panel rounded-xl p-3 mb-4">
          <p className="text-xs text-gray-500">Total Awarded (All-Time)</p>
          <p className="text-lg font-bold text-emerald-400">{formatBalance(totalAwarded)} AVX</p>
          <p className="text-[10px] text-gray-500 mt-0.5">Across all {totalSpinsAllTime} recorded spins</p>
        </div>
      )}
      <div className="relative mb-4">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by user, @username, TG ID, status, or prize label..."
          className="w-full bg-[var(--xvn-surface-input)] border xvn-hairline-border rounded-xl pl-10 pr-9 py-2.5 text-sm text-white placeholder-gray-600 focus:border-xvn-teal/60 focus:outline-none"
        />
        {search && (
          <button
            type="button"
            onClick={() => setSearch('')}
            aria-label="Clear spin history search"
            className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-white"
          >
            <X size={15} />
          </button>
        )}
      </div>
      {error && (
        <div className="mb-4 rounded-xl border border-red-500/20 bg-red-500/10 p-3 flex items-center justify-between gap-3">
          <p className="text-xs text-red-300">{error}</p>
          <button
            type="button"
            onClick={() => setReloadTick((tick) => tick + 1)}
            className="text-xs font-semibold text-white bg-red-500/20 hover:bg-red-500/30 border border-red-500/30 px-2.5 py-1 rounded-lg shrink-0"
          >
            Retry
          </button>
        </div>
      )}
      {loading ? (
        <div className="text-center text-gray-500 py-8">Loading...</div>
      ) : spins.length === 0 ? (
        error ? null : <EmptyState message={debouncedSearch ? 'No matching spins found' : 'No spins recorded'} />
      ) : (
        <>
          <div className="space-y-1">
            {spins.map(sp => {
              const displayName = sp.profile?.username
                ? `@${sp.profile.username}`
                : sp.profile?.first_name ?? (sp.profile_id ? `User ${sp.profile_id.slice(0, 8)}` : 'Unknown');
              const profileId = sp.profile?.id ?? sp.profile_id;
              return (
                <div key={sp.id} className="xvn-surface-panel rounded-lg p-3 flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <button type="button" onClick={() => profileId && onUserOpen(profileId)} className="text-sm font-medium text-white hover:text-xvn-volt transition-colors truncate block max-w-full">
                        {displayName}
                      </button>
                      {sp.is_bonus && (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded border bg-amber-500/10 text-amber-300 border-amber-500/25 shrink-0">
                          Bonus
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] text-gray-500">{formatDateTime(sp.spun_at || sp.spin_date)}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <StatusBadge status={sp.reward_status || 'credited'} />
                    <span className="text-sm font-bold text-emerald-400">+{formatBalance(Number(sp.prize_amount ?? 0))}</span>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="mt-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-gray-500">
            <span>
              Showing {rangeStart}–{rangeEnd} of {total} spins (Page {page + 1} of {totalPages})
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                disabled={page === 0 || loading}
                className="flex items-center gap-1 rounded-xl border xvn-hairline-border bg-[var(--xvn-surface-inset)] px-3 py-1.5 text-xs text-gray-200 hover:border-xvn-teal/50 hover:text-white disabled:opacity-40"
              >
                <ChevronLeft size={14} /> Previous
              </button>
              <button
                type="button"
                onClick={() => setPage((p) => p + 1)}
                disabled={!hasMore || loading}
                className="flex items-center gap-1 rounded-xl border xvn-hairline-border bg-[var(--xvn-surface-inset)] px-3 py-1.5 text-xs text-gray-200 hover:border-xvn-teal/50 hover:text-white disabled:opacity-40"
              >
                Next <ChevronRight size={14} />
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function SupportTab({ onUserOpen }: { onUserOpen: (profileId: string) => void }) {
  const [messages, setMessages] = useState<AdminSupportMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('open');
  const [replyModal, setReplyModal] = useState<AdminSupportMessage | null>(null);
  const [replyText, setReplyText] = useState('');
  const [editReplyModal, setEditReplyModal] = useState<AdminSupportMessage | null>(null);
  const [editReplyText, setEditReplyText] = useState('');
  const [sending, setSending] = useState(false);
  const [replyResult, setReplyResult] = useState<{ type: NoticeSeverity; message: string } | null>(null);
  const [editReplyError, setEditReplyError] = useState<string | null>(null);
  const [supportNotice, setSupportNotice] = useState<{ type: NoticeSeverity; message: string } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setSupportNotice(null);
    const result = await fetchAdminSupportMessagesResult(filter);
    if (result.error) {
      setMessages([]);
      setSupportNotice({ type: 'error', message: result.error });
    } else {
      setMessages(result.messages);
    }
    setLoading(false);
  }, [filter]);

  useEffect(() => { load(); }, [load]);

  const handleReply = async () => {
    if (!replyModal || !replyText.trim()) return;
    setSending(true);
    const result = await replyToSupportMessage(replyModal.id, replyText.trim());
    setSending(false);

    if (result.error) {
      setReplyResult({ type: 'error', message: result.error });
    } else {
      const feedback = resolveSupportActionFeedback(result);
      const feedbackMessage = result.warning ?? result.message ?? 'Reply sent to user via Telegram.';
      setReplyResult({ type: feedback.type, message: feedbackMessage });
      setSupportNotice({ type: feedback.type, message: feedbackMessage });
      setReplyText('');
      setTimeout(() => {
        setReplyModal(null);
        setReplyResult(null);
      }, 1500);
      load();
    }
  };

  const handleEditReply = async () => {
    if (!editReplyModal || !editReplyText.trim()) return;
    setSending(true);
    setEditReplyError(null);
    const result = await editSupportMessageReply(editReplyModal.id, editReplyText.trim());
    setSending(false);
    if (result.error) {
      setEditReplyError(result.error);
      return;
    }
    setEditReplyModal(null);
    setEditReplyText('');
    setEditReplyError(null);
    const feedback = resolveSupportActionFeedback(result);
    setSupportNotice({
      type: feedback.type,
      message: result.warning ?? 'Support reply updated successfully.',
    });
    load();
  };

  const executeDeleteMessage = async (messageId: string) => {
    setSending(true);
    const result = await deleteSupportMessageReply(messageId);
    setSending(false);
    setConfirmDeleteId(null);
    if (result.error) {
      setSupportNotice({ type: 'error', message: result.error });
    } else {
      const feedback = resolveSupportActionFeedback(result);
      setSupportNotice({
        type: feedback.type,
        message: result.warning ?? 'Support message deleted from the inbox.',
      });
      setMessages((current) => current.filter((message) => message.id !== messageId));
      load();
    }
  };

  const handleDeleteMessage = (messageId: string) => {
    setConfirmDeleteId(messageId);
  };

  const filters = ['open', 'answered', 'deleted', 'all'];

  return (
    <div>
      {confirmDeleteId && (
        <AdminConfirmModal
          title="Delete Support Message"
          message="Delete this support message? This removes it from the user inbox and Telegram when possible."
          confirmLabel="Delete Message"
          danger
          loading={sending}
          onCancel={() => setConfirmDeleteId(null)}
          onConfirm={() => void executeDeleteMessage(confirmDeleteId)}
        />
      )}
      <SectionHeader title="Support Messages" count={messages.length} />
      {supportNotice && (
        <div className={`mb-4 rounded-xl border px-3 py-2 text-xs ${
          supportNotice.type === 'error'
            ? 'border-red-500/20 bg-red-500/10 text-red-300'
            : supportNotice.type === 'warning'
              ? 'border-amber-500/25 bg-amber-500/10 text-amber-300'
              : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-400'
        }`}>
          {supportNotice.message}
        </div>
      )}
      <div className="flex gap-2 mb-4 overflow-x-auto no-scrollbar">
        {filters.map(f => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`px-3 py-1 rounded-lg text-xs capitalize transition-all whitespace-nowrap ${
              filter === f ? 'bg-xvn-teal/15 border border-xvn-teal/40 text-xvn-volt font-medium' : 'text-gray-500 border border-transparent'
            }`}
          >
            {f}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="text-center text-gray-500 py-8">Loading...</div>
      ) : messages.length === 0 ? (
        <EmptyState message="No support messages found" />
      ) : (
        <div className="space-y-2">
          {messages.map(msg => (
            <div key={msg.id} className="xvn-surface-panel rounded-xl p-4">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-xvn-teal/10 flex items-center justify-center">
                    <MessageSquare size={14} className="text-xvn-volt" />
                  </div>
                  <div>
                    <button type="button" onClick={() => msg.profile?.id && onUserOpen(msg.profile.id)} className="text-sm font-medium text-white hover:text-xvn-volt transition-colors">
                      {msg.profile?.username ? `@${msg.profile.username}` : msg.profile?.first_name ?? 'Unknown'}
                    </button>
                    <p className="text-[10px] text-gray-600">TG: {msg.tg_id}</p>
                  </div>
                </div>
                <StatusBadge status={msg.status} />
              </div>

              <p className="text-xs font-semibold text-gray-300 mb-1">{msg.subject}</p>
              <p className="text-xs text-gray-500 mb-2">{msg.message}</p>
              <p className="text-[10px] text-gray-600">{formatDateTime(msg.created_at)}</p>

              {msg.admin_reply && (
                <div className="mt-3 pt-3 border-t xvn-hairline-border">
                  <div className="flex items-center gap-1.5 mb-1">
                    <CornerDownRight size={12} className="text-emerald-400" />
                    <span className="text-[10px] font-semibold text-emerald-400">Admin Reply</span>
                  </div>
                  <p className="text-xs text-gray-300 ml-4 whitespace-pre-wrap">{msg.admin_reply.replace(/\\n/g, '\n')}</p>
                  <p className="text-[10px] text-gray-600 mt-1 ml-4">
                    {msg.replied_at ? formatDateTime(msg.replied_at) : ''}
                  </p>
                </div>
              )}

              {msg.status !== 'deleted' && (
                <div className="flex flex-wrap gap-2 mt-3">
                  {!msg.admin_reply && msg.status !== 'closed' && (
                    <button
                      onClick={() => { setReplyModal(msg); setReplyText(''); setReplyResult(null); }}
                      className="flex-1 min-w-[120px] py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-medium btn-press flex items-center justify-center gap-1"
                    >
                      <Send size={12} /> Reply
                    </button>
                  )}
                  {msg.admin_reply && (
                    <button
                      onClick={() => {
                        setEditReplyModal(msg);
                        setEditReplyText((msg.admin_reply ?? '').replace(/\\n/g, '\n'));
                        setEditReplyError(null);
                      }}
                      disabled={sending}
                      className="flex-1 min-w-[100px] py-1.5 rounded-lg bg-xvn-teal/15 border border-xvn-teal/35 text-xvn-volt text-xs font-medium btn-press flex items-center justify-center gap-1 disabled:opacity-50"
                    >
                      <Edit3 size={12} /> Edit
                    </button>
                  )}
                  <button
                    onClick={() => void handleDeleteMessage(msg.id)}
                    disabled={sending}
                    className="flex-1 min-w-[100px] py-1.5 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-xs font-medium btn-press flex items-center justify-center gap-1 disabled:opacity-50"
                  >
                    <Trash2 size={12} /> Delete
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {editReplyModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => { setEditReplyModal(null); setEditReplyError(null); }}>
          <div className="bg-[var(--xvn-surface)] border xvn-hairline-border shadow-xvn rounded-xl p-5 w-full max-w-md" onClick={(event) => event.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-white">Edit Support Reply</h3>
              <button onClick={() => { setEditReplyModal(null); setEditReplyError(null); }} className="text-gray-400 hover:text-white"><X size={20} /></button>
            </div>
            <p className="text-xs text-gray-500 mb-3">The in-app reply will be updated. Linked Telegram replies are updated when Telegram allows it.</p>
            <textarea
              value={editReplyText}
              onChange={(event) => setEditReplyText(event.target.value)}
              maxLength={5000}
              rows={6}
              autoFocus
              className="w-full bg-[var(--xvn-surface-input)] border xvn-hairline-border rounded-xl px-3 py-2 text-sm text-white placeholder-gray-600 focus:border-xvn-teal/60 focus:outline-none resize-none mb-3"
            />
            {editReplyError && (
              <div className="mb-3 rounded-xl border border-red-500/20 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                {editReplyError}
              </div>
            )}
            <div className="flex gap-2">
              <button onClick={() => { setEditReplyModal(null); setEditReplyError(null); }} className="flex-1 py-2.5 rounded-xl bg-gray-500/10 border border-gray-500/20 text-gray-400 font-medium text-sm btn-press">Cancel</button>
              <button onClick={() => void handleEditReply()} disabled={!editReplyText.trim() || sending} className="flex-1 py-2.5 rounded-xl bg-xvn-teal/15 border border-xvn-teal/40 text-xvn-volt font-semibold text-sm btn-press disabled:opacity-50">{sending ? 'Saving...' : 'Save Reply'}</button>
            </div>
          </div>
        </div>
      )}

      {replyModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setReplyModal(null)}>
          <div className="bg-[var(--xvn-surface)] border xvn-hairline-border shadow-xvn rounded-xl p-5 w-full max-w-md" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-white">Reply to User</h3>
              <button onClick={() => setReplyModal(null)} className="text-gray-400 hover:text-white"><X size={20} /></button>
            </div>

            <div className="mb-3 text-sm text-gray-400">
              <p className="font-medium text-white">
                {replyModal.profile?.username ? `@${replyModal.profile.username}` : replyModal.profile?.first_name ?? 'Unknown'}
              </p>
              <p className="text-xs text-gray-600 mt-0.5">Subject: {replyModal.subject}</p>
              <p className="text-xs text-gray-600">Message: {replyModal.message}</p>
            </div>

            <label className="text-xs text-gray-400 mb-1 block">Your Reply</label>
            <textarea
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              placeholder="Type your reply to this user..."
              rows={4}
              autoFocus
              className="w-full bg-[var(--xvn-surface-input)] border xvn-hairline-border rounded-xl px-3 py-2 text-sm text-white placeholder-gray-600 focus:border-xvn-teal/60 focus:outline-none resize-none mb-3"
            />

            {replyResult && (
              <div className={`mb-3 rounded-xl border px-3 py-2 text-xs ${
                replyResult.type === 'error'
                  ? 'border-red-500/20 bg-red-500/10 text-red-300'
                  : replyResult.type === 'warning'
                    ? 'border-amber-500/25 bg-amber-500/10 text-amber-300'
                    : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-400'
              }`}>
                {replyResult.message}
              </div>
            )}

            <div className="flex gap-2">
              <button
                onClick={() => setReplyModal(null)}
                className="flex-1 py-2.5 rounded-xl bg-gray-500/10 border border-gray-500/20 text-gray-400 font-medium text-sm btn-press"
              >
                Cancel
              </button>
              <button
                onClick={handleReply}
                disabled={!replyText.trim() || sending}
                className="flex-1 py-2.5 rounded-xl bg-xvn-teal/15 border border-xvn-teal/40 text-xvn-volt font-semibold text-sm btn-press disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {sending ? 'Sending...' : 'Send Reply'}
              </button>
            </div>

            <p className="text-[10px] text-gray-600 mt-3 text-center">
              This reply will be sent only to this user via Telegram.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

type NotificationBatchRow = {
  batchNumber: number;
  status: 'running' | 'done' | 'failed';
  sent: number;
  failed: number;
  recipients: number;
  alreadyDelivered: number;
};

function NotificationBatchList({
  batches,
  totalBatches,
  deliveryChannel,
}: {
  batches: NotificationBatchRow[];
  totalBatches: number | null;
  deliveryChannel: 'both' | 'bot' | 'chat';
}) {
  const doneCount = batches.filter((b) => b.status === 'done').length;
  const percent = totalBatches !== null && totalBatches > 0
    ? Math.min(100, Math.round((doneCount / totalBatches) * 100))
    : null;
  return (
    <div className="mb-3">
      {totalBatches !== null && percent !== null && (
        <div className="mb-2">
          <div className="flex justify-between text-[10px] text-gray-400 mb-1">
            <span>{doneCount} of {totalBatches} batches done</span>
            <span>{percent}%</span>
          </div>
          <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
            <div className="h-full bg-xvn-teal transition-all duration-500" style={{ width: `${percent}%` }} />
          </div>
        </div>
      )}
      <div className="max-h-48 overflow-y-auto space-y-1.5">
        {batches.map((b) => (
          <div key={b.batchNumber} className="flex items-center justify-between text-xs rounded-lg border border-white/10 px-3 py-2">
            <div className="flex items-center gap-2 text-gray-200">
              {b.status === 'running' && <Loader2 size={14} className="animate-spin text-xvn-volt" />}
              {b.status === 'done' && <Check size={14} className="text-emerald-400" />}
              {b.status === 'failed' && <AlertTriangle size={14} className="text-red-400" />}
              <span>Batch {b.batchNumber}{totalBatches !== null ? ` of ${totalBatches}` : ''}</span>
            </div>
            <span className={b.status === 'failed' ? 'text-red-400' : 'text-gray-400'}>
              {b.status === 'running' && 'Sending...'}
              {b.status === 'failed' && 'Failed'}
              {b.status === 'done' && (
                deliveryChannel === 'bot'
                  ? `${b.recipients} saved${b.alreadyDelivered > 0 ? `, ${b.alreadyDelivered} skipped` : ''}`
                  : `${b.sent} sent${b.alreadyDelivered > 0 ? `, ${b.alreadyDelivered} already sent` : ''}${b.failed > 0 ? `, ${b.failed} failed` : ''}`
              )}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function NotificationsAdminTab() {
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [targetType, setTargetType] = useState<'all' | 'specific'>('all');
  const [deliveryChannel, setDeliveryChannel] = useState<'both' | 'bot' | 'chat'>('both');
  const [search, setSearch] = useState('');
  const [users, setUsers] = useState<{ id: string; username: string | null; first_name: string | null; tg_id: number }[]>([]);
  const [selectedUser, setSelectedUser] = useState<typeof users[number] | null>(null);
  const [campaigns, setCampaigns] = useState<NotificationCampaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [batches, setBatches] = useState<NotificationBatchRow[]>([]);
  const [totalBatches, setTotalBatches] = useState<number | null>(null);
  const [editing, setEditing] = useState<NotificationCampaign | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editMessage, setEditMessage] = useState('');
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: NoticeSeverity; message: string } | null>(null);
  const [confirmAction, setConfirmAction] = useState<
    | { kind: 'send'; audience: string }
    | { kind: 'edit' }
    | { kind: 'recall'; campaign: NotificationCampaign }
    | null
  >(null);

  const load = useCallback(async () => {
    setLoading(true);
    setHistoryError(null);
    const result = await fetchNotificationCampaigns();
    if (result.error) {
      setCampaigns([]);
      setHistoryError(result.error);
    } else {
      setCampaigns(result.data);
    }
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (targetType !== 'specific' || !search.trim()) { setUsers([]); return; }
    const timer = window.setTimeout(async () => setUsers((await searchNotificationUsers(search)).data), 250);
    return () => window.clearTimeout(timer);
  }, [search, targetType]);

  const executeSend = async () => {
    if (!title.trim() || !message.trim() || (targetType === 'specific' && !selectedUser)) return;
    setConfirmAction(null);
    setSending(true);
    setNotice(null);

    const trimmedTitle = title.trim();
    const trimmedMessage = message.trim();
    const isBatchBroadcast = targetType === 'all';
    const sendKey = buildNotificationSendKey({
      targetType,
      deliveryChannel,
      title: trimmedTitle,
      message: trimmedMessage,
    });
    const pending = isBatchBroadcast ? loadPendingNotificationSend() : null;
    const matchingPending = pending?.key === sendKey ? pending : null;
    const sendId = matchingPending?.sendId ?? crypto.randomUUID();

    if (isBatchBroadcast) {
      if (matchingPending && matchingPending.completedBatches > 0) {
        setTotalBatches(matchingPending.totalBatches);
        setBatches(
          Array.from({ length: matchingPending.completedBatches }, (_, index) => ({
            batchNumber: index + 1,
            status: 'done' as const,
            sent: 0,
            failed: 0,
            recipients: 0,
            alreadyDelivered: 0,
          })),
        );
      } else {
        setBatches([]);
        setTotalBatches(null);
      }
      savePendingNotificationSend({
        key: sendKey,
        sendId,
        campaignId: matchingPending?.campaignId ?? null,
        nextCursor: matchingPending?.nextCursor ?? null,
        completedBatches: matchingPending?.completedBatches ?? 0,
        totalBatches: matchingPending?.totalBatches ?? null,
        recipientCount: matchingPending?.recipientCount ?? 0,
        telegramSentCount: matchingPending?.telegramSentCount ?? 0,
        telegramFailureCount: matchingPending?.telegramFailureCount ?? 0,
      });
    } else {
      setBatches([]);
      setTotalBatches(null);
    }

    const result = await sendNotificationCampaign(
      {
        title: trimmedTitle,
        message: trimmedMessage,
        type: 'info',
        targetType,
        targetProfileId: selectedUser?.id,
        deliveryChannel,
      },
      isBatchBroadcast
        ? {
            sendId,
            resumeFrom: matchingPending
              ? {
                  campaignId: matchingPending.campaignId,
                  nextCursor: matchingPending.nextCursor,
                  completedBatches: matchingPending.completedBatches,
                  totalBatches: matchingPending.totalBatches,
                  recipientCount: matchingPending.recipientCount,
                  telegramSentCount: matchingPending.telegramSentCount,
                  telegramFailureCount: matchingPending.telegramFailureCount,
                }
              : null,
            callbacks: {
              onBatchStart: (batchNumber, total) => {
                setTotalBatches(total);
                setBatches((prev) => {
                  const nextRow: NotificationBatchRow = {
                    batchNumber,
                    status: 'running',
                    sent: 0,
                    failed: 0,
                    recipients: 0,
                    alreadyDelivered: 0,
                  };
                  const existingIndex = prev.findIndex((b) => b.batchNumber === batchNumber);
                  if (existingIndex === -1) return [...prev, nextRow];
                  return prev.map((b) => (b.batchNumber === batchNumber ? nextRow : b));
                });
              },
              onBatchDone: (batchNumber, counts) => {
                setTotalBatches(counts.totalBatches);
                setBatches((prev) => prev.map((b) => (
                  b.batchNumber === batchNumber
                    ? {
                        ...b,
                        status: 'done',
                        sent: counts.batchTelegramSentCount,
                        failed: counts.batchTelegramFailureCount,
                        recipients: counts.batchRecipientCount,
                        alreadyDelivered: counts.duplicateCount,
                      }
                    : b
                )));
                savePendingNotificationSend({
                  key: sendKey,
                  sendId,
                  campaignId: counts.campaignId,
                  nextCursor: counts.nextCursor,
                  completedBatches: batchNumber,
                  totalBatches: counts.totalBatches,
                  recipientCount: counts.totalRecipientCount,
                  telegramSentCount: counts.totalTelegramSentCount,
                  telegramFailureCount: counts.totalTelegramFailureCount,
                });
              },
              onBatchFailed: (batchNumber) => {
                setBatches((prev) => prev.map((b) => (b.batchNumber === batchNumber ? { ...b, status: 'failed' } : b)));
              },
            },
          }
        : undefined,
    );

    setSending(false);
    const channelLabel = deliveryChannel === 'chat'
      ? 'Chat-only notification saved'
      : deliveryChannel === 'bot'
        ? 'In-app bot notification saved'
        : 'Notification saved';
    const deliverySummary = deliveryChannel === 'bot'
      ? `${channelLabel} for ${result.recipientCount} recipient${result.recipientCount === 1 ? '' : 's'}.`
      : `${channelLabel} for ${result.recipientCount} recipient${result.recipientCount === 1 ? '' : 's'} and sent to ${result.telegramSentCount} Telegram chat${result.telegramSentCount === 1 ? '' : 's'}${result.telegramFailureCount > 0 ? `; ${result.telegramFailureCount} Telegram ${result.telegramFailureCount === 1 ? 'delivery failed' : 'deliveries failed'}.` : '.'}`;
    setNotice(result.error
      ? {
          type: 'error',
          message: isBatchBroadcast
            ? `${result.error} Pressing Send again finishes the rest without skipping users or sending duplicates.`
            : result.error,
        }
      : { type: resolveNotificationActionNoticeType(result), message: deliverySummary });
    if (!result.error) {
      if (isBatchBroadcast) clearPendingNotificationSend();
      setBatches([]);
      setTotalBatches(null);
      setTitle('');
      setMessage('');
      setSelectedUser(null);
      setSearch('');
      await load();
    }
  };

  const handleSend = () => {
    if (!title.trim() || !message.trim() || (targetType === 'specific' && !selectedUser)) return;
    const audience = targetType === 'all' ? 'all users' : selectedUser?.username ? `@${selectedUser.username}` : selectedUser?.first_name ?? 'the selected user';
    setConfirmAction({ kind: 'send', audience });
  };

  const executeEdit = async () => {
    if (!editing || !editTitle.trim() || !editMessage.trim()) return;
    setSending(true);
    const result = await editNotificationCampaign(editing.id, editTitle.trim(), editMessage.trim());
    setSending(false);
    setConfirmAction(null);
    setNotice(result.error
      ? { type: 'error', message: result.error }
      : {
          type: resolveNotificationActionNoticeType(result),
          message: `Notification updated in-app and in ${result.telegramUpdatedCount} Telegram chat${result.telegramUpdatedCount === 1 ? '' : 's'}${result.telegramFailureCount > 0 ? `; ${result.telegramFailureCount} Telegram message${result.telegramFailureCount === 1 ? '' : 's'} could not be updated.` : '.'}`,
        });
    if (!result.error) { setEditing(null); await load(); }
  };

  const handleEdit = () => {
    if (!editing || !editTitle.trim() || !editMessage.trim()) return;
    setConfirmAction({ kind: 'edit' });
  };

  const executeRecall = async (campaign: NotificationCampaign) => {
    setSending(true);
    const result = await recallNotificationCampaign(campaign.id);
    setSending(false);
    setConfirmAction(null);
    setNotice(result.error
      ? { type: 'error', message: result.error }
      : {
          type: resolveNotificationActionNoticeType(result),
          message: `Notification removed from in-app inboxes and ${result.telegramDeletedCount} Telegram chat${result.telegramDeletedCount === 1 ? '' : 's'}${result.telegramFailureCount > 0 ? `; ${result.telegramFailureCount} Telegram message${result.telegramFailureCount === 1 ? '' : 's'} could not be removed.` : '.'}`,
        });
    if (!result.error) await load();
  };

  const handleRecall = (campaign: NotificationCampaign) => {
    setConfirmAction({ kind: 'recall', campaign });
  };

  const sentSoFar = batches.reduce((sum, b) => sum + b.sent, 0);

  return (
    <div className="space-y-6">
      <SectionHeader title="Send Notifications" />
      <div className="xvn-surface-panel rounded-xl p-5">
        <div className="flex items-center gap-2 mb-4"><Megaphone size={18} className="text-xvn-volt" /><p className="text-sm font-semibold text-white">New announcement</p></div>
        <div className="grid sm:grid-cols-2 gap-3 mb-3">
          <label className="text-xs text-gray-400">Audience<select value={targetType} onChange={(e) => { setTargetType(e.target.value as 'all' | 'specific'); setBatches([]); setTotalBatches(null); }} className="w-full mt-1 bg-[var(--xvn-surface-input)] border xvn-hairline-border rounded-xl px-3 py-2.5 text-sm text-white"><option value="all">All users</option><option value="specific">Specific user</option></select></label>
          <label className="text-xs text-gray-400">Delivery<select value={deliveryChannel} onChange={(e) => { setDeliveryChannel(e.target.value as 'both' | 'bot' | 'chat'); setBatches([]); setTotalBatches(null); }} className="w-full mt-1 bg-[var(--xvn-surface-input)] border xvn-hairline-border rounded-xl px-3 py-2.5 text-sm text-white"><option value="both">In-app bot and chat</option><option value="bot">In-app bot only</option><option value="chat">Chat only</option></select></label>
        </div>
        {targetType === 'specific' && <div className="relative mb-3"><Search size={15} className="absolute left-3 top-3 text-gray-500" /><input value={selectedUser ? `${selectedUser.username ? `@${selectedUser.username}` : selectedUser.first_name ?? 'User'} · ${selectedUser.tg_id}` : search} onChange={(e) => { setSelectedUser(null); setSearch(e.target.value); }} placeholder="Search username, user ID, or Telegram ID" className="w-full bg-[var(--xvn-surface-input)] border xvn-hairline-border rounded-xl pl-9 pr-3 py-2.5 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-xvn-teal/60" />{users.length > 0 && !selectedUser && <div className="absolute z-10 top-full left-0 right-0 mt-1 bg-[var(--xvn-surface)] border xvn-hairline-border shadow-xvn rounded-xl p-1">{users.map((user) => <button key={user.id} onClick={() => { setSelectedUser(user); setUsers([]); }} className="w-full text-left rounded-lg px-3 py-2 hover:bg-xvn-teal/10"><p className="text-sm text-white">{user.username ? `@${user.username}` : user.first_name ?? 'Unknown'}</p><p className="text-[10px] text-gray-500">User ID: {user.id} · Telegram ID: {user.tg_id}</p></button>)}</div>}</div>}
        {deliveryChannel === 'chat' && <p className="text-xs text-xvn-volt bg-xvn-teal/10 border border-xvn-teal/25 rounded-xl px-3 py-2 mb-3">This announcement will be sent only to Telegram chat and will not appear in the in-app notification center.</p>}
        {deliveryChannel === 'bot' && <p className="text-xs text-emerald-400 bg-emerald-500/10 border border-emerald-500/25 rounded-xl px-3 py-2 mb-3">This announcement will appear only in users’ in-app bot inboxes.</p>}
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="Notification title" className="w-full bg-[var(--xvn-surface-input)] border xvn-hairline-border rounded-xl px-3 py-2.5 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-xvn-teal/60 mb-3" />
        <textarea value={message} onChange={(e) => setMessage(e.target.value)} maxLength={5000} rows={4} placeholder="Write the announcement message" className="w-full bg-[var(--xvn-surface-input)] border xvn-hairline-border rounded-xl px-3 py-2.5 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-xvn-teal/60 resize-none mb-3" />
        {(title.trim() || message.trim()) && <div className="rounded-xl border border-xvn-teal/25 bg-xvn-teal/5 p-3 mb-3"><p className="text-[10px] uppercase tracking-wider text-xvn-volt mb-2">Preview</p><p className="text-sm font-semibold text-white">{title || 'Notification title'}</p><p className="text-xs text-gray-400 mt-1 whitespace-pre-wrap">{message || 'Your message will appear here.'}</p></div>}
        {batches.length > 0 && <NotificationBatchList batches={batches} totalBatches={totalBatches} deliveryChannel={deliveryChannel} />}
        {notice && (
          <div className={`mb-3 rounded-xl border px-3 py-2 text-xs ${
            notice.type === 'error'
              ? 'border-red-500/20 bg-red-500/10 text-red-300'
              : notice.type === 'warning'
                ? 'border-amber-500/25 bg-amber-500/10 text-amber-300'
                : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-400'
          }`}>
            {notice.message}
          </div>
        )}
        <button onClick={handleSend} disabled={sending || !title.trim() || !message.trim() || (targetType === 'specific' && !selectedUser)} className="w-full py-2.5 rounded-xl bg-xvn-teal/15 border border-xvn-teal/40 text-xvn-volt font-semibold text-sm disabled:opacity-50">{sending ? (batches.length > 0 && deliveryChannel !== 'bot' ? `Sending... ${sentSoFar} sent` : 'Sending...') : 'Send notification'}</button>
      </div>
      <div><SectionHeader title="Notification history" count={campaigns.length} />{historyError && <div className="mb-3 rounded-xl border border-red-500/20 bg-red-500/10 px-3 py-2 text-xs text-red-300">{historyError}</div>}{loading ? <div className="text-center text-gray-500 py-8">Loading...</div> : !historyError && campaigns.length === 0 ? <EmptyState message="No announcements sent yet" /> : campaigns.length === 0 ? null : <div className="space-y-2">{campaigns.map((campaign) => <div key={campaign.id} className="xvn-surface-panel rounded-xl p-4"><div className="flex items-start justify-between gap-3"><div><p className="text-sm font-semibold text-white">{campaign.title}</p><p className="text-xs text-gray-400 mt-1 whitespace-pre-wrap">{campaign.message}</p></div><StatusBadge status={campaign.status} /></div><div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-3 text-[10px] text-gray-500"><span>{campaign.target_type === 'all' ? 'All users' : campaign.target_profile?.username ? `@${campaign.target_profile.username}` : 'Specific user'}</span><span className={`font-semibold px-2 py-0.5 rounded border ${campaign.delivery_channel === 'chat' ? 'bg-xvn-teal/15 text-xvn-volt border-xvn-teal/30' : campaign.delivery_channel === 'bot' ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25' : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25'}`}>{campaign.delivery_channel === 'chat' ? 'Chat only' : campaign.delivery_channel === 'bot' ? 'In-app bot only' : 'In-app bot and chat'}</span><span>{campaign.recipient_count} recipient{campaign.recipient_count === 1 ? '' : 's'}</span><span>{formatDateTime(campaign.created_at)}</span><span>Sent by {campaign.sender_label}</span></div>{campaign.status === 'active' && <div className="flex gap-2 mt-3"><button onClick={() => { setEditing(campaign); setEditTitle(campaign.title); setEditMessage(campaign.message); }} className="flex-1 py-1.5 rounded-lg bg-xvn-teal/15 border border-xvn-teal/35 text-xvn-volt text-xs flex items-center justify-center gap-1"><Edit3 size={12} /> Edit</button><button onClick={() => handleRecall(campaign)} className="flex-1 py-1.5 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-xs flex items-center justify-center gap-1"><Trash2 size={12} /> Recall</button></div>}</div>)}</div>}</div>
      {editing && <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setEditing(null)}><div className="bg-[var(--xvn-surface)] border xvn-hairline-border shadow-xvn rounded-xl p-5 w-full max-w-md" onClick={(event) => event.stopPropagation()}><div className="flex items-center justify-between mb-4"><h3 className="text-base font-bold text-white">Edit notification</h3><button onClick={() => setEditing(null)} className="text-gray-400"><X size={20} /></button></div><input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} maxLength={120} className="w-full bg-[var(--xvn-surface-input)] border xvn-hairline-border rounded-xl px-3 py-2.5 text-sm text-white mb-3 focus:border-xvn-teal/60 focus:outline-none" /><textarea value={editMessage} onChange={(e) => setEditMessage(e.target.value)} maxLength={5000} rows={5} className="w-full bg-[var(--xvn-surface-input)] border xvn-hairline-border rounded-xl px-3 py-2.5 text-sm text-white resize-none mb-4 focus:border-xvn-teal/60 focus:outline-none" /><button onClick={handleEdit} disabled={sending} className="w-full py-2.5 rounded-xl bg-xvn-teal/15 border border-xvn-teal/40 text-xvn-volt font-semibold text-sm disabled:opacity-50">Save changes</button></div></div>}
      {confirmAction && (
        <AdminConfirmModal
          title={confirmAction.kind === 'send' ? 'Send Notification' : confirmAction.kind === 'edit' ? 'Update Notification' : 'Recall Notification'}
          message={
            confirmAction.kind === 'send'
              ? `Send this notification to ${confirmAction.audience}?`
              : confirmAction.kind === 'edit'
                ? 'Update this notification in every recipient inbox?'
                : 'Recall this notification from every recipient inbox?'
          }
          confirmLabel={confirmAction.kind === 'send' ? 'Send' : confirmAction.kind === 'edit' ? 'Save Changes' : 'Recall'}
          danger={confirmAction.kind === 'recall'}
          loading={sending}
          onCancel={() => setConfirmAction(null)}
          onConfirm={() => {
            if (confirmAction.kind === 'send') void executeSend();
            else if (confirmAction.kind === 'edit') void executeEdit();
            else void executeRecall(confirmAction.campaign);
          }}
        />
      )}
    </div>
  );
}
