import type { LangCode } from '@/lib/i18n';

const planNames: Record<LangCode, Record<string, string>> = {
  en: {
    'Free Plan': 'Free Plan', Starter: 'Starter', Bronze: 'Bronze', Silver: 'Silver', Gold: 'Gold',
    Platinum: 'Platinum', Diamond: 'Diamond', Emerald: 'Emerald', Ruby: 'Ruby', Whale: 'Whale',
  },
  ru: {
    'Free Plan': 'Бесплатный тариф', Starter: 'Starter', Bronze: 'Bronze', Silver: 'Silver', Gold: 'Gold',
    Platinum: 'Platinum', Diamond: 'Diamond', Emerald: 'Emerald', Ruby: 'Ruby', Whale: 'Whale',
  },
  ar: {
    'Free Plan': 'الخطة المجانية', Starter: 'Starter', Bronze: 'Bronze', Silver: 'Silver', Gold: 'Gold',
    Platinum: 'Platinum', Diamond: 'Diamond', Emerald: 'Emerald', Ruby: 'Ruby', Whale: 'Whale',
  },
  es: {
    'Free Plan': 'Plan Gratis', Starter: 'Starter', Bronze: 'Bronze', Silver: 'Silver', Gold: 'Gold',
    Platinum: 'Platinum', Diamond: 'Diamond', Emerald: 'Emerald', Ruby: 'Ruby', Whale: 'Whale',
  },
};

export function getPlanName(name: string, lang: LangCode): string {
  return planNames[lang][name] ?? name;
}
