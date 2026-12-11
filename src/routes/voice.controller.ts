import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import twilio from 'twilio';
import { prixiService } from '../services/prixi.service';
import { sttService } from '../services/stt.service';
import { ivrService } from '../services/ivr.service';
import { prixiVoiceSmsService } from '../services/prixi-voice-sms.service';
import { getCelkovaTimeMessage } from '../services/pediatric-call-context.service';
import { CallForwardedEvent, ClinicConfig, VoicemailRecordedEvent } from '../types';
import { claimVoiceEvent, completeVoiceEvent, failVoiceEvent, createVoiceEventKey } from '../utils/voice-event-ledger';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { voiceBotConfigStore } from '../services/voice-bot-config.store';
import { normalizeBirthYearTranscript } from '../utils/transcript-normalization';
import { getVoicemailDraft, updateVoicemailDraft, VoicemailDraft } from '../utils/voicemail-draft-store';
import { finalizeAbandonedVadkertiCall, startVadkertiVoiceBot } from './vadkerti-voice-bot.controller';
import { vadkertiBotConfig } from '../config/vadkerti.config';
import { finalizeAbandonedNeurocentrumCall, startNeurocentrumVoiceBot } from './neurocentrum-voice-bot.controller';
import { neurocentrumBotConfig } from '../config/neurocentrum.config';
import { neurocentrumEdsService } from '../services/neurocentrum-eds.service';
import { finalizeAbandonedDemoCall } from './demo-voice-bot.controller';
import { finalizeAbandonedElisseaCall, startElisseaVoiceBot } from './elissea-voice-bot.controller';
import { elisseaBotConfig } from '../config/elissea.config';
import { finalizeAbandonedKollarCall, startKollarVoiceBot } from './kollar-voice-bot.controller';
import { kollarBotConfig } from '../config/kollar.config';
import { finalizeAbandonedKutakovaCall, startKutakovaVoiceBot } from './kutakova-voice-bot.controller';
import { kutakovaBotConfig } from '../config/kutakova.config';
import { finalizeDentbodyCall, startDentbodyVoiceBot } from './dentbody-voice-bot.controller';
import { dentbodyBotConfig } from '../config/dentbody.config';
import { finalizeAbandonedMalakovaCall, startMalakovaVoiceBot } from './malakova-voice-bot.controller';
import { malakovaBotConfig } from '../config/malakova.config';
import { skripkovaBotConfig } from '../config/skripkova.config';
import { gyncentrumBotConfig } from '../config/gyncentrum.config';
import { finalizeAbandonedNimalaCall, startNimalaVoiceBot } from './nimala-voice-bot.controller';
import { nimalaBotConfig } from '../config/nimala.config';
import { stefancikBotConfig } from '../config/stefancik.config';
import { finalizeAbandonedStefancikCall, startStefancikVoiceBot } from './stefancik-voice-bot.controller';
import { lenerovaBotConfig } from '../config/lenerova.config';
import { akumedicinaBotConfig } from '../config/akumedicina.config';
import { hmirovaBotConfig } from '../config/hmirova.config';
import { finalizeAbandonedLenerovaCall, startLenerovaVoiceBot } from './lenerova-voice-bot.controller';
import { DateTime } from 'luxon';
import {
  buildZdrahalovaClosedMessage,
  formatZdrahalovaProblemTranscript,
  isZdrahalovaAcceptingRequests,
} from '../services/zdrahalova-call-context.service';
import { mailerSendService } from '../services/mailersend.service';
import { zdrahalovaAudioFiles, ZdrahalovaAudioKey } from '../config/zdrahalova-audio.config';

const VoiceResponse = twilio.twiml.VoiceResponse;

const CELKOVA_PHONE_NUMBER = '+420910927082';
const CELKOVA_CLINIC_ID = '142';
const BENOVA_BALOGHOVA_PHONE_NUMBER = '+420910927739';
const BENOVA_BALOGHOVA_CLINIC_ID = '143';
const KUTAKOVA_PHONE_NUMBER = kutakovaBotConfig.clinic.inboundTwilioNumber;
const KUTAKOVA_CLINIC_ID = kutakovaBotConfig.clinic.clinicId;
const KLOSTERMANN_PHONE_NUMBER = '+420910924239';
const KLOSTERMANN_HEALTHCARE_PROVIDER_ID = 153;
const NOVOTNY_PHONE_NUMBER = '+420910928021';
const NOVOTNY_CLINIC_ID = '112';
const HMIRA_PHONE_NUMBER = '+420910924407';
const HMIRA_ROUTING_PHONE_NUMBER = '+421948834475';
const HMIRA_CLINIC_ID = '151';
const ZDRAHALOVA_PHONE_NUMBER = '+420910926126';
const ZDRAHALOVA_ROUTING_PHONE_NUMBER = '+421911135193';
const ZDRAHALOVA_CLINIC_ID = '152';
const POPRAD_ONCOLOGY_PHONE_NUMBER = '+420910925584';
const POPRAD_ONCOLOGY_CLINIC_ID = '154';
const POPRAD_ONCOLOGY_ROUTING_PHONE_NUMBERS = new Set([
  '+421524314169',
  '+421524314171',
  '+421524314172',
  '+421524314174',
]);
const DOBROVODSKA_ROUTING_PHONE_NUMBER = '+421911500609';
const DOBROVODSKA_CLINIC_ID = '95';
const PEKARCIK_VIPTEL_PHONE_NUMBER = '+421332289010';
const PEKARCIK_ROUTING_PHONE_NUMBER = '+421940610160';
const PEKARCIK_CLINIC_ID = '64';
const GYNCENTRUM_TWILIO_PHONE_NUMBER = gyncentrumBotConfig.clinic.inboundTwilioNumber;
const GYNCENTRUM_ROUTING_PHONE_NUMBER = gyncentrumBotConfig.clinic.routingPhoneNumber;
const GYNCENTRUM_CLINIC_ID = gyncentrumBotConfig.clinic.clinicId;
const VADKERTI_TWILIO_PHONE_NUMBER = vadkertiBotConfig.clinic.inboundTwilioNumber;
const VADKERTI_ROUTING_PHONE_NUMBER = '+421902647072';
const NEUROCENTRUM_ROUTING_PHONE_NUMBER = neurocentrumBotConfig.clinic.routingPhoneNumber;
const ELISSEA_TWILIO_PHONE_NUMBER = elisseaBotConfig.clinic.inboundTwilioNumber;
const ELISSEA_CLINIC_ID = elisseaBotConfig.clinic.clinicId;
const KOLLAR_TWILIO_PHONE_NUMBER = kollarBotConfig.clinic.inboundTwilioNumber;
const KOLLAR_CLINIC_ID = kollarBotConfig.clinic.clinicId;
const DENTBODY_TWILIO_PHONE_NUMBER = dentbodyBotConfig.clinic.inboundTwilioNumber;
const DENTBODY_CLINIC_ID = dentbodyBotConfig.clinic.clinicId;
const MALAKOVA_TWILIO_PHONE_NUMBER = malakovaBotConfig.clinic.inboundTwilioNumber;
const MALAKOVA_ROUTING_PHONE_NUMBER = malakovaBotConfig.clinic.routingPhoneNumber;
const MALAKOVA_CLINIC_ID = malakovaBotConfig.clinic.clinicId;
const SKRIPKOVA_TWILIO_PHONE_NUMBER = skripkovaBotConfig.clinic.inboundTwilioNumber;
const SKRIPKOVA_ROUTING_PHONE_NUMBER = skripkovaBotConfig.clinic.routingPhoneNumber;
const SKRIPKOVA_CLINIC_ID = skripkovaBotConfig.clinic.clinicId;
const NIMALA_TWILIO_PHONE_NUMBER = nimalaBotConfig.clinic.inboundTwilioNumber;
const NIMALA_ROUTING_PHONE_NUMBER = nimalaBotConfig.clinic.routingPhoneNumber;
const NIMALA_CLINIC_ID = nimalaBotConfig.clinic.clinicId;
const STEFANCIK_TWILIO_PHONE_NUMBER = stefancikBotConfig.clinic.inboundTwilioNumber;
const STEFANCIK_ROUTING_PHONE_NUMBER = stefancikBotConfig.clinic.routingPhoneNumber;
const STEFANCIK_CLINIC_ID = stefancikBotConfig.clinic.clinicId;
const LENEROVA_TWILIO_PHONE_NUMBER = lenerovaBotConfig.clinic.inboundTwilioNumber;
const LENEROVA_ROUTING_PHONE_NUMBER = lenerovaBotConfig.clinic.routingPhoneNumber;
const LENEROVA_CLINIC_ID = lenerovaBotConfig.clinic.clinicId;
const AKUMEDICINA_TWILIO_PHONE_NUMBER = akumedicinaBotConfig.clinic.inboundTwilioNumber;
const AKUMEDICINA_ROUTING_PHONE_NUMBER = akumedicinaBotConfig.clinic.routingPhoneNumber;
const AKUMEDICINA_CLINIC_ID = akumedicinaBotConfig.clinic.clinicId;
const HMIROVA_TWILIO_PHONE_NUMBER = hmirovaBotConfig.clinic.inboundTwilioNumber;
const HMIROVA_ROUTING_PHONE_NUMBER = hmirovaBotConfig.clinic.routingPhoneNumber;
const HMIROVA_CLINIC_ID = hmirovaBotConfig.clinic.clinicId;
const UNRESOLVED_CLINIC_IDS = new Set(['', 'orphan', 'fallback', 'local-dev']);
const KLOSTERMANN_SK_GREETING = 'Dobrý deň, dovolali ste sa do Ortodoncia Klostermann. Aby ste nemuseli čakať, posielame Vám SMS správu s odkazom na objednanie. Ďakujeme.';
const KLOSTERMANN_EN_GREETING = 'Hello, you have reached Klostermann Orthodontics. So that you don’t have to wait, we will send you an SMS with a link to order. Thank you.';
const KLOSTERMANN_SMS = 'Dobry den, pre objednanie do ambulancie kliknite na klostermann.sk/rezervacia\n\nHello, to make an appointment for the clinic, click on klostermann.sk/rezervacia';
const KLOSTERMANN_GREETING_MEDIA_PATH = '/media/klostermann-greeting-v5.wav';
const KLOSTERMANN_GREETING_FILE = resolve(__dirname, '../assets/audio/klostermann-greeting-v5.wav');
const DOBROVODSKA_GREETING_FILE = resolve(__dirname, '../assets/audio/dobrovodska-1-greeting-v2.wav');
const DOBROVODSKA_COMPLETION_FILE = resolve(__dirname, '../assets/audio/dobrovodska-2-completion-v2.wav');
const DOBROVODSKA_VACATION_START_DATE = '2026-11-15';
const DOBROVODSKA_VACATION_END_DATE = '2026-12-08';
const DOBROVODSKA_VACATION_GREETING = 'Dobrý den, tady je virtuální sestra PriXi paní doktorky Dobrovodské. Prosím nezavěšujte. Paní doktorka má do 8. prosince dovolenou, sestřička je však v ordinaci. Po zaznění signálu řekněte své jméno a požadavek. Sestřička jej vyřídí, nebo vás odkáže na zastupujícího lékaře. Rozpis zastupování najdete na webu ordinace.';
const DOBROVODSKA_VACATION_COMPLETION = 'Děkuji. Vaši zprávu jsme zaznamenali. Sestřička se jí bude věnovat a v případě potřeby vás odkáže na zastupujícího lékaře. Na shledanou.';
const HMIRA_GREETING_FILE = resolve(__dirname, '../assets/audio/hmira-1-greeting-v1.wav');
const HMIRA_COMPLETION_FILE = resolve(__dirname, '../assets/audio/hmira-2-completion-v1.wav');
const SKRIPKOVA_GREETING_FILE = resolve(__dirname, '../assets/audio/skripkova-1-greeting-v1.wav');
const SKRIPKOVA_COMPLETION_FILE = resolve(__dirname, '../assets/audio/skripkova-2-completion-v1.wav');
const AKUMEDICINA_GREETING_FILE = resolve(__dirname, '../assets/audio/akumedicina-01-greeting-v1.wav');
const AKUMEDICINA_COMPLETION_FILE = resolve(__dirname, '../assets/audio/akumedicina-02-completion-v1.wav');
const HMIROVA_GREETING_FILE = resolve(__dirname, '../assets/audio/hmirova-01-greeting-v1.wav');
const HMIROVA_COMPLETION_FILE = resolve(__dirname, '../assets/audio/hmirova-02-completion-v1.wav');

function hasZdrahalovaAudio(key: ZdrahalovaAudioKey): boolean {
  return existsSync(resolve(__dirname, '../assets/audio', zdrahalovaAudioFiles[key]));
}

function playZdrahalovaAudio(
  twiml: InstanceType<typeof VoiceResponse>,
  request: FastifyRequest,
  key: ZdrahalovaAudioKey
): void {
  twiml.play(`${getPublicBaseUrl(request)}/media/${zdrahalovaAudioFiles[key]}`);
}

function getPublicBaseUrl(request: FastifyRequest): string {
  const forwardedProto = String(request.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
  const forwardedHost = String(request.headers['x-forwarded-host'] || request.headers.host || '').split(',')[0].trim();
  return (process.env.PUBLIC_BASE_URL || `${forwardedProto}://${forwardedHost}`).replace(/\/$/, '');
}

function isDobrovodskaRoute(phone?: string): boolean {
  if (!phone) return false;
  const norm = normalizeSlovakPhoneAddress(phone);
  return norm === DOBROVODSKA_ROUTING_PHONE_NUMBER
    || norm === '+421322289055'
    || norm === '+421800232793'
    || phone.includes('322289055')
    || phone.includes('800232793');
}

function isDobrovodskaVacationDay(): boolean {
  const now = DateTime.now().setZone('Europe/Prague');
  const date = now.toISODate();
  return Boolean(
    now.isValid
    && date
    && date >= DOBROVODSKA_VACATION_START_DATE
    && date <= DOBROVODSKA_VACATION_END_DATE
  );
}

const DEFAULT_GREETING = 'Dobrý deň, dovolali ste sa do ambulancie. Pre zanechanie odkazu popíšte po zaznení tónu najprv váš problém a po skončení stlačte hociktoré tlačidlo.';
const PEDIATRIC_GREETING = 'Dobrý deň, dovolali ste sa do pediatrickej ambulancie doktorky Čelkovej. Ak ide o náhly život ohrozujúci stav, volajte tiesňovú linku 155 alebo 112. V opačnom prípade nám prosím po zaznení tónu stručne povedzte, s čím sa na ambulanciu obraciate. Môže ísť napríklad o zdravotné ťažkosti dieťaťa, predpis liekov, výsledky vyšetrenia alebo objednanie. Po skončení stlačte ľubovoľné tlačidlo.';
const ORTHOPEDIC_GREETING = 'Dobrý deň, dovolali ste sa do ortopedickej ambulancie pani doktorky Miroslavy Beňovej Baloghovej. Po zaznení tónu nám, prosím, povedzte, s čím vám môžeme pomôcť. Po skončení stlačte ľubovoľné tlačidlo.';
const NOVOTNY_DENTAL_GREETING = 'Prepáčte za zdržanie. Tu je virtuálna sestra PriXi z ambulancie doktora Novotného. Povedzte mi, prosím, svoje meno a s čím vám môžem pomôcť.';
const NOVOTNY_DENTAL_COMPLETION = 'Rozumiem. Vašu požiadavku odovzdám doktorovi Novotnému a ozveme sa vám späť do 24 hodín. Ďakujem a dovidenia.';
const HMIRA_DENTAL_GREETING = 'Prepáčte za zdržanie. Tu je virtuálna sestra PriXi z ambulancie doktora Hmiru. Povedzte mi, prosím, svoje meno a s čím vám môžem pomôcť.';
const HMIRA_DENTAL_COMPLETION = 'Rozumiem. Vašu požiadavku odovzdám doktorovi Hmirovi a ozveme sa vám späť do 24 hodín. Ďakujem a dovidenia.';
const ZDRAHALOVA_PEDIATRIC_GREETING = 'Dobrý deň, tu je virtuálna sestra PriXi z ambulancie doktorky Zdráhalovej. V ambulancii práve ordinujeme, ale momentálne nemôžeme zdvihnúť. Povedzte mi, prosím, meno dieťaťa a s čím vám môžeme pomôcť.';
const ZDRAHALOVA_PEDIATRIC_COMPLETION = 'Ďakujem. Vašu požiadavku odovzdám ambulancii doktorky Zdráhalovej a ozveme sa vám späť. Dovidenia.';
const POPRAD_ONCOLOGY_GREETING = 'Dobrý deň, tu je virtuálna sestra PriXi z oddelenia klinickej onkológie v Poprade. Povedzte mi prosím svoje meno a s čím vám môžeme pomôcť.';
const POPRAD_ONCOLOGY_COMPLETION = 'Ďakujem. Vašu požiadavku odovzdám oddeleniu klinickej onkológie a ozveme sa vám späť. Dovidenia.';
const PROTECTED_PRODUCTION_TWILIO_NUMBERS = new Set([
  CELKOVA_PHONE_NUMBER,
  BENOVA_BALOGHOVA_PHONE_NUMBER,
  KUTAKOVA_PHONE_NUMBER,
  KLOSTERMANN_PHONE_NUMBER,
  NOVOTNY_PHONE_NUMBER,
  HMIRA_PHONE_NUMBER,
  HMIRA_ROUTING_PHONE_NUMBER,
  ZDRAHALOVA_PHONE_NUMBER,
  ZDRAHALOVA_ROUTING_PHONE_NUMBER,
  POPRAD_ONCOLOGY_PHONE_NUMBER,
  ...POPRAD_ONCOLOGY_ROUTING_PHONE_NUMBERS,
  PEKARCIK_VIPTEL_PHONE_NUMBER,
  PEKARCIK_ROUTING_PHONE_NUMBER,
  GYNCENTRUM_TWILIO_PHONE_NUMBER,
  GYNCENTRUM_ROUTING_PHONE_NUMBER,
  DOBROVODSKA_ROUTING_PHONE_NUMBER,
  VADKERTI_TWILIO_PHONE_NUMBER,
  VADKERTI_ROUTING_PHONE_NUMBER,
  NEUROCENTRUM_ROUTING_PHONE_NUMBER,
  ELISSEA_TWILIO_PHONE_NUMBER,
  KOLLAR_TWILIO_PHONE_NUMBER,
  DENTBODY_TWILIO_PHONE_NUMBER,
  MALAKOVA_TWILIO_PHONE_NUMBER,
  MALAKOVA_ROUTING_PHONE_NUMBER,
  SKRIPKOVA_TWILIO_PHONE_NUMBER,
  SKRIPKOVA_ROUTING_PHONE_NUMBER,
  NIMALA_TWILIO_PHONE_NUMBER,
  NIMALA_ROUTING_PHONE_NUMBER,
  STEFANCIK_TWILIO_PHONE_NUMBER,
  STEFANCIK_ROUTING_PHONE_NUMBER,
  LENEROVA_TWILIO_PHONE_NUMBER,
  LENEROVA_ROUTING_PHONE_NUMBER,
  AKUMEDICINA_TWILIO_PHONE_NUMBER,
  HMIROVA_TWILIO_PHONE_NUMBER,
  '+421800232793',
].filter(Boolean));

function getNovotnyVoiceBotPhoneNumber(): string {
  return process.env.NOVOTNY_VOICE_BOT_PHONE_NUMBER?.trim() || NOVOTNY_PHONE_NUMBER;
}

function normalizeSlovakPhoneAddress(value?: string): string {
  if (!value) return '';

  const address = value.trim().replace(/^sip:/i, '').split('@')[0].split(';')[0];
  const digits = address.replace(/\D/g, '');

  if (digits.startsWith('00421')) return `+421${digits.slice(5)}`;
  if (digits.startsWith('421')) return `+${digits}`;
  if (digits.startsWith('0')) return `+421${digits.slice(1)}`;

  return address;
}

function isHmiraRoute(value?: string): boolean {
  const normalizedValue = normalizeSlovakPhoneAddress(value);
  return normalizedValue === HMIRA_PHONE_NUMBER || normalizedValue === HMIRA_ROUTING_PHONE_NUMBER;
}

function isZdrahalovaRoute(value?: string): boolean {
  const normalizedValue = normalizeSlovakPhoneAddress(value);
  return normalizedValue === ZDRAHALOVA_PHONE_NUMBER
    || normalizedValue === ZDRAHALOVA_ROUTING_PHONE_NUMBER;
}

function isSkripkovaRoute(value?: string): boolean {
  const normalizedValue = normalizeSlovakPhoneAddress(value);
  return normalizedValue === SKRIPKOVA_TWILIO_PHONE_NUMBER
    || normalizedValue === SKRIPKOVA_ROUTING_PHONE_NUMBER;
}

function isAkumedicinaRoute(value?: string): boolean {
  const normalizedValue = normalizeSlovakPhoneAddress(value);
  return normalizedValue === AKUMEDICINA_TWILIO_PHONE_NUMBER
    || normalizedValue === AKUMEDICINA_ROUTING_PHONE_NUMBER;
}

function isHmirovaRoute(value?: string): boolean {
  const normalizedValue = normalizeSlovakPhoneAddress(value);
  return normalizedValue === HMIROVA_TWILIO_PHONE_NUMBER
    || normalizedValue === HMIROVA_ROUTING_PHONE_NUMBER;
}

function isPopradOncologyRoute(value?: string): boolean {
  const normalizedValue = normalizeSlovakPhoneAddress(value);
  return normalizedValue === POPRAD_ONCOLOGY_PHONE_NUMBER
    || POPRAD_ONCOLOGY_ROUTING_PHONE_NUMBERS.has(normalizedValue);
}

function isGyncentrumRoute(value?: string): boolean {
  const normalizedValue = normalizeSlovakPhoneAddress(value);
  return normalizedValue === GYNCENTRUM_TWILIO_PHONE_NUMBER
    || normalizedValue === GYNCENTRUM_ROUTING_PHONE_NUMBER;
}

function getDentalCompletion(routingPhoneNumber: string): string {
  return isHmiraRoute(routingPhoneNumber) ? HMIRA_DENTAL_COMPLETION : NOVOTNY_DENTAL_COMPLETION;
}

async function resolveZdrahalovaCallAvailability(fastify: FastifyInstance): Promise<{
  acceptingRequests: boolean;
  closedMessage: string;
  closedAudio: ZdrahalovaAudioKey;
}> {
  try {
    const config = await prixiService.getVoiceAssistantConfig(ZDRAHALOVA_ROUTING_PHONE_NUMBER);
    if (String(config.clinicId) !== ZDRAHALOVA_CLINIC_ID) {
      throw new Error(`Expected clinic ${ZDRAHALOVA_CLINIC_ID}, received ${config.clinicId || '<missing>'}`);
    }
    return {
      acceptingRequests: isZdrahalovaAcceptingRequests(config),
      closedMessage: buildZdrahalovaClosedMessage(config),
      closedAudio: config.availability?.status === 'vacation'
        ? 'vacation'
        : config.enabled === false
          || config.voiceBotEnabled === false
          || config.availability?.status === 'disabled'
          ? 'unavailable'
          : 'afterHours',
    };
  } catch (error) {
    fastify.log.warn(
      { err: error, clinicId: ZDRAHALOVA_CLINIC_ID },
      'Failed to load MUDr. Zdrahalova working hours from PriXi; using the reviewed fallback schedule'
    );
    return {
      acceptingRequests: isZdrahalovaAcceptingRequests(undefined),
      closedMessage: buildZdrahalovaClosedMessage(),
      closedAudio: 'afterHours',
    };
  }
}

async function notifyZdrahalovaByEmail(
  fastify: FastifyInstance,
  event: VoicemailRecordedEvent
): Promise<void> {
  if (!isZdrahalovaRoute(event.routingPhoneNumber)) return;

  if (!mailerSendService.isConfigured()) {
    fastify.log.warn(
      { providerCallId: event.providerCallId, clinicId: event.clinicId },
      'MailerSend is not configured; MUDr. Zdrahalova request was stored in PriXi without email notification'
    );
    return;
  }

  try {
    const messageId = await mailerSendService.sendZdrahalovaRequest(event);
    fastify.log.info(
      { providerCallId: event.providerCallId, clinicId: event.clinicId, messageId },
      'MUDr. Zdrahalova request queued in MailerSend'
    );
  } catch (error) {
    fastify.log.error(
      { err: error, providerCallId: event.providerCallId, clinicId: event.clinicId },
      'Failed to queue MUDr. Zdrahalova email notification; request remains stored in PriXi'
    );
  }
}

function assertClinicRoutingIsolation(
  config: ClinicConfig,
  routingPhoneNumber: string,
  novotnyVoiceBotPhoneNumber: string = getNovotnyVoiceBotPhoneNumber()
): void {
  const clinicId = String(config.clinicId ?? '').trim();

  if (!routingPhoneNumber || UNRESOLVED_CLINIC_IDS.has(clinicId.toLowerCase())) {
    throw new Error(
      `Blocked unresolved voice route: route ${routingPhoneNumber || '<missing>'} resolved to clinic ${clinicId || '<missing>'}`
    );
  }

  const normalizedRoute = normalizeSlovakPhoneAddress(routingPhoneNumber);
  const protectedRoutes = new Map<string, string>([
    [PEKARCIK_ROUTING_PHONE_NUMBER, PEKARCIK_CLINIC_ID],
    [GYNCENTRUM_TWILIO_PHONE_NUMBER, GYNCENTRUM_CLINIC_ID],
    [GYNCENTRUM_ROUTING_PHONE_NUMBER, GYNCENTRUM_CLINIC_ID],
    [DOBROVODSKA_ROUTING_PHONE_NUMBER, DOBROVODSKA_CLINIC_ID],
    [CELKOVA_PHONE_NUMBER, CELKOVA_CLINIC_ID],
    [BENOVA_BALOGHOVA_PHONE_NUMBER, BENOVA_BALOGHOVA_CLINIC_ID],
    [KUTAKOVA_PHONE_NUMBER, KUTAKOVA_CLINIC_ID],
    [novotnyVoiceBotPhoneNumber, NOVOTNY_CLINIC_ID],
    [HMIRA_PHONE_NUMBER, HMIRA_CLINIC_ID],
    [HMIRA_ROUTING_PHONE_NUMBER, HMIRA_CLINIC_ID],
    [ZDRAHALOVA_PHONE_NUMBER, ZDRAHALOVA_CLINIC_ID],
    [ZDRAHALOVA_ROUTING_PHONE_NUMBER, ZDRAHALOVA_CLINIC_ID],
    [POPRAD_ONCOLOGY_PHONE_NUMBER, POPRAD_ONCOLOGY_CLINIC_ID],
    [ELISSEA_TWILIO_PHONE_NUMBER, ELISSEA_CLINIC_ID],
    [KOLLAR_TWILIO_PHONE_NUMBER, KOLLAR_CLINIC_ID],
    [DENTBODY_TWILIO_PHONE_NUMBER, DENTBODY_CLINIC_ID],
    [MALAKOVA_TWILIO_PHONE_NUMBER, MALAKOVA_CLINIC_ID],
    [MALAKOVA_ROUTING_PHONE_NUMBER, MALAKOVA_CLINIC_ID],
    [SKRIPKOVA_TWILIO_PHONE_NUMBER, SKRIPKOVA_CLINIC_ID],
    [SKRIPKOVA_ROUTING_PHONE_NUMBER, SKRIPKOVA_CLINIC_ID],
    [NIMALA_TWILIO_PHONE_NUMBER, NIMALA_CLINIC_ID],
    [NIMALA_ROUTING_PHONE_NUMBER, NIMALA_CLINIC_ID],
    [STEFANCIK_TWILIO_PHONE_NUMBER, STEFANCIK_CLINIC_ID],
    [STEFANCIK_ROUTING_PHONE_NUMBER, STEFANCIK_CLINIC_ID],
    [LENEROVA_TWILIO_PHONE_NUMBER, LENEROVA_CLINIC_ID],
    [LENEROVA_ROUTING_PHONE_NUMBER, LENEROVA_CLINIC_ID],
    [AKUMEDICINA_ROUTING_PHONE_NUMBER, AKUMEDICINA_CLINIC_ID],
    [HMIROVA_ROUTING_PHONE_NUMBER, HMIROVA_CLINIC_ID],
    ...Array.from(POPRAD_ONCOLOGY_ROUTING_PHONE_NUMBERS, phoneNumber => [phoneNumber, POPRAD_ONCOLOGY_CLINIC_ID] as [string, string]),
  ]);
  const expectedClinicId = protectedRoutes.get(normalizedRoute);
  const protectedClinicIds = new Set(protectedRoutes.values());

  if (
    (expectedClinicId && clinicId !== expectedClinicId)
    || (!expectedClinicId && protectedClinicIds.has(clinicId))
  ) {
    throw new Error(
      `Blocked cross-clinic voice event: route ${routingPhoneNumber || '<missing>'} resolved to clinic ${config.clinicId}`
    );
  }
}

export async function voiceRoutes(fastify: FastifyInstance) {

  function parseRecordingDuration(value?: string): number {
    const duration = Number.parseInt(value || '0', 10);
    return Number.isFinite(duration) && duration > 0 ? duration : 0;
  }

  function dispatchVoicemail(params: {
    fromNumber: string;
    forwardedFrom: string;
    nameUrl?: string;
    birthYearUrl?: string;
    problemUrl?: string;
    nameDuration?: string;
    birthYearDuration?: string;
    problemDuration?: string;
    providerCallId: string;
    pediatricMode: boolean;
    dentalMode: boolean;
    requireProblem?: boolean;
    callStartedAt?: string;
    callEndedAt?: string;
  }): void {
    const nameUrl = params.nameUrl || '';
    const birthYearUrl = params.birthYearUrl || '';
    const problemUrl = params.problemUrl || '';

    // A request becomes useful only after the problem step has produced a
    // recording. Name and birth year may legitimately remain empty.
    if ((params.requireProblem && !problemUrl) || (!problemUrl && !nameUrl && !birthYearUrl)) return;

    const durationSeconds = parseRecordingDuration(params.nameDuration)
      + parseRecordingDuration(params.birthYearDuration)
      + parseRecordingDuration(params.problemDuration);
    const callEndedAt = params.callEndedAt || new Date().toISOString();
    const callStartedAt = params.callStartedAt
      || new Date(Date.now() - durationSeconds * 1000).toISOString();
    const eventKey = createVoiceEventKey('voicemail_recorded', params.providerCallId);

    handleVoicemailBackground(
      params.fromNumber,
      params.forwardedFrom,
      nameUrl,
      birthYearUrl,
      problemUrl,
      durationSeconds,
      callStartedAt,
      callEndedAt,
      params.providerCallId,
      eventKey,
      params.pediatricMode,
      params.dentalMode
    ).catch(err => fastify.log.error(err, 'Background voicemail task failed'));
  }

  function dispatchDraft(draft: VoicemailDraft): void {
    dispatchVoicemail({
      fromNumber: draft.fromNumber,
      forwardedFrom: draft.forwardedFrom,
      nameUrl: draft.nameUrl,
      birthYearUrl: draft.birthYearUrl,
      problemUrl: draft.problemUrl,
      nameDuration: draft.nameDuration,
      birthYearDuration: draft.birthYearDuration,
      problemDuration: draft.problemDuration,
      providerCallId: draft.callSid,
      pediatricMode: draft.pediatricMode,
      dentalMode: draft.dentalMode,
      requireProblem: true,
      callStartedAt: draft.callStartedAt,
      callEndedAt: draft.callEndedAt,
    });
  }

  fastify.post('/incoming', async (request: FastifyRequest, reply: FastifyReply) => {
    const body = request.body as Record<string, string>;
    const fromNumber = body.From;
    const carrierForwardedFrom = body.ForwardedFrom;
    let forwardedFrom = body.ForwardedFrom;
    const novotnyVoiceBotPhoneNumber = getNovotnyVoiceBotPhoneNumber();
    const normalizedTo = normalizeSlovakPhoneAddress(body.To);
    const normalizedCarrierForwardedFrom = normalizeSlovakPhoneAddress(carrierForwardedFrom);
    const isPekarcikVipTelDestination = normalizedTo === PEKARCIK_VIPTEL_PHONE_NUMBER;
    const isGyncentrumDedicatedDestination = normalizedTo === GYNCENTRUM_TWILIO_PHONE_NUMBER;
    const isHmiraDedicatedDestination = normalizedTo === HMIRA_PHONE_NUMBER;
    const isPopradOncologyDestination = isPopradOncologyRoute(body.To);
    const isMalakovaDedicatedDestination = normalizedTo === MALAKOVA_TWILIO_PHONE_NUMBER;
    const isSkripkovaDedicatedDestination = normalizedTo === SKRIPKOVA_TWILIO_PHONE_NUMBER;
    const isNimalaDedicatedDestination = normalizedTo === NIMALA_TWILIO_PHONE_NUMBER;
    const isStefancikDedicatedDestination = normalizedTo === STEFANCIK_TWILIO_PHONE_NUMBER;
    const isLenerovaDedicatedDestination = normalizedTo === LENEROVA_TWILIO_PHONE_NUMBER;
    const isAkumedicinaDedicatedDestination = normalizedTo === AKUMEDICINA_TWILIO_PHONE_NUMBER;
    const isHmirovaDedicatedDestination = normalizedTo === HMIROVA_TWILIO_PHONE_NUMBER;
    const isOtherDedicatedDestination = normalizedTo === CELKOVA_PHONE_NUMBER
      || normalizedTo === ELISSEA_TWILIO_PHONE_NUMBER
      || normalizedTo === KOLLAR_TWILIO_PHONE_NUMBER
      || normalizedTo === DENTBODY_TWILIO_PHONE_NUMBER
      || isMalakovaDedicatedDestination
      || isSkripkovaDedicatedDestination
      || isNimalaDedicatedDestination
      || isStefancikDedicatedDestination
      || isLenerovaDedicatedDestination
      || isAkumedicinaDedicatedDestination
      || isHmirovaDedicatedDestination
      || normalizedTo === BENOVA_BALOGHOVA_PHONE_NUMBER
      || normalizedTo === KUTAKOVA_PHONE_NUMBER
      || normalizedTo === normalizeSlovakPhoneAddress(novotnyVoiceBotPhoneNumber)
      || isZdrahalovaRoute(body.To)
      || isHmiraDedicatedDestination
      || isHmiraRoute(body.To)
      || isPopradOncologyDestination
      || isGyncentrumDedicatedDestination;

    const isExistingDedicatedDestination = isPekarcikVipTelDestination
      || isGyncentrumDedicatedDestination
      || normalizedTo === ELISSEA_TWILIO_PHONE_NUMBER
      || normalizedTo === KOLLAR_TWILIO_PHONE_NUMBER
      || normalizedTo === DENTBODY_TWILIO_PHONE_NUMBER
      || isMalakovaDedicatedDestination
      || isSkripkovaDedicatedDestination
      || isNimalaDedicatedDestination
      || isStefancikDedicatedDestination
      || isLenerovaDedicatedDestination
      || isAkumedicinaDedicatedDestination
      || isHmirovaDedicatedDestination
      || normalizedTo === CELKOVA_PHONE_NUMBER
      || normalizedTo === BENOVA_BALOGHOVA_PHONE_NUMBER
      || normalizedTo === KUTAKOVA_PHONE_NUMBER
      || normalizedTo === KLOSTERMANN_PHONE_NUMBER
      || normalizedTo === normalizeSlovakPhoneAddress(novotnyVoiceBotPhoneNumber)
      || isZdrahalovaRoute(body.To)
      || isHmiraDedicatedDestination
      || isHmiraRoute(body.To)
      || isPopradOncologyDestination
      || normalizedTo === NEUROCENTRUM_ROUTING_PHONE_NUMBER
      || isDobrovodskaRoute(body.To);
    const isNimalaCall = isNimalaDedicatedDestination
      || normalizedTo === NIMALA_ROUTING_PHONE_NUMBER
      || (!isExistingDedicatedDestination && normalizedCarrierForwardedFrom === NIMALA_ROUTING_PHONE_NUMBER);

    if (isNimalaCall) {
      fastify.log.info({ from: fromNumber, to: body.To, forwardedFrom: carrierForwardedFrom }, 'Routing call to Nimala urology production voice bot');
      return startNimalaVoiceBot(fastify, reply, body);
    }
    if (isStefancikDedicatedDestination) {
      fastify.log.info({ from: fromNumber, to: body.To }, 'Routing call to MUDr. Stefancik production voice bot');
      return startStefancikVoiceBot(fastify, reply, body);
    }
    const isLenerovaCall = isLenerovaDedicatedDestination
      || normalizedTo === LENEROVA_ROUTING_PHONE_NUMBER
      || (!isExistingDedicatedDestination && normalizedCarrierForwardedFrom === LENEROVA_ROUTING_PHONE_NUMBER);
    if (isLenerovaCall) {
      fastify.log.info(
        { from: fromNumber, to: body.To, forwardedFrom: carrierForwardedFrom },
        'Routing call to MUDr. Lenerova production voice bot'
      );
      return startLenerovaVoiceBot(fastify, reply, body);
    }
    const isMalakovaCall = isMalakovaDedicatedDestination
      || normalizedTo === MALAKOVA_ROUTING_PHONE_NUMBER
      || (!isExistingDedicatedDestination && normalizedCarrierForwardedFrom === MALAKOVA_ROUTING_PHONE_NUMBER);

    if (isMalakovaCall) {
      fastify.log.info({ from: fromNumber, to: body.To, forwardedFrom: carrierForwardedFrom }, 'Routing call to MUDr. Malakova production voice bot');
      return startMalakovaVoiceBot(fastify, reply, body);
    }
    const isNeurocentrumCall = (!isExistingDedicatedDestination && normalizedCarrierForwardedFrom === NEUROCENTRUM_ROUTING_PHONE_NUMBER)
      || normalizedTo === NEUROCENTRUM_ROUTING_PHONE_NUMBER;

    if (normalizedTo === ELISSEA_TWILIO_PHONE_NUMBER) {
      fastify.log.info({ from: fromNumber, to: body.To }, 'Routing call to Elissea Clinic production voice bot');
      return startElisseaVoiceBot(fastify, reply, body);
    }

    if (normalizedTo === KOLLAR_TWILIO_PHONE_NUMBER) {
      fastify.log.info({ from: fromNumber, to: body.To }, 'Routing call to MUDr. Kollar production voice bot');
      return startKollarVoiceBot(fastify, reply, body);
    }

    if (normalizedTo === DENTBODY_TWILIO_PHONE_NUMBER) {
      fastify.log.info({ from: fromNumber, to: body.To }, 'Routing call to Dentbody X-ray production voice bot');
      return startDentbodyVoiceBot(fastify, reply, body);
    }

    if (normalizedTo === KUTAKOVA_PHONE_NUMBER) {
      fastify.log.info({ from: fromNumber, to: body.To }, 'Routing call to MUDr. Kutakova production voice bot');
      return startKutakovaVoiceBot(fastify, reply, body);
    }

    if (isNeurocentrumCall) {
      fastify.log.info({ from: fromNumber, to: body.To, forwardedFrom: carrierForwardedFrom }, 'Routing call to Neurocentrum production voice bot');
      // ForwardedFrom identifies the clinic line, while EDS stores the voice
      // assistant configuration under the destination Twilio DID.
      return startNeurocentrumVoiceBot(fastify, reply, body, normalizedTo || NEUROCENTRUM_ROUTING_PHONE_NUMBER);
    }

    const isVadkertiDedicatedDestination = normalizedTo === VADKERTI_TWILIO_PHONE_NUMBER;
    const isVadkertiCall = isVadkertiDedicatedDestination
      || (!isExistingDedicatedDestination && normalizedCarrierForwardedFrom === VADKERTI_ROUTING_PHONE_NUMBER)
      || normalizedTo === VADKERTI_ROUTING_PHONE_NUMBER;

    if (isVadkertiCall) {
      fastify.log.info({ from: fromNumber, to: body.To, forwardedFrom: carrierForwardedFrom }, 'Routing call to MUDr. Vadkerti production voice bot');
      return startVadkertiVoiceBot(reply, body);
    }

    // Klostermann's carrier forwards an unanswered call from the clinic mobile
    // to this dedicated bot number after approximately 15 seconds.
    // An explicit dedicated destination always wins over a conflicting carrier
    // ForwardedFrom header, so one clinic can never capture another clinic's DID.
    const isKlostermannCall = body.To === KLOSTERMANN_PHONE_NUMBER
      || (!isPekarcikVipTelDestination
        && !isOtherDedicatedDestination
        && body.ForwardedFrom === KLOSTERMANN_PHONE_NUMBER);

    if (isKlostermannCall) {
      fastify.log.info({ from: fromNumber, to: body.To, forwardedFrom: body.ForwardedFrom }, 'Handling unanswered Klostermann call');
      const twiml = new VoiceResponse();
      if (existsSync(KLOSTERMANN_GREETING_FILE)) {
        const forwardedProto = String(request.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
        const forwardedHost = String(request.headers['x-forwarded-host'] || request.headers.host || '').split(',')[0].trim();
        const publicBaseUrl = (process.env.PUBLIC_BASE_URL || `${forwardedProto}://${forwardedHost}`).replace(/\/$/, '');
        twiml.play(`${publicBaseUrl}${KLOSTERMANN_GREETING_MEDIA_PATH}`);
      } else {
        fastify.log.error({ path: KLOSTERMANN_GREETING_FILE }, 'Klostermann greeting file is missing; using TTS fallback');
        twiml.say(
          { language: 'sk-SK', voice: 'Google.sk-SK-Wavenet-B' as any },
          KLOSTERMANN_SK_GREETING
        );
        twiml.say(
          { language: 'en-GB', voice: 'Google.en-GB-Wavenet-A' as any },
          KLOSTERMANN_EN_GREETING
        );
      }

      if (process.env.NODE_ENV !== 'test') {
        const callSid = body.CallSid?.trim();
        if (!callSid) {
          fastify.log.error({ to: fromNumber }, 'Cannot send Klostermann booking SMS without Twilio CallSid');
        } else {
          const idempotencyKey = `call-${callSid}-sms-klostermann-booking-link`;
          prixiVoiceSmsService.send({
            healthcareProviderId: KLOSTERMANN_HEALTHCARE_PROVIDER_ID,
            phoneNumber: fromNumber,
            message: KLOSTERMANN_SMS,
            idempotencyKey,
          }).then(result => {
            const logContext = { smsLogId: result.smsLogId, status: result.status, to: fromNumber };
            if (result.status === 'sent') {
              fastify.log.info(logContext, 'Klostermann booking SMS accepted by PriXi');
            } else {
              fastify.log.warn(logContext, 'Klostermann booking SMS has a non-final PriXi status');
            }
          }).catch(err => {
            const error = err instanceof Error ? { name: err.name, message: err.message } : { message: String(err) };
            fastify.log.error({ err: error, to: fromNumber }, 'Failed to send Klostermann booking SMS through PriXi');
          });
        }
      }

      twiml.hangup();
      return reply.type('text/xml').send(twiml.toString());
    }

    // New bots may be reached through the shared incoming webhook only when
    // Twilio's destination number exactly matches a number saved in that bot's
    // configuration. All existing production numbers remain on their current
    // fine-tuning flow, even if a configuration is saved incorrectly.
    const normalizedDedicatedNumber = normalizeSlovakPhoneAddress(body.To);
    const isProtectedProductionNumber = PROTECTED_PRODUCTION_TWILIO_NUMBERS.has(normalizedDedicatedNumber)
      || normalizedDedicatedNumber === normalizeSlovakPhoneAddress(novotnyVoiceBotPhoneNumber);
    if (body.To && !isProtectedProductionNumber) {
      const dedicatedDemoBot = await voiceBotConfigStore.findByInboundTwilioNumber(body.To);
      if (dedicatedDemoBot?.provider.mode === 'demo_mock') {
        fastify.log.info({ botId: dedicatedDemoBot.id, to: body.To }, 'Routing dedicated Twilio number to configured demo voice bot');
        const twiml = new VoiceResponse();
        twiml.redirect(`/voice/demo/${dedicatedDemoBot.id}/start`);
        return reply.type('text/xml').send(twiml.toString());
      }

      // EDS owns new production DID assignments. This lookup runs only after
      // every existing production and demo route, and only for direct calls
      // without a carrier ForwardedFrom value, so legacy customer routing is
      // not delayed or reinterpreted.
      if (!carrierForwardedFrom) {
        try {
          const resolvedConfig = await neurocentrumEdsService.resolveByInboundPhoneNumber(normalizedTo);
          if (resolvedConfig) {
            fastify.log.info(
              { clinicId: resolvedConfig.clinicId, assistantType: resolvedConfig.assistantType, to: normalizedTo },
              'Routing database-assigned Twilio number to production voice bot'
            );
            return startNeurocentrumVoiceBot(fastify, reply, body, normalizedTo);
          }
        } catch (error) {
          fastify.log.error(
            { err: error, to: body.To },
            'Failed to resolve an unrecognised direct Twilio number through EDS'
          );
        }
      }
    }

    // Dedicated Twilio numbers are authoritative routing keys. Carrier-provided
    // ForwardedFrom identifies the forwarding line, not the destination clinic.
    if (body.To === CELKOVA_PHONE_NUMBER) {
      forwardedFrom = CELKOVA_PHONE_NUMBER;
      fastify.log.info({ from: fromNumber, to: body.To, carrierForwardedFrom }, 'Applied dedicated Twilio number routing for MUDr. Celkova');
    } else if (body.To === BENOVA_BALOGHOVA_PHONE_NUMBER) {
      forwardedFrom = BENOVA_BALOGHOVA_PHONE_NUMBER;
      fastify.log.info({ from: fromNumber, to: body.To, carrierForwardedFrom }, 'Applied dedicated Twilio number routing for MUDr. Benova Baloghova');
    } else if (novotnyVoiceBotPhoneNumber && body.To === novotnyVoiceBotPhoneNumber) {
      forwardedFrom = novotnyVoiceBotPhoneNumber;
      fastify.log.info({ from: fromNumber, to: body.To, carrierForwardedFrom }, 'Applied dedicated Twilio number routing for MUDr. Novotny');
    } else if (isAkumedicinaDedicatedDestination) {
      forwardedFrom = AKUMEDICINA_ROUTING_PHONE_NUMBER;
      fastify.log.info({ from: fromNumber, to: body.To, carrierForwardedFrom }, 'Applied routing for Akumedicina MUDr. Ivana Sanderova');
    } else if (isHmirovaDedicatedDestination) {
      forwardedFrom = HMIROVA_ROUTING_PHONE_NUMBER;
      fastify.log.info({ from: fromNumber, to: body.To, carrierForwardedFrom }, 'Applied routing for Moj pediater MUDr. Lea Hmirova');
    } else if (
      isSkripkovaDedicatedDestination
      || isSkripkovaRoute(body.To)
      || (!isOtherDedicatedDestination && isSkripkovaRoute(carrierForwardedFrom))
    ) {
      forwardedFrom = SKRIPKOVA_ROUTING_PHONE_NUMBER;
      fastify.log.info({ from: fromNumber, to: body.To, carrierForwardedFrom }, 'Applied routing for MUDr. Skripkova');
    } else if (
      isZdrahalovaRoute(body.To)
      || (!isOtherDedicatedDestination && isZdrahalovaRoute(carrierForwardedFrom))
    ) {
      forwardedFrom = ZDRAHALOVA_ROUTING_PHONE_NUMBER;
      fastify.log.info({ from: fromNumber, to: body.To, carrierForwardedFrom }, 'Applied routing for MUDr. Zora Zdrahalova');
    } else if (
      isHmiraDedicatedDestination
      || isHmiraRoute(body.To)
      || isHmiraRoute(carrierForwardedFrom)
    ) {
      forwardedFrom = HMIRA_PHONE_NUMBER;
      fastify.log.info({ from: fromNumber, to: body.To, carrierForwardedFrom }, 'Applied routing for MDDr. Milos Hmira');
    } else if (
      isPopradOncologyDestination
      || (!isExistingDedicatedDestination && isPopradOncologyRoute(carrierForwardedFrom))
    ) {
      forwardedFrom = POPRAD_ONCOLOGY_PHONE_NUMBER;
      fastify.log.info({ from: fromNumber, to: body.To, carrierForwardedFrom }, 'Applied routing for Poprad clinical oncology department');
    } else if (
      isGyncentrumDedicatedDestination
      || normalizedTo === GYNCENTRUM_ROUTING_PHONE_NUMBER
      || (!isOtherDedicatedDestination && normalizedCarrierForwardedFrom === GYNCENTRUM_ROUTING_PHONE_NUMBER)
    ) {
      forwardedFrom = GYNCENTRUM_ROUTING_PHONE_NUMBER;
      fastify.log.info({ from: fromNumber, to: body.To, carrierForwardedFrom }, 'Applied protected routing for Gyncentrum Dolny Kubin');
    } else if (
      isPekarcikVipTelDestination
      || normalizedCarrierForwardedFrom === PEKARCIK_VIPTEL_PHONE_NUMBER
      || normalizedCarrierForwardedFrom === PEKARCIK_ROUTING_PHONE_NUMBER
    ) {
      forwardedFrom = PEKARCIK_ROUTING_PHONE_NUMBER;
      fastify.log.info({ from: fromNumber, to: body.To, carrierForwardedFrom }, 'Applied dedicated VipTel routing for Martin Pekarcik');
    } else if (isDobrovodskaRoute(body.To) || isDobrovodskaRoute(carrierForwardedFrom) || isDobrovodskaRoute(forwardedFrom) || !forwardedFrom) {
      if (isDobrovodskaRoute(body.To) || isDobrovodskaRoute(carrierForwardedFrom) || isDobrovodskaRoute(forwardedFrom)) {
        forwardedFrom = DOBROVODSKA_ROUTING_PHONE_NUMBER; // Hardcoded fallback for MUDr. Dobrovodska
        fastify.log.info({ from: fromNumber, to: body.To }, 'Applied hardcoded ForwardedFrom fallback for Dobrovodska');
      } else {
        fastify.log.error({ from: fromNumber, to: body.To }, '[CRITICAL ALERT] Missing ForwardedFrom header! The SIP Diversion header was dropped by the carrier. Routing cannot reliably identify the clinic.');
        forwardedFrom = '';
      }
    }

    fastify.log.info({ from: fromNumber, forwardedFrom }, 'Incoming voice call received');

    const twiml = new VoiceResponse();

    if (!forwardedFrom) {
      twiml.say({ language: 'sk-SK', voice: 'Google.sk-SK-Wavenet-A' as any }, 'Toto číslo je momentálne nedostupné.');
      twiml.reject();
      return reply.type('text/xml').send(twiml.toString());
    }

    try {
      const config = await prixiService.getConfig(forwardedFrom || fromNumber);
      assertClinicRoutingIsolation(config, forwardedFrom, novotnyVoiceBotPhoneNumber);

      if (
        normalizeSlovakPhoneAddress(forwardedFrom) === PEKARCIK_ROUTING_PHONE_NUMBER
        && !config.greetingMessage?.trim()
      ) {
        throw new Error('Blocked Pekarcik voice route because its configured greeting is missing');
      }

      const isCelkovaNumber = forwardedFrom === CELKOVA_PHONE_NUMBER;
      const isBenovaBaloghovaNumber = forwardedFrom === BENOVA_BALOGHOVA_PHONE_NUMBER;
      const isNovotnyNumber = Boolean(novotnyVoiceBotPhoneNumber) && forwardedFrom === novotnyVoiceBotPhoneNumber;
      const isHmiraNumber = isHmiraRoute(forwardedFrom);
      const isZdrahalovaNumber = isZdrahalovaRoute(forwardedFrom);
      const isSkripkovaNumber = isSkripkovaRoute(forwardedFrom);
      const isAkumedicinaNumber = isAkumedicinaRoute(forwardedFrom);
      const isHmirovaNumber = isHmirovaRoute(forwardedFrom);
      const isPopradOncologyNumber = isPopradOncologyRoute(forwardedFrom);
      const isGyncentrumNumber = isGyncentrumRoute(forwardedFrom);
      const isDobrovodskaNumber = isDobrovodskaRoute(forwardedFrom) || isDobrovodskaRoute(body.To) || isDobrovodskaRoute(carrierForwardedFrom);
      const isDobrovodskaVacation = isDobrovodskaNumber && isDobrovodskaVacationDay();
      const isDedicatedVoiceBotNumber = isCelkovaNumber || isBenovaBaloghovaNumber || isNovotnyNumber || isHmiraNumber || isZdrahalovaNumber || isSkripkovaNumber || isAkumedicinaNumber || isHmirovaNumber || isPopradOncologyNumber;

      if (isZdrahalovaNumber) {
        const availability = await resolveZdrahalovaCallAvailability(fastify);
        if (!availability.acceptingRequests) {
          if (hasZdrahalovaAudio(availability.closedAudio)) {
            playZdrahalovaAudio(twiml, request, availability.closedAudio);
          } else {
            fastify.log.error(
              { audioKey: availability.closedAudio },
              'MUDr. Zdrahalova closed-state audio is missing; using TTS fallback'
            );
            twiml.say(
              { language: 'sk-SK', voice: 'Google.sk-SK-Wavenet-A' as any },
              availability.closedMessage
            );
          }
          twiml.hangup();
          return reply.type('text/xml').send(twiml.toString());
        }
      }

      if (!isDedicatedVoiceBotNumber && !ivrService.shouldAllowCall(config, forwardedFrom)) {
        twiml.say({ language: 'sk-SK', voice: 'Google.sk-SK-Wavenet-A' as any }, 'Toto číslo je momentálne nedostupné.');
        twiml.reject();
        return reply.type('text/xml').send(twiml.toString());
      }

      const pediatricMode = isCelkovaNumber || isZdrahalovaNumber || isSkripkovaNumber || (!isBenovaBaloghovaNumber && !isNovotnyNumber && !isHmiraNumber && config.pediatricMode === true);
      const dentalMode = isNovotnyNumber || isHmiraNumber;
      const greeting = isSkripkovaNumber
        ? skripkovaBotConfig.copy.greeting
        : isHmirovaNumber
          ? hmirovaBotConfig.copy.greeting
          : isAkumedicinaNumber
            ? akumedicinaBotConfig.copy.greeting
            : isZdrahalovaNumber
              ? ZDRAHALOVA_PEDIATRIC_GREETING
              : isPopradOncologyNumber
                ? POPRAD_ONCOLOGY_GREETING
                : isGyncentrumNumber
                  ? gyncentrumBotConfig.copy.greeting
                  : (config.greetingMessage
                    || (isBenovaBaloghovaNumber
                      ? ORTHOPEDIC_GREETING
                      : isHmiraNumber
                        ? HMIRA_DENTAL_GREETING
                        : dentalMode
                          ? NOVOTNY_DENTAL_GREETING
                          : pediatricMode
                            ? PEDIATRIC_GREETING
                            : DEFAULT_GREETING));

      if (isDobrovodskaVacation) {
        twiml.say(
          { language: 'cs-CZ', voice: 'Google.cs-CZ-Wavenet-B' as any },
          DOBROVODSKA_VACATION_GREETING
        );
      } else if (isDobrovodskaNumber && existsSync(DOBROVODSKA_GREETING_FILE)) {
        twiml.play(`${getPublicBaseUrl(request)}/media/dobrovodska-1-greeting-v2.wav`);
      } else if (isHmiraNumber && existsSync(HMIRA_GREETING_FILE)) {
        twiml.play(`${getPublicBaseUrl(request)}/media/hmira-1-greeting-v1.wav`);
      } else if (isZdrahalovaNumber && hasZdrahalovaAudio('greeting')) {
        playZdrahalovaAudio(twiml, request, 'greeting');
      } else if (isSkripkovaNumber && existsSync(SKRIPKOVA_GREETING_FILE)) {
        twiml.play(`${getPublicBaseUrl(request)}${skripkovaBotConfig.copy.greetingAudioPath}`);
      } else if (isAkumedicinaNumber && existsSync(AKUMEDICINA_GREETING_FILE)) {
        twiml.play(`${getPublicBaseUrl(request)}${akumedicinaBotConfig.copy.greetingAudioPath}`);
      } else if (isHmirovaNumber && existsSync(HMIROVA_GREETING_FILE)) {
        twiml.play(`${getPublicBaseUrl(request)}${hmirovaBotConfig.copy.greetingAudioPath}`);
      } else if (isGyncentrumNumber) {
        for (const segment of gyncentrumBotConfig.copy.greetingSegments) {
          twiml.say(
            { language: 'sk-SK', voice: 'Google.sk-SK-Wavenet-A' as any },
            segment
          );
        }
      } else {
        twiml.say(
          { language: 'sk-SK', voice: 'Google.sk-SK-Wavenet-A' as any },
          greeting
        );
      }
      updateVoicemailDraft(body.CallSid, {
        fromNumber,
        forwardedFrom,
        pediatricMode,
        dentalMode,
      });
      twiml.record({
        action: `/voice/record-problem?forwardedFrom=${encodeURIComponent(forwardedFrom)}&pediatricMode=${pediatricMode}&dentalMode=${dentalMode}&dobrovodskaVacation=${isDobrovodskaVacation}`,
        playBeep: true,
        maxLength: 120,
        timeout: dentalMode || isZdrahalovaNumber || isSkripkovaNumber || isAkumedicinaNumber || isHmirovaNumber || isPopradOncologyNumber ? 3 : 10
      });

      return reply.type('text/xml').send(twiml.toString());
    } catch (err) {
      fastify.log.error(err, 'Error in /incoming');
      if (isZdrahalovaRoute(forwardedFrom) && hasZdrahalovaAudio('technicalError')) {
        playZdrahalovaAudio(twiml, request, 'technicalError');
        twiml.hangup();
      } else {
        twiml.say({ language: 'sk-SK', voice: 'Google.sk-SK-Wavenet-A' as any }, 'Momentálne máme technické problémy.');
        twiml.reject();
      }
      return reply.type('text/xml').send(twiml.toString());
    }
  });

  fastify.post('/record-problem', async (request: FastifyRequest, reply: FastifyReply) => {
    const body = request.body as Record<string, string>;
    const query = request.query as Record<string, string>;
    const problemUrl = body.RecordingUrl;
    const problemDuration = body.RecordingDuration || '0';
    const forwardedFrom = query.forwardedFrom || '';
    const pediatricMode = query.pediatricMode === 'true';
    const dentalMode = query.dentalMode === 'true';
    const draft = updateVoicemailDraft(body.CallSid, {
      fromNumber: body.From,
      forwardedFrom,
      pediatricMode,
      dentalMode,
      problemUrl: problemUrl || '',
      problemDuration,
    });

    const twiml = new VoiceResponse();
    if (body.Digits === 'hangup') {
      reply.type('text/xml').send(twiml.toString());
      const completedDraft = updateVoicemailDraft(body.CallSid, {
        callCompleted: true,
        callEndedAt: new Date().toISOString(),
      }) || draft;
      if (completedDraft) dispatchDraft(completedDraft);
      return;
    }

    const isDobrovodskaNumber = isDobrovodskaRoute(forwardedFrom);
    const isDobrovodskaVacation = isDobrovodskaNumber && query.dobrovodskaVacation === 'true';
    const isZdrahalovaNumber = isZdrahalovaRoute(forwardedFrom);
    const isSkripkovaNumber = isSkripkovaRoute(forwardedFrom);
    const isAkumedicinaNumber = isAkumedicinaRoute(forwardedFrom);
    const isHmirovaNumber = isHmirovaRoute(forwardedFrom);
    const isPopradOncologyNumber = isPopradOncologyRoute(forwardedFrom);
    if (isDobrovodskaNumber || dentalMode || isZdrahalovaNumber || isSkripkovaNumber || isAkumedicinaNumber || isHmirovaNumber || isPopradOncologyNumber) {
      const completedDraft = updateVoicemailDraft(body.CallSid, {
        callCompleted: true,
        callEndedAt: new Date().toISOString(),
      }) || draft;
      if (isDobrovodskaVacation) {
        twiml.say(
          { language: 'cs-CZ', voice: 'Google.cs-CZ-Wavenet-B' as any },
          DOBROVODSKA_VACATION_COMPLETION
        );
      } else if (isDobrovodskaNumber && existsSync(DOBROVODSKA_COMPLETION_FILE)) {
        twiml.play(`${getPublicBaseUrl(request)}/media/dobrovodska-2-completion-v2.wav`);
      } else if (isHmiraRoute(forwardedFrom) && existsSync(HMIRA_COMPLETION_FILE)) {
        twiml.play(`${getPublicBaseUrl(request)}/media/hmira-2-completion-v1.wav`);
      } else if (isZdrahalovaNumber && hasZdrahalovaAudio('completion')) {
        playZdrahalovaAudio(twiml, request, 'completion');
      } else if (isSkripkovaNumber && existsSync(SKRIPKOVA_COMPLETION_FILE)) {
        twiml.play(`${getPublicBaseUrl(request)}${skripkovaBotConfig.copy.completionAudioPath}`);
      } else if (isAkumedicinaNumber && existsSync(AKUMEDICINA_COMPLETION_FILE)) {
        twiml.play(`${getPublicBaseUrl(request)}${akumedicinaBotConfig.copy.completionAudioPath}`);
      } else if (isHmirovaNumber && existsSync(HMIROVA_COMPLETION_FILE)) {
        twiml.play(`${getPublicBaseUrl(request)}${hmirovaBotConfig.copy.completionAudioPath}`);
      } else {
        twiml.say(
          { language: 'sk-SK', voice: 'Google.sk-SK-Wavenet-A' as any },
          isDobrovodskaNumber
            ? 'Ďakujeme, vašu požiadavku sme zaznamenali. Ambulancia sa vám ozve najneskôr do 24 hodín. Dovidenia.'
            : isSkripkovaNumber
              ? skripkovaBotConfig.copy.completion
              : isHmirovaNumber
                ? hmirovaBotConfig.copy.completion
                : isAkumedicinaNumber
                  ? akumedicinaBotConfig.copy.completion
                  : isZdrahalovaNumber
                    ? ZDRAHALOVA_PEDIATRIC_COMPLETION
                    : isPopradOncologyNumber
                      ? POPRAD_ONCOLOGY_COMPLETION
                      : getDentalCompletion(forwardedFrom)
        );
      }
      twiml.hangup();
      reply.type('text/xml').send(twiml.toString());
      if (completedDraft) dispatchDraft(completedDraft);
      return;
    }

    if (draft?.callCompleted) dispatchDraft(draft);

    if (pediatricMode && !isDobrovodskaNumber) {
      twiml.say(
        { language: 'sk-SK', voice: 'Google.sk-SK-Wavenet-A' as any },
        getCelkovaTimeMessage()
      );
    }
    const namePrompt = pediatricMode
      ? 'Ďakujem. Teraz, prosím, uveďte meno a priezvisko dieťaťa, ktorého sa požiadavka týka. Po skončení stlačte ľubovoľné tlačidlo.'
      : 'Ďakujem. Teraz prosím uveďte vaše meno a priezvisko, a po skončení stlačte hociktoré tlačidlo.';
    twiml.say({ language: 'sk-SK', voice: 'Google.sk-SK-Wavenet-A' as any }, namePrompt);
    twiml.record({
      action: `/voice/record-name?problemUrl=${encodeURIComponent(problemUrl || '')}&problemDuration=${problemDuration}&forwardedFrom=${encodeURIComponent(forwardedFrom)}&pediatricMode=${pediatricMode}&dentalMode=${dentalMode}`,
      playBeep: true,
      maxLength: 20,
      timeout: 5
    });

    return reply.type('text/xml').send(twiml.toString());
  });

  fastify.post('/record-name', async (request: FastifyRequest, reply: FastifyReply) => {
    const body = request.body as Record<string, string>;
    const query = request.query as Record<string, string>;
    const nameUrl = body.RecordingUrl;
    const nameDuration = body.RecordingDuration || '0';
    const problemUrl = query.problemUrl || '';
    const problemDuration = query.problemDuration || '0';
    const forwardedFrom = query.forwardedFrom || '';
    const pediatricMode = query.pediatricMode === 'true';
    const dentalMode = query.dentalMode === 'true';
    const draft = updateVoicemailDraft(body.CallSid, {
      fromNumber: body.From,
      forwardedFrom,
      pediatricMode,
      dentalMode,
      problemUrl,
      problemDuration,
      nameUrl: nameUrl || '',
      nameDuration,
    });

    const twiml = new VoiceResponse();
    if (body.Digits === 'hangup') {
      reply.type('text/xml').send(twiml.toString());
      const completedDraft = updateVoicemailDraft(body.CallSid, {
        callCompleted: true,
        callEndedAt: new Date().toISOString(),
      }) || draft;
      if (completedDraft) dispatchDraft(completedDraft);
      return;
    }

    if (draft?.callCompleted) dispatchDraft(draft);

    const birthYearPrompt = pediatricMode
      ? 'Na záver, prosím, uveďte rok narodenia dieťaťa a stlačte ľubovoľné tlačidlo.'
      : 'Rozumiem. Na záver prosím uveďte váš rok narodenia a stlačte hociktoré tlačidlo.';
    twiml.say({ language: 'sk-SK', voice: 'Google.sk-SK-Wavenet-A' as any }, birthYearPrompt);
    twiml.record({
      action: `/voice/recording-complete?problemUrl=${encodeURIComponent(problemUrl)}&problemDuration=${problemDuration}&nameUrl=${encodeURIComponent(nameUrl || '')}&nameDuration=${nameDuration}&forwardedFrom=${encodeURIComponent(forwardedFrom)}&pediatricMode=${pediatricMode}&dentalMode=${dentalMode}`,
      playBeep: true,
      maxLength: 10,
      timeout: 5
    });

    return reply.type('text/xml').send(twiml.toString());
  });

  async function handleVoicemailBackground(
    fromNumber: string,
    forwardedFrom: string,
    nameUrl: string,
    birthYearUrl: string,
    problemUrl: string,
    durationSeconds: number,
    callStartedAt: string,
    callEndedAt: string,
    providerCallId: string,
    eventKey: string,
    pediatricMode: boolean,
    dentalMode: boolean
  ) {
    if (!claimVoiceEvent(eventKey)) {
      fastify.log.info({ providerCallId }, 'Duplicate voicemail webhook ignored in background');
      return;
    }

    try {
      const config = await prixiService.getConfig(forwardedFrom || fromNumber);
      assertClinicRoutingIsolation(config, forwardedFrom);

      try {
        const transcribeSafe = async (url: string, prompt: string) => {
          if (!url) return '';
          // Ensure URL ends with .mp3 to get the compressed format and avoid Twilio issues
          const finalUrl = url.includes('.mp3') || url.includes('.wav') ? url : `${url}.mp3`;
          try {
            return await sttService.transcribeAudioUrl(finalUrl, prompt);
          } catch (err) {
            fastify.log.error(err, `Transcription failed for URL: ${finalUrl}`);
            return ''; // Return empty string so other transcripts are not lost
          }
        };

        const [nameTranscript, rawBirthYearTranscript, problemTranscript] = await Promise.all([
          transcribeSafe(nameUrl, pediatricMode
            ? 'Krátka telefonická nahrávka v slovenčine. Volajúci uvádza meno a priezvisko dieťaťa.'
            : 'Krátka telefonická nahrávka v slovenčine. Volajúci uvádza meno a priezvisko pacienta.'),
          transcribeSafe(birthYearUrl, pediatricMode
            ? 'Krátka telefonická nahrávka v slovenčine. Volajúci uvádza rok narodenia dieťaťa.'
            : 'Krátka telefonická nahrávka v slovenčine. Volajúci uvádza rok narodenia pacienta.'),
          transcribeSafe(problemUrl, isDobrovodskaRoute(forwardedFrom)
            ? 'Telefonická požiadavka pacienta pre ambulanciu všeobecnej lekárky v češtine. Pacient môže uviesť svoje meno a následne zdravotnú alebo administratívnu požiadavku; zachovaj všetky údaje v prepise.'
            : isPopradOncologyRoute(forwardedFrom)
              ? 'Telefonická požiadavka pacienta pre oddelenie klinickej onkológie v slovenčine. Pacient môže na začiatku uviesť svoje meno; zachovaj všetky údaje v prepise.'
              : isSkripkovaRoute(forwardedFrom)
                ? 'Telefonická požiadavka volajúceho pre pediatrickú ambulanciu MUDr. Škripkovej v slovenčine. Volajúci uvádza svoje meno a dôvod volania v jednej odpovedi; zachovaj všetky údaje v prepise.'
                : isHmirovaRoute(forwardedFrom)
                  ? 'Telefonická požiadavka rodiča pre pediatrickú ambulanciu MUDr. Ley Hmírovej v slovenčine. Volajúci uvádza meno dieťaťa, rok jeho narodenia a dôvod volania v jednej odpovedi; zachovaj všetky údaje v prepise.'
                  : isAkumedicinaRoute(forwardedFrom)
                    ? 'Telefonická požiadavka pacienta pre ambulanciu MUDr. Ivany Šanderovej v slovenčine. Pacient uvádza meno, rok narodenia a dôvod volania v jednej odpovedi; zachovaj všetky údaje v prepise.'
                    : isZdrahalovaRoute(forwardedFrom)
                      ? 'Telefonická požiadavka rodiča pre pediatrickú ambulanciu v slovenčine. Rodič môže uviesť meno dieťaťa a následne zdravotnú alebo administratívnu požiadavku; zachovaj všetky údaje v prepise.'
                      : pediatricMode
                        ? 'Telefonická požiadavka rodiča pre pediatrickú ambulanciu v slovenčine.'
                        : dentalMode
                          ? 'Telefonická požiadavka pacienta pre zubnú ambulanciu v slovenčine. Pacient môže na začiatku uviesť svoje meno; zachovaj ho v prepise.'
                          : 'Telefonická požiadavka pacienta pre lekársku ambulanciu v slovenčine.')
        ]);
        const birthYearTranscript = normalizeBirthYearTranscript(rawBirthYearTranscript);

        const event: VoicemailRecordedEvent = {
          event: 'voicemail_recorded',
          clinicId: config.clinicId,
          phone: fromNumber,
          routingPhoneNumber: forwardedFrom,
          durationSeconds,
          callStartedAt,
          callEndedAt,
          providerCallId,
          nameUrl,
          birthYearUrl,
          problemUrl,
          nameTranscript,
          birthYearTranscript,
          problemTranscript: isZdrahalovaRoute(forwardedFrom)
            ? formatZdrahalovaProblemTranscript(problemTranscript)
            : problemTranscript
        };

        await prixiService.sendEvent(event, 3, eventKey);
        await notifyZdrahalovaByEmail(fastify, event);
        completeVoiceEvent(eventKey);
      } catch (err) {
        fastify.log.error(err, 'STT processing failed, sending event without transcript');
        const fallbackEvent: VoicemailRecordedEvent = {
          event: 'voicemail_recorded',
          clinicId: config.clinicId,
          phone: fromNumber,
          routingPhoneNumber: forwardedFrom,
          durationSeconds,
          callStartedAt,
          callEndedAt,
          providerCallId,
          nameUrl,
          birthYearUrl,
          problemUrl,
          nameTranscript: '',
          birthYearTranscript: '',
          problemTranscript: ''
        };

        try {
          await prixiService.sendEvent(fallbackEvent, 3, eventKey);
          await notifyZdrahalovaByEmail(fastify, fallbackEvent);
          completeVoiceEvent(eventKey);
        } catch (reportErr) {
          failVoiceEvent(eventKey);
          fastify.log.error(reportErr, 'Failed to report fallback voicemail event');
        }
      }

    } catch (err) {
      failVoiceEvent(eventKey);
      fastify.log.error(err, 'Failed to process recording complete');
    }
  }

  fastify.post('/recording-complete', async (request: FastifyRequest, reply: FastifyReply) => {
    const body = request.body as Record<string, string>;
    const query = request.query as Record<string, string>;

    const birthYearUrl = body.RecordingUrl;
    const nameUrl = query.nameUrl || '';
    const problemUrl = query.problemUrl || '';
    const forwardedFrom = query.forwardedFrom || '';
    const pediatricMode = query.pediatricMode === 'true';
    const dentalMode = query.dentalMode === 'true';

    const fromNumber = body.From;
    const providerCallId = body.CallSid;

    const nameDuration = query.nameDuration || '0';
    const problemDuration = query.problemDuration || '0';
    const birthYearDuration = body.RecordingDuration || '0';
    const draft = updateVoicemailDraft(providerCallId, {
      fromNumber,
      forwardedFrom,
      pediatricMode,
      dentalMode,
      problemUrl,
      problemDuration,
      nameUrl,
      nameDuration,
      birthYearUrl: birthYearUrl || '',
      birthYearDuration,
      callCompleted: true,
      callEndedAt: new Date().toISOString(),
    });

    fastify.log.info({ from: fromNumber, problemUrl }, 'Voicemail recording complete');

    const twiml = new VoiceResponse();
    const isDobrovodskaNumber = isDobrovodskaRoute(forwardedFrom);
    if (isDobrovodskaNumber && existsSync(DOBROVODSKA_COMPLETION_FILE)) {
      twiml.play(`${getPublicBaseUrl(request)}/media/dobrovodska-2-completion-v2.wav`);
    } else if (isHmiraRoute(forwardedFrom) && existsSync(HMIRA_COMPLETION_FILE)) {
      twiml.play(`${getPublicBaseUrl(request)}/media/hmira-2-completion-v1.wav`);
    } else {
      const completionMessage = pediatricMode
        ? 'Ďakujeme, vašu požiadavku sme zaznamenali. Ambulancia sa vám po jej spracovaní ozve na telefónne číslo, z ktorého voláte. Dovidenia.'
        : dentalMode
          ? getDentalCompletion(forwardedFrom)
          : 'Rozumiem, vaša požiadavka je zaznamenaná, ambulancia sa vám po jej prijatí ozve. Ďakujeme a dovidenia.';
      twiml.say({ language: 'sk-SK', voice: 'Google.sk-SK-Wavenet-A' as any }, completionMessage);
    }
    twiml.hangup();

    // Return XML to Twilio immediately to prevent timeouts
    reply.type('text/xml').send(twiml.toString());

    if (draft) dispatchDraft(draft);
  });

  fastify.post('/call-status', async (request: FastifyRequest, reply: FastifyReply) => {
    const body = request.body as Record<string, string>;
    const terminalStatuses = new Set(['completed', 'canceled', 'failed', 'busy', 'no-answer']);

    reply.code(204).send();

    if (!terminalStatuses.has(body.CallStatus) || !body.CallSid) return;

    const draft = updateVoicemailDraft(body.CallSid, {
      fromNumber: body.From || getVoicemailDraft(body.CallSid)?.fromNumber || '',
      callCompleted: true,
      callEndedAt: new Date().toISOString(),
    });

    if (draft?.problemUrl) {
      dispatchDraft(draft);
    }

    finalizeAbandonedVadkertiCall(fastify, body.CallSid, new Date().toISOString());
    finalizeAbandonedNeurocentrumCall(body.CallSid);
    finalizeAbandonedDemoCall(body.CallSid, body.CallStatus);
    finalizeAbandonedElisseaCall(fastify, body.CallSid, new Date().toISOString());
    finalizeAbandonedKollarCall(fastify, body.CallSid, new Date().toISOString());
    finalizeAbandonedKutakovaCall(body.CallSid);
    finalizeDentbodyCall(body.CallSid);
    finalizeAbandonedMalakovaCall(fastify, body.CallSid, new Date().toISOString());
    finalizeAbandonedNimalaCall(fastify, body.CallSid, new Date().toISOString());
    await finalizeAbandonedStefancikCall(fastify, body.CallSid);
    await finalizeAbandonedLenerovaCall(fastify, body.CallSid, new Date().toISOString());
  });
}
