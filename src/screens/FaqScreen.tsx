import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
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
  BookOpen,
  ChevronDown,
  ChevronRight,
  Cpu,
  HeadphonesIcon,
  Layers,
  Search,
  Wallet,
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

function renderHighlightedText(text: string, query: string): ReactNode {
  const q = query.trim();
  if (!q) return text;
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = text.split(new RegExp(`(${escaped})`, 'gi'));
  if (parts.length <= 1) return text;
  return parts.map((part, idx) =>
    part.toLowerCase() === q.toLowerCase() ? (
      <mark key={idx} className="bg-xvn-teal/25 text-xvn-volt rounded px-0.5 font-semibold">
        {part}
      </mark>
    ) : (
      <span key={idx}>{part}</span>
    ),
  );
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

  const categoryCounts = useMemo(() => {
    const counts: Record<FaqCategory, number> = {
      all: resolvedFaqs.length,
      mining: 0,
      funding: 0,
      exchange: 0,
      rewards: 0,
    };
    for (const item of resolvedFaqs) {
      counts[item.category] += 1;
    }
    return counts;
  }, [resolvedFaqs]);

  const categoryTabs: { id: FaqCategory; label: string; icon: typeof BookOpen }[] = [
    { id: 'all', label: copy.faq_cat_all, icon: BookOpen },
    { id: 'mining', label: copy.faq_cat_mining, icon: Cpu },
    { id: 'funding', label: copy.faq_cat_funding, icon: Wallet },
    { id: 'exchange', label: copy.faq_cat_exchange, icon: ArrowRightLeft },
    { id: 'rewards', label: copy.faq_cat_rewards, icon: Layers },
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
        kicker={copy.faq_kicker}
        title={t.faq_title}
        subtitle={copy.faq_need_help_desc}
        onBack={onBack}
        rightSlot={
          <div className="hidden sm:flex items-center gap-2 rounded-xl border xvn-hairline-border bg-[var(--xvn-surface)] px-3.5 py-2 font-mono text-xs text-gray-300 tabular-nums">
            <BookOpen size={14} className="text-xvn-volt" />
            <span>{filteredFaqs.length} / {resolvedFaqs.length}</span>
          </div>
        }
      />

      {/* Search Desk Input */}
      <div className="mb-6 space-y-3">
        <div className="xvn-desk-panel rounded-2xl px-4 flex items-center gap-3 transition-all focus-within:border-xvn-teal/70 focus-within:ring-2 focus-within:ring-xvn-teal/35">
          <Search size={17} className="text-xvn-volt shrink-0" />
          <input
            type="text"
            inputMode="search"
            enterKeyHint="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={copy.faq_search_placeholder}
            aria-label={copy.faq_search_placeholder}
            className="xvn-search-input w-full min-h-[50px] bg-transparent text-sm text-white outline-none placeholder:text-gray-500"
          />
          {query && (
            <button
              type="button"
              onClick={() => { haptic('light'); setQuery(''); }}
              aria-label={copy.faq_clear_search}
              className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-lg text-gray-400 hover:text-white btn-press shrink-0"
            >
              <X size={16} />
            </button>
          )}
        </div>

        {/* Mobile Category Filter Rail */}
        <nav className="lg:hidden flex flex-wrap items-center gap-2 border-b xvn-hairline-border pb-3" role="tablist">
          {categoryTabs.map((tab) => {
            const selected = category === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => { haptic('light'); play('tap'); setCategory(tab.id); }}
                className={`relative min-h-[42px] px-3.5 py-2 rounded-xl border flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap transition-colors btn-press ${
                  selected
                    ? 'bg-xvn-teal/15 border-xvn-teal/45 text-xvn-volt'
                    : 'bg-[var(--xvn-surface)] border-[var(--xvn-border)] text-gray-400 hover:text-gray-200'
                }`}
              >
                <span>{tab.label}</span>
                <span className="font-mono text-[10px] opacity-80 tabular-nums">{categoryCounts[tab.id]}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Desktop Two-Pane Knowledge Architecture */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
        {/* Left 4 Cols: Sticky Topic Directory + Quick Navigation + Support */}
        <aside className="lg:col-span-4 space-y-5 lg:sticky lg:top-6 order-2 lg:order-1 xvn-reveal xvn-stagger-1">
          <div className="hidden lg:block xvn-desk-panel rounded-2xl overflow-hidden">
            <div className="px-4 py-3 border-b xvn-hairline-border bg-[var(--xvn-surface-inset)]">
              <p className="xvn-kicker-label">{copy.faq_cat_all}</p>
            </div>
            <div className="p-2 space-y-0.5" role="tablist" aria-orientation="vertical">
              {categoryTabs.map((tab) => {
                const selected = category === tab.id;
                const TIcon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => { haptic('light'); play('tap'); setCategory(tab.id); }}
                    className={`relative w-full min-h-[44px] px-3 py-2 rounded-lg flex items-center justify-between gap-2 text-left text-xs font-semibold transition-colors ${
                      selected
                        ? 'bg-xvn-teal/12 text-xvn-volt'
                        : 'text-gray-400 hover:bg-[var(--xvn-surface-inset)] hover:text-gray-200'
                    }`}
                  >
                    {selected && (
                      <span aria-hidden="true" className="absolute left-0 top-2 bottom-2 w-[2.5px] rounded-r bg-xvn-teal xvn-sidebar-rail-in" />
                    )}
                    <span className="flex items-center gap-2.5 min-w-0">
                      <TIcon size={15} className={selected ? 'text-xvn-teal shrink-0' : 'shrink-0'} />
                      <span className="truncate">{tab.label}</span>
                    </span>
                    <span className="font-mono text-[11px] text-gray-500 tabular-nums shrink-0">
                      {categoryCounts[tab.id]}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="xvn-desk-panel rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b xvn-hairline-border bg-[var(--xvn-surface-inset)]">
              <h2 className="font-display text-sm font-bold text-white">{copy.faq_need_help_title}</h2>
              <p className="text-xs text-gray-400 mt-0.5 leading-relaxed">{copy.faq_need_help_desc}</p>
            </div>
            <div className="p-4 space-y-3">
              {onNavigate && (
                <div className="xvn-divide-hairline border-b xvn-hairline-border pb-2">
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
                        className="group w-full min-h-[44px] py-2 flex items-center justify-between gap-2 text-left hover:text-xvn-volt transition-colors btn-press"
                      >
                        <span className="flex items-center gap-2.5 text-xs font-semibold text-gray-200 truncate group-hover:text-xvn-volt transition-colors">
                          <Icon size={15} className="text-xvn-volt shrink-0" />
                          <span className="truncate">{link.label}</span>
                        </span>
                        <ChevronRight size={14} className="text-gray-500 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-xvn-volt" />
                      </button>
                    );
                  })}
                </div>
              )}
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => { haptic('light'); play('tap'); onNavigate('support'); }}
                  className="w-full min-h-[46px] py-2.5 px-4 rounded-lg btn-xvn-primary text-xs font-bold flex items-center justify-center gap-2 btn-press"
                >
                  <HeadphonesIcon size={15} />
                  <span>{t.contact_support}</span>
                </button>
              )}
            </div>
          </div>
        </aside>

        {/* Right 8 Cols: Knowledge Entries Directory */}
        <section className="lg:col-span-8 min-w-0 order-1 lg:order-2 xvn-reveal xvn-stagger-2">
          {filteredFaqs.length === 0 ? (
            <div className="xvn-desk-panel rounded-2xl py-14 px-5 text-center">
              <Search size={26} className="text-xvn-volt mx-auto mb-3 opacity-80" />
              <p className="text-sm font-semibold text-white mb-1">{copy.faq_no_results}</p>
              <p className="font-mono text-xs text-gray-400 mb-5 break-words">{query}</p>
              <button
                type="button"
                onClick={() => { haptic('light'); setQuery(''); setCategory('all'); }}
                className="min-h-[44px] px-4 py-2 rounded-xl btn-xvn-secondary text-xs font-semibold text-xvn-volt btn-press"
              >
                {copy.faq_clear_search}
              </button>
            </div>
          ) : (
            <div className="xvn-desk-panel rounded-2xl overflow-hidden xvn-divide-hairline">
              {filteredFaqs.map((faq) => {
                const isOpen = expanded === faq.index;
                return (
                  <article
                    key={faq.index}
                    className={`transition-colors ${isOpen ? 'bg-xvn-teal/[0.04]' : ''}`}
                  >
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => {
                        haptic('light');
                        play('tap');
                        setExpanded(isOpen ? null : faq.index);
                      }}
                      className="w-full min-h-[58px] py-4 px-4 sm:px-5 flex items-start justify-between gap-3 text-left btn-press"
                    >
                      <span className="font-mono text-xs font-bold text-xvn-volt pt-0.5 shrink-0 tabular-nums w-6">
                        {String(faq.index + 1).padStart(2, '0')}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm sm:text-[15px] font-semibold text-white leading-snug break-words">
                          {renderHighlightedText(faq.q, query)}
                        </p>
                        <p className="text-[11px] font-medium text-gray-500 mt-1">
                          {categoryLabelMap[faq.category]}
                        </p>
                      </div>
                      <ChevronDown
                        size={17}
                        className={`flex-shrink-0 transition-transform duration-200 mt-0.5 ${isOpen ? 'rotate-180 text-xvn-volt' : 'text-gray-400'}`}
                      />
                    </button>
                    {isOpen && (
                      <div className="px-4 sm:px-5 pl-12 sm:pl-14 pb-5 space-y-3 xvn-reveal">
                        <p className="max-w-[65ch] text-sm text-gray-300 leading-relaxed break-words">
                          {renderHighlightedText(faq.a, query)}
                        </p>
                        {onNavigate && (
                          <div className="pt-1 flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => { haptic('light'); play('tap'); onNavigate('support'); }}
                              className="min-h-[44px] px-2.5 -ml-2.5 inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold text-xvn-volt hover:bg-xvn-teal/10 hover:underline underline-offset-2"
                            >
                              <HeadphonesIcon size={13} />
                              <span>{t.contact_support}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </PageShell>
  );
}
