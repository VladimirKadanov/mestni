import type { Notice } from './email.js';

/**
 * Why a review was hidden. Each code names the review rules of the terms of
 * use (section 3 of site/src/<lang>/terms.md) that it applies; keep the rule
 * numbers in step with that text.
 */
export const HIDE_REASONS = [
  'fake',
  'conflict_of_interest',
  'paid',
  'offensive',
  'personal_data',
  'spam',
  'photo',
  'illegal',
] as const;
export type HideReason = (typeof HIDE_REASONS)[number];

type Locale = 'bg' | 'en';

const RULES: Record<HideReason, { rules: Record<Locale, string>; bg: string; en: string }> = {
  fake: {
    rules: { bg: 'правила 1 и 2', en: 'rules 1 and 2' },
    bg: 'ревюто не описва ваше лично посещение или не отразява честно преживяването ви',
    en: 'the review does not describe your own visit or is not an honest account of it',
  },
  conflict_of_interest: {
    rules: { bg: 'правило 3', en: 'rule 3' },
    bg: 'свързани сте със заведението (конфликт на интереси)',
    en: 'you are connected to the venue (conflict of interest)',
  },
  paid: {
    rules: { bg: 'правила 3 и 4', en: 'rules 3 and 4' },
    bg: 'ревюто е платено, поръчано или срещу облага',
    en: 'the review was paid for, commissioned or given in return for a benefit',
  },
  offensive: {
    rules: { bg: 'правило 5', en: 'rule 5' },
    bg: 'ревюто съдържа обиди, заплахи, език на омразата, тормоз или неприлично съдържание',
    en: 'the review contains insults, threats, hate speech, harassment or obscene content',
  },
  personal_data: {
    rules: { bg: 'правило 6', en: 'rule 6' },
    bg: 'ревюто съдържа лични данни на други хора',
    en: "the review contains other people's personal data",
  },
  spam: {
    rules: { bg: 'правило 7', en: 'rule 7' },
    bg: 'ревюто съдържа реклама, спам или съдържание, несвързано със заведението',
    en: 'the review contains advertising, spam or content unrelated to the venue',
  },
  photo: {
    rules: { bg: 'правило 8', en: 'rule 8' },
    bg: 'снимка към ревюто не е направена от вас',
    en: 'a photo with the review was not taken by you',
  },
  illegal: {
    rules: { bg: 'правило 9', en: 'rule 9' },
    bg: 'ревюто нарушава закона или чужди права',
    en: "the review breaks the law or infringes other people's rights",
  },
};

export interface NoticeContext {
  locale: Locale;
  displayName: string | null;
  venueName: string;
  visitedOn: string;
  explanation: string;
  /** Whether a user report led to the review being looked at. */
  reported: boolean;
  contactEmail: string;
  legalBaseUrl: string;
}

const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** 'YYYY-MM-DD' as '3.11.2026 г.' (Bulgarian) or '3 November 2026' (English). */
export function formatVisitDate(date: string, locale: Locale): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return locale === 'en' ? `${d} ${MONTHS_EN[m - 1]} ${y}` : `${d}.${m}.${y} г.`;
}

const termsUrl = (base: string, locale: Locale) => `${base}/${locale === 'en' ? 'en/' : ''}terms/`;

/** The statement of reasons sent to the author when their review is hidden (DSA Art. 17). */
export function hiddenNotice(reason: HideReason, c: NoticeContext): Notice {
  const rule = RULES[reason];
  const terms = termsUrl(c.legalBaseUrl, c.locale);
  if (c.locale === 'en') {
    return {
      subject: `Your review of ${c.venueName} has been hidden`,
      text: [
        `Hello${c.displayName ? ` ${c.displayName}` : ''},`,
        `We have hidden your review of ${c.venueName} (visit on ${formatVisitDate(c.visitedOn, 'en')}). Other users no longer see it and it no longer counts toward the venue's score. You can still see it in your profile.`,
        `Reason: ${rule.en}. This breaks the review rules in our terms of use (section 3, ${rule.rules.en}): ${terms}`,
        `What we found: ${c.explanation}`,
        `${c.reported ? 'We looked at the review after a report from another user. ' : ''}The decision was made by a person on our team, not by automated tools.`,
        `If you disagree, reply to this email or write to ${c.contactEmail} within 6 months and we will review the decision again. You can also turn to a certified out-of-court dispute settlement body under Article 21 of the EU Digital Services Act, or to a court.`,
        'Mestni',
      ].join('\n\n'),
    };
  }
  return {
    subject: `Ревюто ви за ${c.venueName} е скрито`,
    text: [
      `Здравейте${c.displayName ? `, ${c.displayName}` : ''},`,
      `Скрихме ревюто ви за ${c.venueName} (посещение на ${formatVisitDate(c.visitedOn, 'bg')}). Другите потребители вече не го виждат и то не се отчита в оценката на заведението. Вие все още го виждате в профила си.`,
      `Причина: ${rule.bg}. Това нарушава правилата за ревюта в условията за ползване (раздел 3, ${rule.rules.bg}): ${terms}`,
      `Какво установихме: ${c.explanation}`,
      `${c.reported ? 'Прегледахме ревюто след сигнал от друг потребител. ' : ''}Решението е взето от човек от нашия екип, а не от автоматизирани средства.`,
      `Ако не сте съгласни, отговорете на този имейл или пишете на ${c.contactEmail} в срок от 6 месеца и ще преразгледаме решението. Можете да се обърнете и към сертифициран орган за извънсъдебно решаване на спорове по чл. 21 от Акта за цифровите услуги на ЕС или към съда.`,
      'Местни',
    ].join('\n\n'),
  };
}

/** Sent when a hidden review is published again, e.g. after the author objected. */
export function restoredNotice(c: Omit<NoticeContext, 'reported'>): Notice {
  if (c.locale === 'en') {
    return {
      subject: `Your review of ${c.venueName} is visible again`,
      text: [
        `Hello${c.displayName ? ` ${c.displayName}` : ''},`,
        `We have reviewed our decision: your review of ${c.venueName} (visit on ${formatVisitDate(c.visitedOn, 'en')}) is visible to everyone again and counts toward the venue's score.`,
        c.explanation,
        'Mestni',
      ].join('\n\n'),
    };
  }
  return {
    subject: `Ревюто ви за ${c.venueName} отново се вижда`,
    text: [
      `Здравейте${c.displayName ? `, ${c.displayName}` : ''},`,
      `Преразгледахме решението си: ревюто ви за ${c.venueName} (посещение на ${formatVisitDate(c.visitedOn, 'bg')}) отново се вижда от всички и се отчита в оценката на заведението.`,
      c.explanation,
      'Местни',
    ].join('\n\n'),
  };
}
