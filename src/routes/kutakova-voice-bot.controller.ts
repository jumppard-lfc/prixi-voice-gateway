import { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { DateTime } from 'luxon';
import twilio from 'twilio';
import {
  kutakovaBotConfig, KutakovaLanguage, KutakovaRequestCategory, KutakovaRequestSubtype,
} from '../config/kutakova.config';
import {
  isKutakovaUrgent, normalizeKutakovaDateOfBirth, parseKutakovaHealthInsurer,
  parseKutakovaLanguage, parseKutakovaRequestCategory, parseKutakovaRequestSubtype, parseKutakovaYesNo,
} from '../services/kutakova-nlu.service';
import { KutakovaDetailQuestion, KutakovaSession, kutakovaSessionService } from '../services/kutakova-session.service';
import { EdsPatientRequestEvent, neurocentrumEdsService } from '../services/neurocentrum-eds.service';
import { prixiService } from '../services/prixi.service';
import { prixiVoiceSmsService } from '../services/prixi-voice-sms.service';
import { ClinicConfig } from '../types';

const VoiceResponse = twilio.twiml.VoiceResponse;
const sayOptions: Record<KutakovaLanguage, Record<string, any>> = {
  sk: { language: 'sk-SK', voice: 'Google.sk-SK-Wavenet-B' },
  en: { language: 'en-US', voice: 'Google.en-US-Wavenet-F' },
};

const attachmentSms: Record<KutakovaLanguage, string> = {
  sk: 'MUDr. Kutakova: Lekarsku spravu prilozte cez PriXi: https://prixi.sk/ordinacia/196/bot?fontSize=16&locale=sk&parent_url=https%3A%2F%2Fkafit.sk%2F',
  en: 'MUDr. Kutakova: Attach your medical report in PriXi: https://prixi.sk/ordinacia/196/bot?fontSize=16&locale=en&parent_url=https%3A%2F%2Fkafit.sk%2F',
};

const requestConfirmationSms: Record<KutakovaLanguage, string> = {
  sk: 'MUDr. Kutakova: Vasa telefonicka poziadavka bola prijata. Ambulancia ju spracuje a v pripade potreby vas bude kontaktovat. PriXi',
  en: 'MUDr. Kutakova: Your telephone request was received. The practice will process it and contact you if necessary. PriXi',
};

const categoryLabels: Record<KutakovaRequestCategory, Record<KutakovaLanguage, string>> = {
  registration: { sk: 'Registrácia nového pacienta', en: 'New patient registration' },
  appointment: { sk: 'Objednanie na vyšetrenie', en: 'Appointment request' },
  prescription: { sk: 'Recept', en: 'Prescription' },
  sick_leave: { sk: 'PN', en: 'Sick leave' },
  certificate: { sk: 'Potvrdenie, posudok alebo žiadosť', en: 'Certificate, assessment or application' },
  treatment: { sk: 'Injekcia alebo infúzia', en: 'Injection or infusion' },
  message: { sk: 'Napíšte nám', en: 'General message' },
};

const subtypeLabels: Record<KutakovaRequestSubtype, Record<KutakovaLanguage, string>> = {
  acute_exam: { sk: 'Akútne vyšetrenie', en: 'Acute examination' },
  preventive_exam: { sk: 'Preventívna prehliadka', en: 'Preventive examination' },
  occupational_exam: { sk: 'Prehliadka vo vzťahu k práci', en: 'Occupational health examination' },
  preoperative_exam: { sk: 'Predoperačné vyšetrenie', en: 'Preoperative examination' },
  vaccination: { sk: 'Očkovanie', en: 'Vaccination' },
  long_term_medication: { sk: 'Recept na dlhodobo užívaný liek', en: 'Regular medication prescription' },
  new_medication: { sk: 'Recept na nový liek', en: 'New medication prescription' },
  sick_leave_new: { sk: 'Nová PN', en: 'New sick leave' },
  sick_leave_extension: { sk: 'Predĺženie PN', en: 'Sick leave extension' },
  sick_leave_end: { sk: 'Ukončenie PN', en: 'End of sick leave' },
  integrated_assessment: { sk: 'Integrovaný posudok', en: 'Integrated assessment' },
  spa_treatment: { sk: 'Žiadosť na kúpeľnú liečbu', en: 'Spa treatment application' },
  drivers_license: { sk: 'Potvrdenie na vodičský preukaz', en: 'Driving licence certificate' },
  firearms_license: { sk: 'Potvrdenie na zbrojný preukaz', en: 'Firearms licence certificate' },
  health_card: { sk: 'Zdravotný preukaz', en: 'Health card' },
  infusion: { sk: 'Infúzia', en: 'Infusion' },
  injection: { sk: 'Injekcia', en: 'Injection' },
};

const subtypeCategories = new Set<KutakovaRequestCategory>(['appointment', 'prescription', 'sick_leave', 'certificate', 'treatment']);
const attachmentSubtypes = new Set<KutakovaRequestSubtype>([
  'preoperative_exam', 'sick_leave_new', 'sick_leave_extension', 'integrated_assessment', 'spa_treatment',
]);

type KutakovaDirectRequestCategory = Extract<KutakovaRequestCategory, 'registration' | 'message'>;
type KutakovaEdsRequestType = KutakovaDirectRequestCategory | KutakovaRequestSubtype;

const copy = {
  sk: {
    languagePrompt: 'Dobrý deň. Pre slovenčinu povedzte slovensky alebo stlačte jednotku.',
    languageRetry: 'Jazyk sa mi nepodarilo rozpoznať. Pre slovenčinu stlačte jednotku.',
    greeting: kutakovaBotConfig.messages.greeting,
    outsideHours: 'Momentálne sme mimo ordinačných hodín. Vašu požiadavku môžete zaznamenať rovnako ako počas ordinačných hodín. Ambulancia ju spracuje po návrate personálu.',
    consent: kutakovaBotConfig.messages.consent, declined: kutakovaBotConfig.messages.declined,
    category: 'Stručne povedzte, s čím vám môžeme pomôcť. Môžete požiadať o registráciu, objednanie, recept, PN, potvrdenie, injekciu, infúziu alebo zanechať inú správu.',
    categoryRetry: 'Pre registráciu stlačte 1. Pre objednanie 2. Pre recept 3. Pre PN 4. Pre potvrdenie alebo žiadosť 5. Pre injekciu alebo infúziu 6. Pre inú správu 7.',
    attachment: 'Chcete k tejto požiadavke priložiť lekársku správu alebo iný dokument? Povedzte áno alebo stlačte jednotku. Ak nie, povedzte nie alebo stlačte dvojku.',
    name: 'Povedzte, prosím, svoje meno a priezvisko.',
    dateOfBirth: 'Povedzte, prosím, svoj celý dátum narodenia, napríklad pätnásteho marca 1980.',
    insurer: 'V ktorej zdravotnej poisťovni ste poistený? Pre Všeobecnú zdravotnú poisťovňu stlačte 1. Pre Dôveru 2. Pre Union 3. Ak máte inú poisťovňu alebo si nie ste istý, stlačte 4.',
    municipality: 'Povedzte, prosím, obec alebo mesto svojho bydliska.',
    retry: 'Prepáčte, odpoveď som nezachytila. Skúste to, prosím, ešte raz. ',
    yesNoRetry: 'Odpovedzte, prosím, áno alebo nie. ', nameRetry: 'Potrebujeme meno aj priezvisko. ',
    dateRetry: 'Dátum sa mi nepodarilo rozpoznať. ', insurerRetry: 'Poisťovňu sa mi nepodarilo rozpoznať. ',
    municipalityRetry: 'Obec alebo mesto sa mi nepodarilo rozpoznať. ', thanks: 'Ďakujem. ', understood: 'Rozumiem. ',
    correction: 'Rozumiem. Údaje sme neodoslali. Pre opravu požiadavky zavolajte, prosím, znova. Dovidenia.',
    expired: 'Platnosť hovoru vypršala. Zavolajte, prosím, znova.', busy: 'Všetky linky sú momentálne obsadené. Skúste, prosím, zavolať o chvíľu. Dovidenia.',
    completion: kutakovaBotConfig.messages.completion, technical: kutakovaBotConfig.messages.technical, urgent: kutakovaBotConfig.messages.urgent,
    smsSent: 'Odkaz na PriXi sme vám poslali v SMS správe. Požiadavku dokončite online a priložte dokument. Aby nevznikol duplicitný záznam, telefonickú požiadavku teraz nevytvoríme. Dovidenia.',
    smsFailed: 'SMS sa nepodarilo odoslať. Otvorte, prosím, stránku kafit.sk a požiadavku s prílohou odošlite cez PriXi. Dovidenia.',
  },
  en: {
    languagePrompt: 'For English, say English or press two.', languageRetry: 'I could not recognize the language. For English, press two.',
    greeting: 'Hello. You have reached the general practice of Doctor Kutakova. The PriXi telephone assistant will help record your request for the practice.',
    outsideHours: 'The practice is currently outside its office hours. You can record your request in the same way, and the practice will process it when the staff return.',
    consent: 'Do you agree that we may record the information and request you provide and that the practice may contact you on the phone number you are calling from? Say yes or press one. If you do not agree, say no or press two.',
    declined: 'Understood. We will not record your information without your consent. Please call again if you wish to continue. Goodbye.',
    category: 'Please briefly say how we can help. You can request registration, an appointment, a prescription, sick leave, a certificate, an injection or infusion, or leave another message.',
    categoryRetry: 'For registration press 1. For an appointment 2. For a prescription 3. For sick leave 4. For a certificate or application 5. For an injection or infusion 6. For another message 7.',
    attachment: 'Would you like to attach a medical report or another document? Say yes or press one. If not, say no or press two.',
    name: 'Please say your first name and surname.', dateOfBirth: 'Please say your full date of birth, for example March fifteenth 1980.',
    insurer: 'Which health insurance company are you insured with? For the General Health Insurance Company press 1. For Dovera 2. For Union 3. If you have another insurer or are not sure, press 4.',
    municipality: 'Please say the town or municipality where you live.',
    retry: 'Sorry, I did not catch your answer. Please try again. ', yesNoRetry: 'Please answer yes or no. ',
    nameRetry: 'We need both your first name and surname. ', dateRetry: 'I could not recognize the date. ',
    insurerRetry: 'I could not recognize the health insurance company. ', municipalityRetry: 'I could not recognize the town or municipality. ',
    thanks: 'Thank you. ', understood: 'Understood. ',
    correction: 'Understood. We have not submitted the information. To correct your request, please call again. Goodbye.',
    expired: 'This call has expired. Please call again.', busy: 'All lines are currently busy. Please call again in a few moments. Goodbye.',
    completion: 'Thank you. We have securely recorded your request. The practice will process it and contact you if necessary. Goodbye.',
    technical: 'We could not securely save your request at this time. Please call again later. Goodbye.',
    urgent: 'If this is a sudden life-threatening emergency, severe breathing difficulty, chest pain, unconsciousness or signs of a stroke, call 155 or 112 immediately. This line does not replace emergency medical care.',
    smsSent: 'We sent you a link to PriXi by text message. Please complete the request online and attach the document. To avoid a duplicate record, we will not create a telephone request. Goodbye.',
    smsFailed: 'We could not send the text message. Please open kafit.sk and submit the request with its attachment through PriXi. Goodbye.',
  },
};

function q(key: string, sk: string, en: string): KutakovaDetailQuestion { return { key, sk, en }; }

function detailQuestionsFor(category: KutakovaRequestCategory, subtype?: KutakovaRequestSubtype): KutakovaDetailQuestion[] {
  if (category === 'message') return [q('request', 'Povedzte, prosím, svoju požiadavku.', 'Please describe your request.')];
  switch (subtype) {
    case 'acute_exam': return [
      q('symptoms', 'Opíšte vlastnými slovami svoje ťažkosti. Uveďte, ako dlho trvajú, či máte napríklad teplotu, krvácanie alebo problémy s dýchaním a čo ste už vyskúšali.', 'Describe your symptoms in your own words. Include how long they have lasted, whether you have a fever, bleeding or breathing difficulties, and what treatment you have tried.'),
    ];
    case 'occupational_exam': return [q('work_position', 'Aká je vaša pracovná pozícia?', 'What is your job position?'), q('deadline', 'Dokedy potrebujete potvrdenie?', 'By what date do you need the certificate?')];
    case 'preoperative_exam': return [q('operation', 'Aká operácia vás čaká a čo vám budú operovať?', 'What operation are you having?'), q('operation_date', 'Aký je plánovaný dátum operácie?', 'What is the planned operation date?'), q('anaesthesiology', 'Máte plánované anesteziologické vyšetrenie? Ak áno, uveďte dátum.', 'Do you have an anaesthesiology examination scheduled?')];
    case 'vaccination': return [q('vaccine', 'Proti ktorej chorobe sa chcete dať zaočkovať?', 'Which disease would you like to be vaccinated against?'), q('allergies', 'Máte alergie? Ak áno, uveďte ich.', 'Do you have any allergies?')];
    case 'long_term_medication': return [q('medication', 'Ktorý liek potrebujete predpísať?', 'Which medicine do you need?'), q('strength', 'Aká je sila lieku?', 'What is the medicine strength?'), q('dosage', 'Aké máte dávkovanie?', 'What is your dosage?'), q('specialist', 'Ktorý špecialista vám liek odporúča?', 'Which specialist recommended it?')];
    case 'new_medication': return [q('medication', 'Ktorý liek potrebujete predpísať?', 'Which medicine do you need?'), q('reason', 'Prečo žiadate predpísanie lieku?', 'Why are you requesting it?'), q('specialist', 'Ktorý špecialista vám liek odporúča?', 'Which specialist recommended it?')];
    case 'sick_leave_new': return [q('reason', 'Popíšte dôvod, prečo žiadate vystaviť PN.', 'Why are you requesting sick leave?')];
    case 'sick_leave_extension': return [q('reason', 'Popíšte dôvod, prečo žiadate predĺžiť PN.', 'Why are you requesting an extension?')];
    case 'sick_leave_end': return [q('fitness_date', 'Povedzte dátum, od ktorého chcete byť práceschopný.', 'State the date from which you wish to be fit for work.')];
    case 'integrated_assessment': return [q('condition', 'Pre ktoré ochorenie potrebujete posudok?', 'For which condition is the assessment required?'), q('specialists', 'Ktorých špecialistov pravidelne navštevujete?', 'Which specialists do you regularly see?')];
    case 'spa_treatment': return [q('condition', 'Pre ktoré ochorenie potrebujete žiadosť na kúpeľnú liečbu?', 'For which condition is the spa application required?')];
    case 'drivers_license': return [q('licence_groups', 'Pre ktoré skupiny vodičského oprávnenia potvrdenie potrebujete?', 'For which licence groups?'), q('driver_type', 'Ste profesionálny vodič alebo vodič amatér?', 'Are you a professional or non-professional driver?')];
    case 'firearms_license': return [q('application_type', 'Žiadate o vydanie alebo predĺženie zbrojného preukazu?', 'Are you applying or renewing?'), q('psychology', 'Absolvovali ste psychologické vyšetrenie?', 'Have you completed a psychological examination?')];
    case 'health_card': return [q('business', 'Do akej prevádzky zdravotný preukaz potrebujete?', 'For what workplace do you need the health card?'), q('infection', 'Máte príznaky infekčného ochorenia?', 'Do you have symptoms of an infectious disease?')];
    case 'infusion': return [q('condition', 'Pre ktoré ťažkosti žiadate o infúznu liečbu?', 'For which condition are you requesting an infusion?'), q('treatment', 'O akú infúznu liečbu žiadate?', 'Which infusion treatment?'), q('allergies', 'Máte alergie? Ak áno, uveďte ich.', 'Do you have any allergies?')];
    case 'injection': return [q('condition', 'Pre ktoré ťažkosti žiadate o injekčnú liečbu?', 'For which condition are you requesting an injection?'), q('treatment', 'O akú injekciu žiadate?', 'Which injection?'), q('allergies', 'Máte alergie? Ak áno, uveďte ich.', 'Do you have any allergies?')];
    default: return [];
  }
}

function answerFrom(request: FastifyRequest): string { const body = request.body as Record<string, string>; return (body.SpeechResult || body.Digits || '').trim(); }
function languageOf(session: KutakovaSession): KutakovaLanguage { return session.language || 'sk'; }
function simpleEnd(reply: FastifyReply, language: KutakovaLanguage, message: string): FastifyReply { const twiml = new VoiceResponse(); twiml.say(sayOptions[language], message); twiml.hangup(); return reply.type('text/xml').send(twiml.toString()); }
function bilingualEnd(reply: FastifyReply, sk: string, en: string): FastifyReply { const twiml = new VoiceResponse(); twiml.say(sayOptions.sk, sk); twiml.say(sayOptions.en, en); twiml.hangup(); return reply.type('text/xml').send(twiml.toString()); }

function renderLanguagePrompt(reply: FastifyReply, session: KutakovaSession, retry = false): FastifyReply {
  kutakovaSessionService.save(session); const twiml = new VoiceResponse();
  const gather = twiml.gather({ input: ['speech', 'dtmf'], action: '/voice/kutakova/answer', method: 'POST', timeout: 6, speechTimeout: 'auto', language: 'sk-SK', hints: 'slovensky, English', numDigits: 1 } as any);
  gather.say(sayOptions.sk, retry ? copy.sk.languageRetry : copy.sk.languagePrompt); gather.say(sayOptions.en, retry ? copy.en.languageRetry : copy.en.languagePrompt); twiml.redirect('/voice/kutakova/prompt');
  return reply.type('text/xml').send(twiml.toString());
}

function subtypePrompt(category: KutakovaRequestCategory, language: KutakovaLanguage): string {
  const prompts: Partial<Record<KutakovaRequestCategory, Record<KutakovaLanguage, string>>> = {
    appointment: { sk: 'Pre akútne vyšetrenie stlačte 1. Preventívnu prehliadku 2. Pracovnú prehliadku 3. Predoperačné vyšetrenie 4. Očkovanie 5.', en: 'For an acute examination press 1. Preventive examination 2. Occupational examination 3. Preoperative examination 4. Vaccination 5.' },
    prescription: { sk: 'Pre dlhodobo užívaný liek stlačte 1. Pre nový liek 2.', en: 'For regular medication press 1. For a new medicine 2.' },
    sick_leave: { sk: 'Pre novú PN stlačte 1. Predĺženie 2. Ukončenie 3.', en: 'For new sick leave press 1. Extension 2. End 3.' },
    certificate: { sk: 'Pre integrovaný posudok stlačte 1. Kúpeľnú liečbu 2. Vodičský preukaz 3. Zbrojný preukaz 4. Zdravotný preukaz 5.', en: 'For an integrated assessment press 1. Spa treatment 2. Driving licence 3. Firearms licence 4. Health card 5.' },
    treatment: { sk: 'Pre infúziu stlačte 1. Pre injekciu 2.', en: 'For an infusion press 1. For an injection 2.' },
  };
  return prompts[category]?.[language] || '';
}

function insurerForSpeech(session: KutakovaSession): string { const insurer = session.healthInsurer || ''; if (languageOf(session) === 'sk') return insurer; if (insurer === 'Všeobecná zdravotná poisťovňa') return 'General Health Insurance Company'; if (insurer === 'Iná alebo neuvedená') return 'other or unspecified'; return insurer; }

function promptFor(session: KutakovaSession): string {
  const language = languageOf(session); const text = copy[language];
  switch (session.step) {
    case 'language': return '';
    case 'consent': return text.consent;
    case 'request_category': return text.category;
    case 'request_subtype': return subtypePrompt(session.requestCategory!, language);
    case 'attachment': return text.attachment;
    case 'details': return session.detailQuestions[session.detailIndex]?.[language] || text.technical;
    case 'name': return text.name;
    case 'date_of_birth': return text.dateOfBirth;
    case 'health_insurer': return text.insurer;
    case 'municipality': return text.municipality;
    case 'confirmation': {
      const label = session.requestSubtype ? subtypeLabels[session.requestSubtype][language] : categoryLabels[session.requestCategory!][language];
      return language === 'sk'
        ? `Zhrniem údaje. Typ požiadavky ${label}. Meno ${session.patientName}. Dátum narodenia ${session.dateOfBirth}. Poisťovňa ${insurerForSpeech(session)}. Bydlisko ${session.municipality}. Sú údaje správne? Povedzte áno alebo stlačte 1. Ak nie, povedzte nie alebo stlačte 2.`
        : `I will summarize your information. Request type ${label}. Name ${session.patientName}. Date of birth ${session.dateOfBirth}. Health insurance ${insurerForSpeech(session)}. Municipality ${session.municipality}. Is this correct? Say yes or press 1. If not, say no or press 2.`;
    }
  }
}

function renderPrompt(reply: FastifyReply, session: KutakovaSession, prefix = '', categoryRetry = false): FastifyReply {
  if (session.step === 'language') return renderLanguagePrompt(reply, session, Boolean(prefix));
  kutakovaSessionService.save(session); const language = languageOf(session); const yesNo = ['consent', 'attachment', 'confirmation'].includes(session.step); const menu = ['request_category', 'request_subtype'].includes(session.step); const insurer = session.step === 'health_insurer'; const twiml = new VoiceResponse();
  const gather = twiml.gather({ input: ['speech', 'dtmf'], action: '/voice/kutakova/answer', method: 'POST', timeout: 7, speechTimeout: 'auto', language: language === 'en' ? 'en-US' : 'sk-SK', ...((yesNo || menu || insurer) ? { numDigits: 1 } : {}), ...(yesNo ? { hints: language === 'en' ? 'yes, no' : 'áno, nie' } : {}) } as any);
  const prompt = categoryRetry && session.step === 'request_category' ? copy[language].categoryRetry : promptFor(session); gather.say(sayOptions[language], `${prefix}${prompt}`.trim()); twiml.redirect('/voice/kutakova/prompt'); return reply.type('text/xml').send(twiml.toString());
}

function patientNames(fullName: string): { firstName: string; lastName: string } { const parts = fullName.trim().split(/\s+/); return { firstName: parts.shift() || '', lastName: parts.join(' ') }; }
function birthDateForEds(value: string): string { const parsed = DateTime.fromFormat(value, 'dd.MM.yyyy', { zone: kutakovaBotConfig.clinic.timezone }); return parsed.isValid ? parsed.toFormat('yyyy-MM-dd') : value; }

function requestTypeForEds(session: KutakovaSession): KutakovaEdsRequestType {
  if (session.requestSubtype) return session.requestSubtype;
  if (session.requestCategory === 'registration' || session.requestCategory === 'message') {
    return session.requestCategory;
  }
  throw new Error(`Missing MUDr. Kutakova request subtype for category ${String(session.requestCategory)}`);
}

function buildRequestEvent(session: KutakovaSession): EdsPatientRequestEvent<KutakovaEdsRequestType> {
  const names = patientNames(session.patientName || ''); const label = session.requestLabel || categoryLabels[session.requestCategory!].sk;
  return {
    event: 'patient_request.created', version: 1, clinicId: kutakovaBotConfig.clinic.clinicId, callSid: session.callSid, occurredAt: new Date().toISOString(),
    call: { phone: session.phone, durationSeconds: Math.max(0, Math.floor((Date.now() - Date.parse(session.startedAt)) / 1000)) },
    patient: { existingPatient: session.requestCategory !== 'registration', firstName: names.firstName, lastName: names.lastName, birthDate: birthDateForEds(session.dateOfBirth || '') },
    request: { type: requestTypeForEds(session), detail: [
      `Typ požiadavky: ${label}.`, `Jazyk hovoru: ${languageOf(session).toUpperCase()}.`,
      ...session.detailQuestions.map(question => `${question.sk}: ${session.detailAnswers[question.key] || 'neuvedené'}`),
      `Poisťovňa: ${session.healthInsurer || ''}.`, `Bydlisko: ${session.municipality || ''}.`,
      `Súhlas so zaznamenaním údajov a spätným kontaktom: áno (${session.consentRecordedAt || ''}).`,
    ].join('\n') },
  };
}

async function completeRequest(fastify: FastifyInstance, reply: FastifyReply, session: KutakovaSession): Promise<FastifyReply> {
  const language = languageOf(session);
  try {
    const event = buildRequestEvent(session);
    // Kutakova has a richer request taxonomy than the shared Neurocentrum
    // client type. EDS validates and labels these clinic-specific values.
    const result = await neurocentrumEdsService.sendPatientRequest(event as unknown as EdsPatientRequestEvent);
    fastify.log.info({ callSid: session.callSid, requestLabel: session.requestLabel, result }, 'MUDr. Kutakova production request stored in EDS');

    try {
      const smsResult = await prixiVoiceSmsService.send({
        healthcareProviderId: Number(session.runtimeConfig?.healthcareProviderId) || 158,
        phoneNumber: session.phone,
        message: requestConfirmationSms[language],
        idempotencyKey: `call-${session.callSid}-sms-kutakova-request-confirmation-${language}`,
      });
      fastify.log.info({ callSid: session.callSid, ...smsResult }, 'MUDr. Kutakova request confirmation SMS accepted by PriXi');
    }
    catch (error) {
      fastify.log.error({ err: error, callSid: session.callSid }, 'Failed to send MUDr. Kutakova request confirmation SMS');
    }

    return simpleEnd(reply, language, copy[language].completion);
  }
  catch (error) { fastify.log.error({ err: error, callSid: session.callSid }, 'Failed to store MUDr. Kutakova production request in EDS'); return simpleEnd(reply, language, copy[language].technical); }
  finally { kutakovaSessionService.delete(session.callSid); }
}

async function sendAttachmentSms(fastify: FastifyInstance, reply: FastifyReply, session: KutakovaSession): Promise<FastifyReply> {
  const language = languageOf(session);
  try { const result = await prixiVoiceSmsService.send({ healthcareProviderId: Number(session.runtimeConfig?.healthcareProviderId) || 158, phoneNumber: session.phone, message: attachmentSms[language], idempotencyKey: `call-${session.callSid}-sms-kutakova-attachment-${language}` }); fastify.log.info({ callSid: session.callSid, ...result }, 'MUDr. Kutakova attachment SMS accepted by PriXi'); return simpleEnd(reply, language, copy[language].smsSent); }
  catch (error) { fastify.log.error({ err: error, callSid: session.callSid }, 'Failed to send MUDr. Kutakova attachment SMS'); return simpleEnd(reply, language, copy[language].smsFailed); }
  finally { kutakovaSessionService.delete(session.callSid); }
}

function advanceAfterRequestChoice(session: KutakovaSession): void {
  session.requestLabel = session.requestSubtype ? subtypeLabels[session.requestSubtype].sk : categoryLabels[session.requestCategory!].sk;
  session.detailQuestions = detailQuestionsFor(session.requestCategory!, session.requestSubtype); session.detailIndex = 0; session.detailAnswers = {};
  session.step = session.requestSubtype && attachmentSubtypes.has(session.requestSubtype) ? 'attachment' : session.detailQuestions.length ? 'details' : 'name';
}

async function loadRuntimeConfig(fastify: FastifyInstance): Promise<ClinicConfig | undefined> {
  try { const config = await prixiService.getVoiceAssistantConfig(kutakovaBotConfig.clinic.inboundTwilioNumber); const clinicId = String(config.clinicId ?? '').trim(); if (clinicId !== '158' || config.assistantType !== 'kutakova') { fastify.log.warn({ clinicId, assistantType: config.assistantType }, 'MUDr. Kutakova runtime configuration is not assigned yet; using safe code fallback'); return undefined; } return config; }
  catch (error) { fastify.log.warn({ err: error }, 'Failed to load MUDr. Kutakova runtime configuration; using safe code fallback'); return undefined; }
}

export async function startKutakovaVoiceBot(fastify: FastifyInstance, reply: FastifyReply, body: Record<string, string>): Promise<FastifyReply> {
  const config = await loadRuntimeConfig(fastify);
  if (config && (config.enabled === false || config.voiceBotEnabled === false || config.availability?.status === 'disabled')) return bilingualEnd(reply, 'Telefonická asistentka je momentálne nedostupná.', 'The telephone assistant is currently unavailable.');
  if (config?.availability?.status === 'vacation') return bilingualEnd(reply, config.availability.message?.trim() || 'Ambulancia je momentálne nedostupná.', 'The practice is currently unavailable.');
  const session = kutakovaSessionService.create(body.CallSid, body.From || '', config); if (!session) return bilingualEnd(reply, copy.sk.busy, copy.en.busy); return renderLanguagePrompt(reply, session);
}

export function finalizeAbandonedKutakovaCall(callSid: string): boolean { return kutakovaSessionService.delete(callSid); }
function localizedPrefix(session: KutakovaSession, sk: string, en: string): string { return languageOf(session) === 'en' ? en : sk; }

export async function kutakovaVoiceBotRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.post('/kutakova/prompt', async (request, reply) => {
    const body = request.body as Record<string, string>; const session = kutakovaSessionService.get(body.CallSid); if (!session) return bilingualEnd(reply, copy.sk.expired, copy.en.expired); session.attempts += 1;
    if (session.attempts >= 3) { kutakovaSessionService.delete(session.callSid); return simpleEnd(reply, languageOf(session), copy[languageOf(session)].technical); }
    return renderPrompt(reply, session, localizedPrefix(session, copy.sk.retry, copy.en.retry), session.step === 'request_category');
  });

  fastify.post('/kutakova/answer', async (request, reply) => {
    const body = request.body as Record<string, string>; const session = kutakovaSessionService.get(body.CallSid); if (!session) return bilingualEnd(reply, copy.sk.expired, copy.en.expired); const answer = answerFrom(request); if (!answer) return renderPrompt(reply, session, localizedPrefix(session, copy.sk.retry, copy.en.retry));
    if (isKutakovaUrgent(answer)) { kutakovaSessionService.delete(session.callSid); return simpleEnd(reply, languageOf(session), copy[languageOf(session)].urgent); }
    if (session.step === 'language') { const language = parseKutakovaLanguage(answer); if (!language) return renderLanguagePrompt(reply, session, true); session.language = language; session.attempts = 0; session.step = 'consent'; return renderPrompt(reply, session, `${copy[language].greeting}${session.outsideHours ? ` ${copy[language].outsideHours}` : ''} `); }
    const language = languageOf(session); const text = copy[language];
    if (session.step === 'consent') { const value = parseKutakovaYesNo(answer); if (value === undefined) return renderPrompt(reply, session, text.yesNoRetry); if (!value) { kutakovaSessionService.delete(session.callSid); return simpleEnd(reply, language, text.declined); } session.consentRecordedAt = new Date().toISOString(); session.attempts = 0; session.step = 'request_category'; return renderPrompt(reply, session, text.thanks); }
    if (session.step === 'request_category') { const category = parseKutakovaRequestCategory(answer); if (!category) return renderPrompt(reply, session, '', true); session.requestCategory = category; session.attempts = 0; if (subtypeCategories.has(category)) session.step = 'request_subtype'; else advanceAfterRequestChoice(session); return renderPrompt(reply, session, text.understood); }
    if (session.step === 'request_subtype') { const subtype = parseKutakovaRequestSubtype(session.requestCategory!, answer); if (!subtype) return renderPrompt(reply, session, text.retry); session.requestSubtype = subtype; session.attempts = 0; advanceAfterRequestChoice(session); return renderPrompt(reply, session, text.understood); }
    if (session.step === 'attachment') { const value = parseKutakovaYesNo(answer); if (value === undefined) return renderPrompt(reply, session, text.yesNoRetry); if (value) return sendAttachmentSms(fastify, reply, session); session.step = session.detailQuestions.length ? 'details' : 'name'; session.attempts = 0; return renderPrompt(reply, session, text.understood); }
    if (session.step === 'details') { const question = session.detailQuestions[session.detailIndex]; if (!question || answer.length < 2) return renderPrompt(reply, session, text.retry); session.detailAnswers[question.key] = answer; session.detailIndex += 1; session.attempts = 0; if (session.detailIndex >= session.detailQuestions.length) session.step = 'name'; return renderPrompt(reply, session, text.thanks); }
    if (session.step === 'name') { if (answer.split(/\s+/).filter(Boolean).length < 2) return renderPrompt(reply, session, text.nameRetry); session.patientName = answer; session.attempts = 0; session.step = 'date_of_birth'; return renderPrompt(reply, session, text.thanks); }
    if (session.step === 'date_of_birth') { const value = normalizeKutakovaDateOfBirth(answer, language); if (!value) return renderPrompt(reply, session, text.dateRetry); session.dateOfBirth = value; session.attempts = 0; session.step = 'health_insurer'; return renderPrompt(reply, session, text.understood); }
    if (session.step === 'health_insurer') { const value = parseKutakovaHealthInsurer(answer); if (!value) return renderPrompt(reply, session, text.insurerRetry); session.healthInsurer = value; session.attempts = 0; session.step = 'municipality'; return renderPrompt(reply, session, text.thanks); }
    if (session.step === 'municipality') { if (answer.length < 2) return renderPrompt(reply, session, text.municipalityRetry); session.municipality = answer; session.attempts = 0; session.step = 'confirmation'; return renderPrompt(reply, session); }
    if (session.step === 'confirmation') { const value = parseKutakovaYesNo(answer); if (value === undefined) return renderPrompt(reply, session, text.yesNoRetry); if (!value) { kutakovaSessionService.delete(session.callSid); return simpleEnd(reply, language, text.correction); } return completeRequest(fastify, reply, session); }
    kutakovaSessionService.delete(session.callSid); return simpleEnd(reply, language, text.technical);
  });
}
