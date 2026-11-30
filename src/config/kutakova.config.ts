export type KutakovaHealthInsurer = 'Všeobecná zdravotná poisťovňa' | 'Dôvera' | 'Union' | 'Iná alebo neuvedená';
export type KutakovaLanguage = 'sk' | 'en';
export type KutakovaRequestCategory =
  | 'registration'
  | 'appointment'
  | 'prescription'
  | 'sick_leave'
  | 'certificate'
  | 'treatment'
  | 'message';
export type KutakovaRequestSubtype =
  | 'acute_exam'
  | 'preventive_exam'
  | 'occupational_exam'
  | 'preoperative_exam'
  | 'vaccination'
  | 'long_term_medication'
  | 'new_medication'
  | 'sick_leave_new'
  | 'sick_leave_extension'
  | 'sick_leave_end'
  | 'integrated_assessment'
  | 'spa_treatment'
  | 'drivers_license'
  | 'firearms_license'
  | 'health_card'
  | 'infusion'
  | 'injection';

export interface KutakovaBotConfig {
  id: string;
  clinic: {
    clinicId: string;
    displayName: string;
    doctorName: string;
    inboundTwilioNumber: string;
    timezone: string;
  };
  messages: {
    greeting: string;
    consent: string;
    declined: string;
    completion: string;
    technical: string;
    urgent: string;
  };
}

export const kutakovaBotConfig: KutakovaBotConfig = {
  id: 'mudr-kutakova-production',
  clinic: {
    clinicId: '158',
    displayName: 'Ambulancia všeobecného lekára pre dospelých',
    doctorName: 'MUDr. Kutáková',
    inboundTwilioNumber: '+420910924343',
    timezone: 'Europe/Bratislava',
  },
  messages: {
    greeting: 'Dobrý deň, dovolali ste sa do ambulancie všeobecnej lekárky pani doktorky Kutákovej. Telefonická asistentka PriXi vám pomôže zaznamenať požiadavku pre ambulanciu.',
    consent: 'Súhlasíte, aby sme zaznamenali údaje a požiadavku, ktoré nám teraz poviete, a aby vás ambulancia kontaktovala na telefónnom čísle, z ktorého voláte? Povedzte áno alebo stlačte jednotku. Ak nesúhlasíte, povedzte nie alebo stlačte dvojku.',
    declined: 'Rozumiem. Bez vášho súhlasu údaje nezaznamenáme. Keď budete chcieť pokračovať, zavolajte, prosím, znova. Dovidenia.',
    completion: 'Ďakujeme. Vašu požiadavku sme bezpečne zaznamenali. Ambulancia ju spracuje a v prípade potreby vás bude kontaktovať na telefónnom čísle, z ktorého voláte. Dovidenia.',
    technical: 'Momentálne sa nám nepodarilo vašu požiadavku bezpečne uložiť. Skúste, prosím, zavolať neskôr. Dovidenia.',
    urgent: 'Ak ide o náhly život ohrozujúci stav, výrazné ťažkosti s dýchaním, bolesť na hrudníku, bezvedomie alebo príznaky mozgovej príhody, volajte ihneď 155 alebo 112. Táto linka nenahrádza urgentnú zdravotnú pomoc.',
  },
};
