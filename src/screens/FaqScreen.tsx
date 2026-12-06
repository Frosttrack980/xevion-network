import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLanguage } from '@/hooks/useLanguage';
import { usePlanRefreshSignal } from '@/hooks/usePlanRefreshSignal';
import { faqTranslations } from '@/lib/i18n';
import { formatFaqMiningPlansAnswer } from '@/lib/faqHelpers';
import { fetchInvestmentPlansResult, fetchWithdrawalMinimum } from '@/lib/api';
import type { InvestmentPlan } from '@/lib/supabase';
import { haptic } from '@/lib/telegram';
import { useSound } from '@/hooks/useSound';
import type { Screen } from '@/components/BottomNav';
import {
  ArrowDownLeft,
  ArrowRightLeft,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  Cpu,
  HeadphonesIcon,
  Search,
  X,
} from 'lucide-react';
import { PageShell } from '@/components/PageShell';
import { ScreenHeader } from '@/components/ScreenHeader';
import { getXevionCopy } from '@/lib/xevionCopy';

type FaqCategory = 'all' | 'mining' | 'funding' | 'exchange' | 'rewards';

const FAQ_CATEGORY_INDEXES: Record<Exclude<FaqCategory, 'all'>, number[]> = {
  mining: [0, 1, 2, 3, 4],
  funding: [5, 6, 7, 11, 12],
  exchange: [8, 9, 10],
  rewards: [13, 14, 15, 16, 17],
};

function categoryForIndex(index: number): Exclude<FaqCategory, 'all'> {
  if (FAQ_CATEGORY_INDEXES.mining.includes(index)) return 'mining';
  if (FAQ_CATEGORY_INDEXES.funding.includes(index)) return 'funding';
  if (FAQ_CATEGORY_INDEXES.exchange.includes(index)) return 'exchange';
  return 'rewards';
}

export function FaqScreen({
  onBack,
  onNavigate,
  isActive = true,
}: {
  onBack: () => void;
  onNavigate?: (screen: Screen) => void;
  isActive?: boolean;
}) {
  const { t, lang } = useLanguage();
  const { play } = useSound();
  const copy = getXevionCopy(lang);
  const [expanded, setExpanded] = useState<number | null>(0);
  const [category, setCategory] = useState<FaqCategory>('all');
  const [query, setQuery] = useState('');
  const [minimum, setMinimum] = useState<number | null | undefined>(undefined);
  const [plans, setPlans] = useState<InvestmentPlan[] | null | undefined>(undefined);

  const loadFaqDynamicData = useCallback(async () => {
    const [minValue, plansResult] = await Promise.all([
      fetchWithdrawalMinimum(),
      fetchInvestmentPlansResult(true),
    ]);
    setMinimum(minValue);
    setPlans(plansResult.error ? null : plansResult.data);
  }, []);

  useEffect(() => {
    if (!isActive) return;
    let active = true;
    void (async () => {
      const [minValue, plansResult] = await Promise.all([
        fetchWithdrawalMinimum(),
        fetchInvestmentPlansResult(true),
      ]);
      if (!active) return;
      setMinimum(minValue);
      setPlans(plansResult.error ? null : plansResult.data);
    })();
    return () => {
      active = false;
    };
  }, [isActive]);

  usePlanRefreshSignal(isActive, () => {
    void loadFaqDynamicData();
  });

  const faqs = faqTranslations[lang] ?? faqTranslations.en;
  const miningPlansText = formatFaqMiningPlansAnswer(plans, lang, t.loading_plans, t.plans_load_error);

  const resolvedFaqs = useMemo(
    () =>
      faqs.map((faq, index) => ({
        index,
        category: categoryForIndex(index),
        q: faq.q,
        a: faq.a
          .replace(
            /\{minimum\}/g,
            minimum === undefined ? t.loading_dots : minimum === null ? t.min_withdrawal_unavailable : String(minimum),
          )
          .replace(/\{mining_plans\}/g, miningPlansText),
      })),
    [faqs, minimum, miningPlansText, t.loading_dots, t.min_withdrawal_unavailable],
  );

  const normalizedQuery = query.trim().toLowerCase();
  const filteredFaqs = useMemo(
    () =>
      resolvedFaqs.filter((item) => {
        const matchesCat = category === 'all' || item.category === category;
        if (!matchesCat) return false;
        if (!normalizedQuery) return true;
        return (
          item.q.toLowerCase().includes(normalizedQuery) ||
          item.a.toLowerCase().includes(normalizedQuery)
        );
      }),
    [resolvedFaqs, category, normalizedQuery],
  );

  const categoryTabs: { id: FaqCategory; label: string }[] = [
    { id: 'all', label: copy.faq_cat_all },
    { id: 'mining', label: copy.faq_cat_mining },
    { id: 'funding', label: copy.faq_cat_funding },
    { id: 'exchange', label: copy.faq_cat_exchange },
    { id: 'rewards', label: copy.faq_cat_rewards },
  ];

  const categoryLabelMap: Record<Exclude<FaqCategory, 'all'>, string> = {
    mining: copy.faq_cat_mining,
    funding: copy.faq_cat_funding,
    exchange: copy.faq_cat_exchange,
    rewards: copy.faq_cat_rewards,
  };

  return (
    <PageShell>
      <ScreenHeader
        kicker={copy.cmd_kicker}
        title={t.faq_title}
        subtitle={copy.faq_need_help_desc}
        onBack={onBack}
      />

      {/* Search Bar & Category Filter Rail */}
      <div className="mb-6 space-y-4">
        <div className="relative flex items-center rounded-2xl border xvn-hairline-border bg-navy-200/40 px-3.5 focus-within:border-aurevix-electric/60 transition-colors">
          <Search size={17} className="text-aurevix-sky shrink-0 mr-2.5" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={copy.faq_search_placeholder}
            aria-label={copy.faq_search_placeholder}
            className="w-full min-h-[46px] bg-transparent text-sm text-white outline-none placeholder:text-gray-500"
          />
          {query && (
            <button
              type="button"
              onClick={() => { haptic('light'); setQuery(''); }}
              aria-label={copy.faq_clear_search}
              className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-gray-400 hover:text-white btn-press shrink-0"
            >
              <X size={16} />
            </button>
          )}
        </div>

        <nav className="flex items-center gap-5 border-b xvn-hairline-border overflow-x-auto no-scrollbar" role="tablist">
          {categoryTabs.map((tab) => {
            const selected = category === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => { haptic('light'); play('tap'); setCategory(tab.id); }}
                className={`relative min-h-[44px] py-2.5 text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors ${
                  selected ? 'text-aurevix-sky' : 'text-gray-400 hover:text-gray-200'
                }`}
              >
                {tab.label}
                {selected && (
                  <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[2px] bg-aurevix-electric" />
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Desktop Asymmetric Knowledge Desk */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-8 min-w-0">
          {filteredFaqs.length === 0 ? (
            <div className="py-12 px-4 text-center rounded-3xl border xvn-hairline-border xvn-stage-spotlight">
              <Search size={26} className="text-aurevix-sky mx-auto mb-3 opacity-80" />
              <p className="text-sm font-semibold text-white mb-1">{copy.faq_no_results}</p>
              <p className="text-xs text-gray-400 mb-4">{query}</p>
              <button
                type="button"
                onClick={() => { haptic('light'); setQuery(''); setCategory('all'); }}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-aurevix-electric/35 text-xs font-semibold text-aurevix-sky hover:bg-aurevix-electric/10 btn-press"
              >
                {copy.faq_clear_search}
              </button>
            </div>
          ) : (
            <div className="xvn-divide-hairline border-y xvn-hairline-border">
              {filteredFaqs.map((faq) => {
                const isOpen = expanded === faq.index;
                return (
                  <div key={faq.index} className={`transition-colors ${isOpen ? 'bg-aurevix-electric/[0.04]' : ''}`}>
                    <button
                      type="button"
                      onClick={() => {
                        haptic('light');
                        play('tap');
                        setExpanded(isOpen ? null : faq.index);
                      }}
                      className="w-full min-h-[54px] py-4 px-2 flex items-start justify-between gap-3 text-left btn-press"
                    >
                      <span className="font-mono text-xs font-semibold text-aurevix-sky pt-0.5 shrink-0 tabular-nums">
                        {String(faq.index + 1).padStart(2, '0')}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-white break-words">{faq.q}</p>
                        <p className="text-[10px] uppercase tracking-wider text-gray-500 mt-1">
                          {categoryLabelMap[faq.category]}
                        </p>
                      </div>
                      <ChevronDown
                        size={17}
                        className={`flex-shrink-0 transition-transform mt-0.5 ${isOpen ? 'rotate-180 text-aurevix-sky' : 'text-gray-400'}`}
                      />
                    </button>
                    {isOpen && (
                      <div className="pl-9 pr-3 pb-4 text-sm text-gray-300 leading-relaxed animate-slide-up break-words">
                        {faq.a}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Quick-Links & Support Panel */}
        <aside className="lg:col-span-4 space-y-4">
          <div className="rounded-3xl border xvn-hairline-border xvn-stage-spotlight p-5">
            <h2 className="font-display text-base font-bold text-white mb-1">{copy.faq_need_help_title}</h2>
            <p className="text-xs text-gray-400 leading-relaxed mb-4">{copy.faq_need_help_desc}</p>
            {onNavigate && (
              <div className="xvn-divide-hairline border-y xvn-hairline-border mb-4">
                {[
                  { icon: Cpu, label: copy.cmd_open_node, target: 'mining' as const },
                  { icon: ArrowDownLeft, label: copy.vault_fund, target: 'deposit' as const },
                  { icon: ArrowRightLeft, label: copy.vault_convert, target: 'swap' as const },
                  { icon: ArrowUpRight, label: copy.vault_transfer, target: 'withdraw' as const },
                ].map((link) => {
                  const Icon = link.icon;
                  return (
                    <button
                      key={link.target}
                      type="button"
                      onClick={() => { haptic('light'); play('tap'); onNavigate(link.target); }}
                      className="w-full min-h-[44px] py-2.5 flex items-center justify-between gap-2 text-left hover:bg-aurevix-electric/[0.04] btn-press"
                    >
                      <span className="flex items-center gap-2.5 text-xs font-semibold text-gray-200 truncate">
                        <Icon size={15} className="text-aurevix-sky shrink-0" />
                        <span className="truncate">{link.label}</span>
                      </span>
                      <ChevronRight size={14} className="text-gray-500 shrink-0" />
                    </button>
                  );
                })}
              </div>
            )}
            {onNavigate && (
              <button
                type="button"
                onClick={() => { haptic('light'); play('tap'); onNavigate('support'); }}
                className="w-full min-h-[46px] py-2.5 px-4 rounded-xl btn-aurevix-primary text-xs font-bold flex items-center justify-center gap-2 btn-press"
              >
                <HeadphonesIcon size={15} />
                <span>{t.contact_support}</span>
              </button>
            )}
          </div>
        </aside>
      </div>
    </PageShell>
  );
}
