import { DateTime } from 'luxon';
import { DentbodyIntent } from '../config/dentbody.config';
import { DentbodyAudioKey } from '../config/dentbody-audio.config';

export type DentbodySpokenResponse = {
  text: string;
  audioKeys: DentbodyAudioKey[];
};

export function normalizeDentbodySpeech(value: string): string {
  return value
    .toLocaleLowerCase('sk-SK')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isDentbodyFinish(value: string): boolean {
  const text = normalizeDentbodySpeech(value);
  if (/^(nie dakujem|nic|dakujem|dakujem dovidenia|(nie )?(dakujem )?(to je vsetko|to bude vsetko|uz nic|nic viac|nic dalsie|dovidenia|staci)( dakujem)?)$/.test(text)) {
    return true;
  }
  return /^(nie )?(uz )?nepotrebujem (uz )?nic( viac| dalsie)?( dakujem)?$/.test(text)
    || /^(nie )?(uz )?nic( viac| dalsie)? nepotrebujem( dakujem)?$/.test(text)
    || /^(nie )?(uz )?netreba mi (uz )?nic( viac| dalsie)?( dakujem)?$/.test(text);
}

/**
 * A short negative is an unambiguous answer only after the bot has asked
 * whether it can help with anything else. A recognized FAQ question always
 * wins, so e.g. "Nie, ale kedy máte otvorené?" continues the conversation.
 */
export function shouldEndDentbodyConversation(
  value: string,
  awaitingFollowUp: boolean,
  hasRecognizedIntent: boolean
): boolean {
  if (isDentbodyFinish(value)) return true;
  if (!awaitingFollowUp || hasRecognizedIntent) return false;

  const text = normalizeDentbodySpeech(value);
  if (!text) return false;

  const closingWords = new Set([
    'nie', 'uz', 'dakujem', 'pekne', 'velmi', 'vdaka', 'diky', 'dovidenia',
    'to', 'je', 'bude', 'bolo', 'vsetko', 'nic', 'viac', 'dalsie', 'netreba',
    'staci', 'prosim',
  ]);
  const words = text.split(' ');
  const signalsContinuation = /\b(ale|este|mam|chcem|potrebujem|mozem|otazk\p{L}*)\b/u.test(text);
  if (signalsContinuation) return false;

  if (words.some(word => ['dakujem', 'vdaka', 'diky', 'dovidenia'].includes(word))) {
    return true;
  }

  const containsClosingSignal = words.some(word =>
    ['nie', 'dakujem', 'vdaka', 'diky', 'dovidenia', 'vsetko', 'nic', 'netreba', 'staci'].includes(word)
  );

  return containsClosingSignal && words.every(word => closingWords.has(word));
}

export function isDentbodyContinue(value: string): boolean {
  const text = normalizeDentbodySpeech(value);
  return /^(ano|hej|prosim)(\s|$)/.test(text) && text.split(' ').length <= 2;
}

export function isDentbodyHumanRequest(value: string): boolean {
  const text = normalizeDentbodySpeech(value);
  if (/^(6|sest|sestka)$/.test(text)) return true;

  if (/(nechcem|netreba).*(spoj|prepoj|prepni|clovek|pracovnik|operator|recepci|sestr|personal)/.test(text)) {
    return false;
  }

  // The text is already normalized to lowercase ASCII. Matching word stems is
  // intentionally more tolerant here because speech recognition commonly
  // returns different Slovak inflections (for example "spojte" or "človekom").
  const mentionsPerson = /(clovek|pracovnik|operator|recepci|sestr|personal|niek|ziv(?:u|ou)? osob)/.test(text);
  const requestsContact = /(spoj|prepoj|prepni|hovor|rozprava|kontakt|chcem|potrebujem|dajte|moz)/.test(text);
  const requestsClinicTransfer = /(spoj|prepoj|prepni).*(ambulanci|pracovisk)/.test(text);
  return (mentionsPerson && requestsContact) || requestsClinicTransfer;
}

export function parseDentbodyIntents(value: string): DentbodyIntent[] {
  const text = normalizeDentbodySpeech(value);
  const intents: DentbodyIntent[] = [];
  const add = (intent: DentbodyIntent, pattern: RegExp) => {
    if (pattern.test(text) && !intents.includes(intent)) intents.push(intent);
  };

  const digitMap: Record<string, DentbodyIntent[]> = {
    '1': ['office_hours'],
    '2': ['appointment', 'referral'],
    '3': ['dental_images', 'general_images', 'radiology_report'],
    '4': ['address', 'contact'],
    '5': ['payment'],
  };
  if (digitMap[text]) return digitMap[text];

  add('retrospective_image', /(spatne|stara|starsia|znova|dodatocne|neskor).*\b(snim|rtg|r[eo]ntgen)|\b(snim|rtg|r[eo]ntgen).*\b(spatne|stara|starsia|znova|dodatocne|neskor)/);
  add('office_hours', /(ordin\p{L}*|otvar\p{L}*|otvor\p{L}*|kedy.*(ordin|otvor|zatvar|konc)|dokedy|do kedy|do kolkej|od kedy|od kolkej|pracovn.*hodin|obedn.*prest|vikend|zajtra)/u);
  add('appointment', /(objedna|rezerv|termin|na pockanie|bez objednania|treba sa hlasit)/);
  add('referral', /(ziadank|vymenn|listok od lekar|papier od lekar|odporuc|bez listka|bez papier)/);
  add('floor', /(poschod|podlazi)/);
  const mentionsEmail = /\b(email\p{L}*|e mail\p{L}*|mail\p{L}*)\b/u.test(text);
  const asksToRepeat = /\b(zopak\p{L}*|opak\p{L}*|znovu|znova)\b/u.test(text) || /\beste raz\b/.test(text);
  if (mentionsEmail && asksToRepeat) intents.push('email_repeat');
  const asksWhere = /\bkde\b/.test(text);
  const hasLocationSubject = /\b(ambulanc\p{L}*|pracovisk\p{L}*|rtg|rontgen\p{L}*|ste)\b/u.test(text);
  const hasLocationVerb = /\b(nachadz\p{L}*|sidl\p{L}*)\b/u.test(text);
  const hasSearchVerb = /\b(najd\p{L}*|hladat)\b/u.test(text);
  const refersToClinic = hasLocationSubject || /\b(vas|vy)\b/.test(text);
  const asksForDirections = (
    /\bkam\b/.test(text) && /\b(ist|prist)\b/.test(text)
  ) || (
    /\bako\b/.test(text)
    && /\b(dostat|dostanem)\b/.test(text)
    && /\b(tam|vam|vas)\b/.test(text)
  );
  const asksForAddress = !mentionsEmail && (/\badres\p{L}*\b/u.test(text)
    || (asksWhere && (hasLocationSubject || hasLocationVerb || (hasSearchVerb && refersToClinic)))
    || (hasLocationSubject && hasLocationVerb)
    || asksForDirections
    || /(fedinov|petrzalk|zdravotn.*stredisk)/.test(text));
  if (asksForAddress) intents.push('address');
  add('patients', /(diet|deti|dosp|imobil|vozick|pacientov prijimate|pre koho)/);
  add('payment', /(plat|kart|hotovost|cash|terminal|zmluv|poistovn|preplac)/);
  add('certificate', /(potvrden|priepust|zamestnavatel|uhrada.*vysetren|doklad)/);
  add('radiology_report', /(popis|radiolog|nale[zž]|vysled|12.*24|dvanast.*dvadsatstyri)/);
  add('dental_images', /(zubn|opan|opg|panoram).*\b(snim|rtg|r[eo]ntgen|fotopapier|email|mail|cede|cd)|\b(snim|rtg|r[eo]ntgen).*\b(zubn|opan|opg|panoram)/);
  add('general_images', /(vseobecn|pluc|hrudnik|kost|koncatin).*\b(snim|rtg|r[eo]ntgen|cede|cd)|\b(snim|rtg|r[eo]ntgen).*\b(vseobecn|pluc|hrudnik|kost|koncatin)/);
  add('pricing', /(cena|cennik|kolko (to|stoji|zaplatim)|poplatok|euro)/);
  add('contact', /(kontakt|web|strank|dentbodyxray|aky.*(email|e mail|mail)|kde.*(email|e mail|mail)|(email|e mail|mail)\p{L}*.*adres)/u);
  add('medical_advice', /(aky|aku|ake|ktory|ktoru|ktore).*\b(rtg|r[eo]ntgen|snim|vysetren)|diagnoz|je to vhodne|mozem ist na (rtg|r[eo]ntgen)|potrebujem (rtg|r[eo]ntgen)/);

  if (intents.includes('floor')) {
    return intents.filter(intent => intent !== 'address');
  }

  if (intents.includes('retrospective_image')) {
    return intents.filter(intent => !['dental_images', 'general_images', 'contact', 'medical_advice'].includes(intent));
  }

  if (intents.includes('email_repeat')) {
    return intents.filter(intent => !['address', 'contact'].includes(intent));
  }

  const asksAboutDelivery = /(email|mail|poslat|zaslat|dostat|vydat|vyhotov|cd|cede|fotopapier)/.test(text);
  if (intents.includes('medical_advice') && !asksAboutDelivery) {
    return intents.filter(intent => intent !== 'dental_images' && intent !== 'general_images');
  }

  // Generic questions about delivery without a stated modality are answered
  // conservatively with both approved image-delivery rules.
  if (
    intents.length === 0
    && (
      (/(snim|rtg|r[eo]ntgen)/.test(text) && /(email|mail|poslat|dostat|vydat|vyhotov|cd|cede|fotopapier)/.test(text))
      || /(poslat|zaslat|dostat|vydat).*(email|mail|cd|cede|fotopapier)/.test(text)
      || /(cd|cede|fotopapier)/.test(text)
    )
  ) {
    intents.push('dental_images', 'general_images');
  }

  // Payment and pricing now share one approved answer and one recording.
  // Keep only one intent so a combined question never plays it twice.
  if (intents.includes('payment') && intents.includes('pricing')) {
    return intents.filter(intent => intent !== 'pricing');
  }

  return intents;
}

const weekdayLabels = [
  '',
  'pondelok',
  'utorok',
  'stredu',
  'štvrtok',
  'piatok',
  'sobotu',
  'nedeľu',
];

type Interval = { start: number; end: number; startLabel: string; endLabel: string };

function intervalsForWeekday(weekday: number): Interval[] {
  if (weekday === 1) {
    return [
      { start: 450, end: 750, startLabel: '7:30', endLabel: '12:30' },
      { start: 780, end: 990, startLabel: '13:00', endLabel: '16:30' },
    ];
  }
  if (weekday >= 2 && weekday <= 4) {
    return [
      { start: 450, end: 750, startLabel: '7:30', endLabel: '12:30' },
      { start: 780, end: 900, startLabel: '13:00', endLabel: '15:00' },
    ];
  }
  if (weekday === 5) return [{ start: 450, end: 780, startLabel: '7:30', endLabel: '13:00' }];
  return [];
}

function spokenTime(label: string): string {
  const values: Record<string, string> = {
    '7:30': 'siedmej tridsať',
    '12:30': 'dvanástej tridsať',
    '13:00': 'trinástej',
    '15:00': 'pätnástej',
    '16:30': 'šestnástej tridsať',
  };
  return values[label] || label;
}

function requestedWeekday(text: string): number | undefined {
  const patterns: Array<[number, RegExp]> = [
    [1, /pondel/],
    [2, /utor/],
    [3, /stred/],
    [4, /stvrt/],
    [5, /piat/],
    [6, /sobot/],
    [7, /nedel/],
  ];
  return patterns.find(([, pattern]) => pattern.test(text))?.[0];
}

function scheduleForDay(weekday: number): DentbodySpokenResponse {
  const audioKeys: DentbodyAudioKey[] = [
    'hoursFullWeek',
    'hoursMonday',
    'hoursTuesday',
    'hoursWednesday',
    'hoursThursday',
    'hoursFriday',
    'hoursSaturday',
    'hoursSunday',
  ];

  if (weekday === 1) {
    return {
      text: 'V pondelok vyšetrujeme od siedmej tridsať do dvanástej tridsať a od trinástej do šestnástej tridsať.',
      audioKeys: [audioKeys[weekday]],
    };
  }
  if (weekday >= 2 && weekday <= 4) {
    return {
      text: `V ${weekdayLabels[weekday]} vyšetrujeme od siedmej tridsať do dvanástej tridsať a od trinástej do pätnástej.`,
      audioKeys: [audioKeys[weekday]],
    };
  }
  if (weekday === 5) {
    return {
      text: 'V piatok vyšetrujeme od siedmej tridsať do trinástej bez obednej prestávky.',
      audioKeys: [audioKeys[weekday]],
    };
  }
  return {
    text: `V ${weekdayLabels[weekday]} máme zatvorené.`,
    audioKeys: [audioKeys[weekday]],
  };
}

export function dentbodyOfficeHoursResponse(
  originalQuestion: string,
  now: DateTime = DateTime.now().setZone('Europe/Bratislava')
): DentbodySpokenResponse {
  const text = normalizeDentbodySpeech(originalQuestion);
  const weekday = requestedWeekday(text);
  if (weekday !== undefined) return scheduleForDay(weekday);
  if (/vikend/.test(text)) {
    return { text: 'V sobotu a v nedeľu máme zatvorené.', audioKeys: ['hoursWeekend'] };
  }
  if (/zajtra/.test(text)) return scheduleForDay(now.plus({ days: 1 }).weekday);

  const asksForTodaySchedule = /\bdnes\b/.test(text)
    && !/(dokedy|do kedy|do kolkej|teraz|aktualne|momentalne)/.test(text)
    && /(ako.*(ordin|otvor)|ordinac.*hodin|otvarac.*hodin|od kedy|od kolkej)/.test(text);
  if (asksForTodaySchedule) return scheduleForDay(now.weekday);

  const asksAboutToday = /(dnes|teraz|aktualne|momentalne|dokedy|do kedy|do kolkej|kedy.*(zatvar|konc))/.test(text);
  if (!asksAboutToday) {
    return {
      text: 'Ordinačné hodiny sú v pondelok od siedmej tridsať do dvanástej tridsať a od trinástej do šestnástej tridsať. V utorok, stredu a štvrtok od siedmej tridsať do dvanástej tridsať a od trinástej do pätnástej. V piatok od siedmej tridsať do trinástej.',
      audioKeys: ['hoursFullWeek'],
    };
  }

  const intervals = intervalsForWeekday(now.weekday);
  if (intervals.length === 0) {
    return {
      text: `Dnes, v ${weekdayLabels[now.weekday]}, máme zatvorené.`,
      audioKeys: [now.weekday === 6 ? 'todaySaturdayClosed' : 'todaySundayClosed'],
    };
  }

  const minute = now.hour * 60 + now.minute;
  const active = intervals.find(interval => minute >= interval.start && minute < interval.end);
  if (active) {
    const next = intervals.find(interval => interval.start > active.end);
    if (next) {
      return {
        text: `Momentálne vyšetrujeme do ${spokenTime(active.endLabel)}. Po obednej prestávke pokračujeme od ${spokenTime(next.startLabel)} do ${spokenTime(next.endLabel)}.`,
        audioKeys: [now.weekday === 1 ? 'openMondayMorning' : 'openTuesdayThursdayMorning'],
      };
    }
    return {
      text: `Momentálne vyšetrujeme do ${spokenTime(active.endLabel)}.`,
      audioKeys: [
        now.weekday === 1
          ? 'openMondayAfternoon'
          : now.weekday === 5
            ? 'openFriday'
            : 'openTuesdayThursdayAfternoon',
      ],
    };
  }

  const next = intervals.find(interval => minute < interval.start);
  if (next) {
    if (minute >= intervals[0].end) {
      return {
        text: `Momentálne je obedná prestávka. Znovu vyšetrujeme od ${spokenTime(next.startLabel)} do ${spokenTime(next.endLabel)}.`,
        audioKeys: [now.weekday === 1 ? 'lunchMonday' : 'lunchTuesdayThursday'],
      };
    }
    return { text: `Dnes otvárame o ${spokenTime(next.startLabel)}.`, audioKeys: ['opensToday'] };
  }
  return { text: 'Dnes už máme zatvorené.', audioKeys: ['closedToday'] };
}

export function dentbodyOfficeHoursAnswer(
  originalQuestion: string,
  now?: DateTime
): string {
  return dentbodyOfficeHoursResponse(originalQuestion, now).text;
}

const answers: Record<Exclude<DentbodyIntent, 'office_hours'>, string> = {
  appointment: 'Na zubné ani všeobecné RTG vyšetrenie sa neobjednáva. Pacientov vyšetrujeme na počkanie počas ordinačných hodín.',
  address: 'Obe RTG ambulancie sa nachádzajú na prvom poschodí Zdravotného strediska FEDINOVA na Fedinovej 9 v Bratislave, v Petržalke.',
  floor: 'RTG ambulancie nájdete na prvom poschodí Zdravotného strediska FEDINOVA na Fedinovej 9 v Bratislave, v Petržalke.',
  referral: 'Prijímame pacientov aj bez žiadanky alebo výmenného lístka.',
  patients: 'Vyšetrujeme deti, dospelých aj imobilných pacientov.',
  payment: 'Zatiaľ sme nezmluvné röntgenové ambulancie. Vyšetrujeme na priamu platbu, v hotovosti alebo kartou. Cenník röntgenových výkonov nájdete na našej webovej stránke alebo v čakárni.',
  dental_images: 'Zubné RTG snímky vyhotovujeme na cédečko, fotopapier alebo ich bezplatne posielame e-mailom pacientovi či lekárovi.',
  general_images: 'Snímky zo všeobecného RTG vyhotovujeme iba na cédečko.',
  radiology_report: 'K všeobecnému RTG vyšetreniu poskytujeme popis snímky od rádiológa najneskôr do dvanástich až dvadsiatich štyroch hodín. Bezplatne ho môžeme poslať e-mailom pacientovi alebo lekárovi.',
  certificate: 'Na žiadosť pacienta bezplatne vystavujeme priepustku alebo potvrdenie o úhrade RTG vyšetrenia pre zahraničného zamestnávateľa.',
  retrospective_image: 'Ak potrebujete snímku poslať spätne, napíšte na e-mail ambulancia bodka er té gé zavináč dentbodyxray bodka es ká. Uveďte meno, priezvisko a rodné číslo pacienta. Tieto údaje mi prosím nehovorte telefonicky.',
  contact: 'Webová stránka je vé vé vé bodka dentbodyxray bodka es ká. E-mail je ambulancia bodka er té gé zavináč dentbodyxray bodka es ká.',
  email_repeat: 'E-mail je ambulancia bodka er té gé zavináč dentbodyxray bodka es ká.',
  pricing: 'Zatiaľ sme nezmluvné röntgenové ambulancie. Vyšetrujeme na priamu platbu, v hotovosti alebo kartou. Cenník röntgenových výkonov nájdete na našej webovej stránke alebo v čakárni.',
  medical_advice: 'Neviem určiť, ktorý typ RTG vyšetrenia potrebujete. Overte si to prosím u svojho ošetrujúceho lekára.',
};

const answerAudioKeys: Record<Exclude<DentbodyIntent, 'office_hours'>, DentbodyAudioKey> = {
  appointment: 'appointment',
  address: 'address',
  floor: 'floor',
  referral: 'referral',
  patients: 'patients',
  payment: 'paymentPricing',
  dental_images: 'dentalImages',
  general_images: 'generalImages',
  radiology_report: 'radiologyReport',
  certificate: 'certificate',
  retrospective_image: 'retrospectiveImage',
  contact: 'contact',
  email_repeat: 'emailRepeat',
  pricing: 'paymentPricing',
  medical_advice: 'medicalAdvice',
};

export function buildDentbodyResponse(
  intents: DentbodyIntent[],
  originalQuestion: string,
  now?: DateTime
): DentbodySpokenResponse {
  const unique = [...new Set(intents)].slice(0, 3);
  const responses = unique.map(intent => intent === 'office_hours'
    ? dentbodyOfficeHoursResponse(originalQuestion, now)
    : { text: answers[intent], audioKeys: [answerAudioKeys[intent]] });

  return {
    text: responses.map(response => response.text).join(' '),
    audioKeys: responses.flatMap(response => response.audioKeys),
  };
}

export function buildDentbodyAnswer(
  intents: DentbodyIntent[],
  originalQuestion: string,
  now?: DateTime
): string {
  return buildDentbodyResponse(intents, originalQuestion, now).text;
}
