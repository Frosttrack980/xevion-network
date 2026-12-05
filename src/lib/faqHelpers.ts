import type { InvestmentPlan } from './supabase';
import type { LangCode } from './i18n';
import { getPlanName } from './planNames';
import { hourlyRateToDaily } from './planIcons';
import { sortPlansByHierarchy } from './planUpgradeHelpers';

const EN_COUNT_WORDS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const RU_COUNT_WORDS = ['один', 'два', 'три', 'четыре', 'пять', 'шесть', 'семь', 'восемь', 'девять', 'десять'];
const ES_COUNT_WORDS = ['uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez'];
const HI_COUNT_WORDS = ['एक', 'दो', 'तीन', 'चार', 'पाँच', 'छह', 'सात', 'आठ', 'नौ', 'दस'];
const ID_COUNT_WORDS = ['satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'delapan', 'sembilan', 'sepuluh'];
const PT_BR_COUNT_WORDS = ['um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez'];
const FR_COUNT_WORDS = ['un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix'];
const VI_COUNT_WORDS = ['một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín', 'mười'];
const DE_COUNT_WORDS = ['einen', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn'];
const UK_COUNT_WORDS = ['один', 'два', 'три', 'чотири', 'п’ять', 'шість', 'сім', 'вісім', 'дев’ять', 'десять'];
const TR_COUNT_WORDS = ['bir', 'iki', 'üç', 'dört', 'beş', 'altı', 'yedi', 'sekiz', 'dokuz', 'on'];
const BN_COUNT_WORDS = ['একটি', 'দুটি', 'তিনটি', 'চারটি', 'পাঁচটি', 'ছয়টি', 'সাতটি', 'আটটি', 'নয়টি', 'দশটি'];

const COUNT_WORDS: Record<LangCode, string[]> = {
  en: EN_COUNT_WORDS,
  ru: RU_COUNT_WORDS,
  es: ES_COUNT_WORDS,
  hi: HI_COUNT_WORDS,
  id: ID_COUNT_WORDS,
  'pt-BR': PT_BR_COUNT_WORDS,
  fr: FR_COUNT_WORDS,
  vi: VI_COUNT_WORDS,
  de: DE_COUNT_WORDS,
  uk: UK_COUNT_WORDS,
  tr: TR_COUNT_WORDS,
  bn: BN_COUNT_WORDS,
};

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

function ukPlanNoun(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return 'тариф';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return 'тарифи';
  return 'тарифів';
}

function formatCountWord(count: number, lang: LangCode): string {
  if (count >= 1 && count <= 10) {
    return COUNT_WORDS[lang][count - 1];
  }
  return formatNumber(count, 0, 0);
}

const DAILY_UNIT: Record<LangCode, string> = {
  en: 'AVX/day',
  ru: 'AVX/день',
  es: 'AVX/día',
  hi: 'AVX/दिन',
  id: 'AVX/hari',
  'pt-BR': 'AVX/dia',
  fr: 'AVX/jour',
  vi: 'AVX/ngày',
  de: 'AVX/Tag',
  uk: 'AVX/день',
  tr: 'AVX/gün',
  bn: 'AVX/দিন',
};

function formatPlanEntry(plan: InvestmentPlan, index: number, lang: LangCode): string {
  const name = getPlanName(plan.name, lang);
  const price = formatNumber(plan.price, 0, 6);
  const daily = formatNumber(hourlyRateToDaily(plan.mining_rate), 2, 6);
  const roi = formatNumber(plan.daily_roi, 0, 6);

  if (lang === 'en') {
    if (index === 0) {
      return `${name} costs ${price} TON and outputs ${daily} AVX/day at ${roi}%.`;
    }
    if (index === 1) {
      return `${name} costs ${price} TON, ${daily} AVX/day at ${roi}%.`;
    }
    return `${name} ${price} TON, ${daily} AVX/day at ${roi}%.`;
  }

  return `${name}: ${price} TON, ${daily} ${DAILY_UNIT[lang]}, ${roi}%.`;
}

const EMPTY_PLANS_MSG: Record<LangCode, string> = {
  en: 'There are currently no active mining plans available.',
  ru: 'В данный момент нет доступных активных тарифов майнинга.',
  es: 'Actualmente no hay planes de minería activos disponibles.',
  hi: 'वर्तमान में कोई सक्रिय माइनिंग प्लान उपलब्ध नहीं है।',
  id: 'Saat ini belum ada paket mining aktif yang tersedia.',
  'pt-BR': 'No momento não há planos de mineração ativos disponíveis.',
  fr: 'Aucun plan de minage actif n’est disponible pour le moment.',
  vi: 'Hiện tại không có gói đào nào đang hoạt động.',
  de: 'Derzeit sind keine aktiven Mining-Tarife verfügbar.',
  uk: 'Наразі немає доступних активних тарифів майнінгу.',
  tr: 'Şu anda aktif madencilik planı bulunmamaktadır.',
  bn: 'বর্তমানে কোনো সক্রিয় মাইনিং প্ল্যান উপলব্ধ নেই।',
};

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
    return EMPTY_PLANS_MSG[lang];
  }

  const count = activePlans.length;
  const countWord = formatCountWord(count, lang);

  let intro: string;
  switch (lang) {
    case 'ru':
      intro = count === 1
        ? 'AUREVIX предлагает один тариф со своей дневной доходностью и фиксированным выходом AVX в день.'
        : `AUREVIX предлагает ${countWord} ${ruPlanNoun(count)}, каждый со своей дневной доходностью и фиксированным выходом AVX в день.`;
      break;
    case 'es':
      intro = count === 1
        ? 'AUREVIX ofrece un plan con una tasa de retorno diario y una producción fija de AVX por día.'
        : `AUREVIX ofrece ${countWord} planes, cada uno con una tasa de retorno diario y una producción fija de AVX por día.`;
      break;
    case 'hi':
      intro = count === 1
        ? 'AUREVIX दैनिक रिटर्न दर और निश्चित प्रतिदिन AVX आउटपुट वाला एक प्लान प्रदान करता है।'
        : `AUREVIX ${countWord} प्लान प्रदान करता है, जिनमें प्रत्येक की अपनी दैनिक रिटर्न दर और निश्चित प्रतिदिन AVX आउटपुट होता है।`;
      break;
    case 'id':
      intro = count === 1
        ? 'AUREVIX menawarkan satu paket dengan tingkat imbal hasil harian dan hasil AVX per hari yang tetap.'
        : `AUREVIX menawarkan ${countWord} paket, masing-masing dengan tingkat imbal hasil harian dan hasil AVX per hari yang tetap.`;
      break;
    case 'pt-BR':
      intro = count === 1
        ? 'A AUREVIX oferece um plano com taxa de retorno diária e produção fixa de AVX por dia.'
        : `A AUREVIX oferece ${countWord} planos, cada um com sua taxa de retorno diária e produção fixa de AVX por dia.`;
      break;
    case 'fr':
      intro = count === 1
        ? 'AUREVIX propose un plan avec un taux de rendement quotidien et une production fixe d’AVX par jour.'
        : `AUREVIX propose ${countWord} plans, chacun avec un taux de rendement quotidien et une production fixe d’AVX par jour.`;
      break;
    case 'vi':
      intro = count === 1
        ? 'AUREVIX cung cấp một gói với tỷ lệ hoàn vốn hằng ngày và sản lượng AVX cố định mỗi ngày.'
        : `AUREVIX cung cấp ${countWord} gói, mỗi gói có tỷ lệ hoàn vốn hằng ngày và sản lượng AVX cố định mỗi ngày.`;
      break;
    case 'de':
      intro = count === 1
        ? 'AUREVIX bietet einen Tarif mit fester täglicher Rendite und fester AVX-Tagesleistung.'
        : `AUREVIX bietet ${countWord} Tarife, jeweils mit eigener täglicher Rendite und fester AVX-Tagesleistung.`;
      break;
    case 'uk':
      intro = count === 1
        ? 'AUREVIX пропонує один тариф зі своєю денною дохідністю та фіксованим видобутком AVX на день.'
        : `AUREVIX пропонує ${countWord} ${ukPlanNoun(count)}, кожен зі своєю денною дохідністю та фіксованим видобутком AVX на день.`;
      break;
    case 'tr':
      intro = count === 1
        ? 'AUREVIX, günlük getiri oranına ve sabit günlük AVX üretimine sahip bir plan sunar.'
        : `AUREVIX, her biri günlük getiri oranına ve sabit günlük AVX üretimine sahip ${countWord} plan sunar.`;
      break;
    case 'bn':
      intro = count === 1
        ? 'AUREVIX দৈনিক রিটার্ন রেট এবং নির্দিষ্ট দৈনিক AVX উৎপাদনসহ একটি প্ল্যান অফার করে।'
        : `AUREVIX ${countWord} প্ল্যান অফার করে, প্রতিটিতে দৈনিক রিটার্ন রেট এবং নির্দিষ্ট দৈনিক AVX উৎপাদন রয়েছে।`;
      break;
    default:
      intro = count === 1
        ? 'AUREVIX offers one plan with a daily return rate and a fixed AVX-per-day output.'
        : `AUREVIX offers ${countWord} plans, each with a daily return rate and a fixed AVX-per-day output.`;
      break;
  }

  const entries = activePlans.map((plan, index) => formatPlanEntry(plan, index, lang));
  return `${intro} ${entries.join(' ')}`;
}
