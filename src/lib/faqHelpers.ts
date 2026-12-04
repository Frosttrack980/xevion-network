import type { InvestmentPlan } from './supabase';
import type { LangCode } from './i18n';
import { getPlanName } from './planNames';
import { hourlyRateToDaily } from './planIcons';
import { sortPlansByHierarchy } from './planUpgradeHelpers';

const EN_COUNT_WORDS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const RU_COUNT_WORDS = ['один', 'два', 'три', 'четыре', 'пять', 'шесть', 'семь', 'восемь', 'девять', 'десять'];
const ES_COUNT_WORDS = ['uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez'];

function formatNumber(value: number, minDecimals: number, maxDecimals: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: minDecimals,
    maximumFractionDigits: maxDecimals,
  }).format(safe);
}

function ruPlanNoun(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return 'тариф';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return 'тарифа';
  return 'тарифов';
}

function formatCountWord(count: number, lang: LangCode): string {
  if (count >= 1 && count <= 10) {
    if (lang === 'ru') return RU_COUNT_WORDS[count - 1];
    if (lang === 'es') return ES_COUNT_WORDS[count - 1];
    return EN_COUNT_WORDS[count - 1];
  }
  return formatNumber(count, 0, 0);
}

function formatPlanEntry(plan: InvestmentPlan, index: number, lang: LangCode): string {
  const name = getPlanName(plan.name, lang);
  const price = formatNumber(plan.price, 0, 6);
  const daily = formatNumber(hourlyRateToDaily(plan.mining_rate), 2, 6);
  const roi = formatNumber(plan.daily_roi, 0, 6);

  if (lang === 'ru') {
    return `${name}: ${price} TON, ${daily} AVX/день, ${roi}%.`;
  }
  if (lang === 'es') {
    return `${name}: ${price} TON, ${daily} AVX/día, ${roi}%.`;
  }
  if (index === 0) {
    return `${name} costs ${price} TON and outputs ${daily} AVX/day at ${roi}%.`;
  }
  if (index === 1) {
    return `${name} costs ${price} TON, ${daily} AVX/day at ${roi}%.`;
  }
  return `${name} ${price} TON, ${daily} AVX/day at ${roi}%.`;
}

export function formatFaqMiningPlansAnswer(
  plans: readonly InvestmentPlan[] | null | undefined,
  lang: LangCode,
  loadingLabel: string,
  unavailableLabel: string,
): string {
  if (plans === undefined) return loadingLabel;
  if (plans === null) return unavailableLabel;

  const activePlans = sortPlansByHierarchy(plans);
  if (activePlans.length === 0) {
    if (lang === 'ru') return 'В данный момент нет доступных активных тарифов майнинга.';
    if (lang === 'es') return 'Actualmente no hay planes de minería activos disponibles.';
    return 'There are currently no active mining plans available.';
  }

  const count = activePlans.length;
  const countWord = formatCountWord(count, lang);

  let intro: string;
  if (lang === 'ru') {
    intro = count === 1
      ? 'AUREVIX предлагает один тариф со своей дневной доходностью и фиксированным выходом AVX в день.'
      : `AUREVIX предлагает ${countWord} ${ruPlanNoun(count)}, каждый со своей дневной доходностью и фиксированным выходом AVX в день.`;
  } else if (lang === 'es') {
    intro = count === 1
      ? 'AUREVIX ofrece un plan con una tasa de retorno diario y una producción fija de AVX por día.'
      : `AUREVIX ofrece ${countWord} planes, cada uno con una tasa de retorno diario y una producción fija de AVX por día.`;
  } else {
    intro = count === 1
      ? 'AUREVIX offers one plan with a daily return rate and a fixed AVX-per-day output.'
      : `AUREVIX offers ${countWord} plans, each with a daily return rate and a fixed AVX-per-day output.`;
  }

  const entries = activePlans.map((plan, index) => formatPlanEntry(plan, index, lang));
  return `${intro} ${entries.join(' ')}`;
}
