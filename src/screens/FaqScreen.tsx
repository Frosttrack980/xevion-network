import { useCallback, useEffect, useState } from 'react';
import { useLanguage } from '@/hooks/useLanguage';
import { faqTranslations } from '@/lib/i18n';
import { formatFaqMiningPlansAnswer } from '@/lib/faqHelpers';
import { fetchInvestmentPlansResult, fetchWithdrawalMinimum } from '@/lib/api';
import type { InvestmentPlan } from '@/lib/supabase';
import { haptic } from '@/lib/telegram';
import { useSound } from '@/hooks/useSound';
import { ChevronDown, ArrowLeft } from 'lucide-react';
import { PageShell } from '@/components/PageShell';

export function FaqScreen({ onBack, isActive = true }: { onBack: () => void; isActive?: boolean }) {
  const { t, lang } = useLanguage();
  const { play } = useSound();
  const [expanded, setExpanded] = useState<number | null>(0);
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

    const refreshOnFocus = () => {
      if (document.visibilityState !== 'visible') return;
      void loadFaqDynamicData();
    };
    window.addEventListener('focus', refreshOnFocus);
    document.addEventListener('visibilitychange', refreshOnFocus);
    return () => {
      active = false;
      window.removeEventListener('focus', refreshOnFocus);
      document.removeEventListener('visibilitychange', refreshOnFocus);
    };
  }, [isActive, loadFaqDynamicData]);

  const faqs = faqTranslations[lang] ?? faqTranslations.en;
  const miningPlansText = formatFaqMiningPlansAnswer(plans, lang, t.loading_plans, t.plans_load_error);

  return (
    <PageShell>
      <div className="flex items-center gap-3 mb-6">
        <button onClick={onBack} className="p-2 rounded-xl glass-card btn-press">
          <ArrowLeft size={20} className="text-aurevix-sky" />
        </button>
        <h1 className="text-2xl font-bold gradient-text">{t.faq_title}</h1>
      </div>

      <div className="space-y-2.5">
        {faqs.map((faq, i) => {
          const isOpen = expanded === i;
          return (
            <div key={i} className={`glass-card rounded-2xl overflow-hidden transition-colors ${isOpen ? 'border-aurevix-electric/35' : ''}`}>
              <button
                onClick={() => {
                  haptic('light');
                  play('tap');
                  setExpanded(isOpen ? null : i);
                }}
                className="w-full p-4 flex items-center justify-between gap-3 text-left btn-press"
              >
                <span className="text-sm font-medium text-white min-w-0 flex-1 break-words">{faq.q}</span>
                <ChevronDown
                  size={18}
                  className={`flex-shrink-0 transition-transform ${isOpen ? 'rotate-180 text-aurevix-sky' : 'text-gray-400'}`}
                />
              </button>
              {isOpen && (
                <div className="px-4 pb-4 text-sm text-gray-400 leading-relaxed animate-slide-up">
                  {faq.a
                    .replace(
                      /\{minimum\}/g,
                      minimum === undefined ? t.loading_dots : minimum === null ? t.min_withdrawal_unavailable : String(minimum),
                    )
                    .replace(/\{mining_plans\}/g, miningPlansText)}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </PageShell>
  );
}
