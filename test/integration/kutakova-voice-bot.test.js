const test = require('node:test');
const assert = require('node:assert/strict');
const twilio = require('twilio');

process.env.NODE_ENV = 'test';
process.env.TWILIO_AUTH_TOKEN = process.env.TWILIO_AUTH_TOKEN || 'test-auth-token';

const app = require('../../src/app').default;
const { neurocentrumEdsService } = require('../../src/services/neurocentrum-eds.service');
const { kutakovaSessionService } = require('../../src/services/kutakova-session.service');
const { prixiService } = require('../../src/services/prixi.service');
const { prixiVoiceSmsService } = require('../../src/services/prixi-voice-sms.service');

const originalSendPatientRequest = neurocentrumEdsService.sendPatientRequest.bind(neurocentrumEdsService);
const originalGetVoiceAssistantConfig = prixiService.getVoiceAssistantConfig.bind(prixiService);
const originalSendSms = prixiVoiceSmsService.send.bind(prixiVoiceSmsService);
let sentEvents = [];
let sentSms = [];
let runtimeConfig;

function signature(url, params) {
  return twilio.getExpectedTwilioSignature(process.env.TWILIO_AUTH_TOKEN, url, params);
}

async function post(endpoint, params) {
  const url = `https://127.0.0.1:3000${endpoint}`;
  return app.inject({
    method: 'POST',
    url: endpoint,
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      host: '127.0.0.1:3000',
      'x-forwarded-proto': 'https',
      'x-twilio-signature': signature(url, params),
    },
    payload: new URLSearchParams(params).toString(),
  });
}

function incoming(callSid) {
  return post('/voice/incoming', {
    From: '+421905111222',
    To: '+420910924343',
    CallSid: callSid,
  });
}

function answer(callSid, speech) {
  return post('/voice/kutakova/answer', {
    From: '+421905111222',
    To: '+420910924343',
    CallSid: callSid,
    SpeechResult: speech,
  });
}

async function provideSlovakPatient(callSid) {
  assert.match((await answer(callSid, 'Jana Nováková')).body, /celý dátum narodenia/);
  assert.match((await answer(callSid, '12. 4. 1985')).body, /zdravotnej poisťovni/);
  assert.match((await answer(callSid, 'Dôvera')).body, /obec alebo mesto/);
  return answer(callSid, 'Bratislava');
}

test.beforeEach(() => {
  sentEvents = [];
  sentSms = [];
  runtimeConfig = {
    clinicId: '158',
    healthcareProviderId: 158,
    voiceBotEnabled: true,
    enabled: true,
    assistantType: 'kutakova',
    timezone: 'Europe/Bratislava',
    availability: { status: 'open', message: null },
    maxConcurrentCalls: 20,
    messages: {
      greeting: 'Konfigurované uvítanie ambulancie doktorky Kutákovej.',
      afterHours: 'Konfigurovaná hláška mimo ordinačných hodín.',
      technical: 'Konfigurovaná technická chyba.',
      urgent: 'Konfigurovaná urgentná hláška.',
      completion: 'Konfigurované potvrdenie.',
    },
  };
  kutakovaSessionService.resetForTests();
  prixiService.getVoiceAssistantConfig = async phoneNumber => {
    assert.equal(phoneNumber, '+420910924343');
    return runtimeConfig;
  };
  neurocentrumEdsService.sendPatientRequest = async event => {
    sentEvents.push(event);
    return 'created';
  };
  prixiVoiceSmsService.send = async input => {
    sentSms.push(input);
    return { smsLogId: 123, status: 'sent' };
  };
});

test.after(async () => {
  neurocentrumEdsService.sendPatientRequest = originalSendPatientRequest;
  prixiService.getVoiceAssistantConfig = originalGetVoiceAssistantConfig;
  prixiVoiceSmsService.send = originalSendSms;
  await app.close();
});

test('registracia noveho pacienta sa ulozi pod presnym typom', async () => {
  const callSid = 'CA-KUTAKOVA-REGISTRATION-000000000001';
  const start = await incoming(callSid);
  assert.equal(start.statusCode, 200);
  assert.match(start.body, /Pre slovenčinu/);
  assert.match(start.body, /For English/);

  const language = await answer(callSid, 'slovensky');
  assert.match(language.body, /ambulancie všeobecnej lekárky/);
  assert.match(language.body, /Súhlasíte/);
  assert.match((await answer(callSid, 'áno')).body, /registráciu/);
  assert.match((await answer(callSid, '1')).body, /meno a priezvisko/);

  const summary = await provideSlovakPatient(callSid);
  assert.match(summary.body, /Typ požiadavky Registrácia nového pacienta/);
  assert.match(summary.body, /Meno Jana Nováková/);
  assert.equal(sentEvents.length, 0);

  const completed = await answer(callSid, 'áno');
  assert.match(completed.body, /bezpečne zaznamenali/);
  assert.equal(sentEvents.length, 1);
  assert.equal(sentEvents[0].clinicId, '158');
  assert.equal(sentEvents[0].patient.existingPatient, false);
  assert.equal(sentEvents[0].patient.birthDate, '1985-04-12');
  assert.equal(sentEvents[0].request.type, 'registration');
  assert.match(sentEvents[0].request.detail, /^Typ požiadavky: Registrácia nového pacienta\./);
  assert.match(sentEvents[0].request.detail, /Jazyk hovoru: SK\./);
  assert.match(sentEvents[0].request.detail, /Poisťovňa: Dôvera\./);
  assert.deepEqual(sentSms, [{
    healthcareProviderId: 158,
    phoneNumber: '+421905111222',
    message: 'MUDr. Kutakova: Vasa telefonicka poziadavka bola prijata. Ambulancia ju spracuje a v pripade potreby vas bude kontaktovat. PriXi',
    idempotencyKey: `call-${callSid}-sms-kutakova-request-confirmation-sk`,
  }]);
  assert.ok(sentSms[0].message.length <= 160);
});

test('recept sa ulozi pod presnym podtypom a zachova ho v detaile', async () => {
  const callSid = 'CA-KUTAKOVA-PRESCRIPTION-0000000000001';
  await incoming(callSid);
  await answer(callSid, 'slovensky');
  await answer(callSid, 'áno');
  assert.match((await answer(callSid, '3')).body, /dlhodobo užívaný liek/);
  assert.match((await answer(callSid, '1')).body, /Ktorý liek/);
  await answer(callSid, 'Concor');
  await answer(callSid, 'päť miligramov');
  await answer(callSid, 'jedna tableta ráno');
  assert.match((await answer(callSid, 'kardiológ')).body, /meno a priezvisko/);
  await provideSlovakPatient(callSid);
  await answer(callSid, 'áno');

  assert.equal(sentEvents.length, 1);
  assert.equal(sentEvents[0].request.type, 'long_term_medication');
  assert.match(sentEvents[0].request.detail, /^Typ požiadavky: Recept na dlhodobo užívaný liek\./);
  assert.match(sentEvents[0].request.detail, /Ktorý liek potrebujete predpísať\?: Concor/);
  assert.equal(sentEvents[0].patient.existingPatient, true);
  assert.equal(sentSms.length, 1);
});

test('akutna poziadavka sa mimo ordinacnych hodin normalne zaznamena pod presnym typom', async () => {
  runtimeConfig.availability = { status: 'outside_hours', message: 'Konfigurovaná hláška mimo ordinačných hodín.' };
  const callSid = 'CA-KUTAKOVA-AFTER-HOURS-000000000001';
  await incoming(callSid);
  const language = await answer(callSid, 'slovensky');
  assert.match(language.body, /mimo ordinačných hodín/);
  assert.match(language.body, /Súhlasíte/);

  await answer(callSid, 'áno');
  await answer(callSid, '2');
  assert.match((await answer(callSid, '1')).body, /Opíšte vlastnými slovami/);
  assert.match((await answer(callSid, 'Dva dni ma bolí hrdlo, mám teplotu a Paralen trochu pomohol')).body, /meno a priezvisko/);
  await provideSlovakPatient(callSid);
  await answer(callSid, 'áno');

  assert.equal(sentEvents.length, 1);
  assert.equal(sentEvents[0].request.type, 'acute_exam');
  assert.match(sentEvents[0].request.detail, /^Typ požiadavky: Akútne vyšetrenie\./);
  assert.match(sentEvents[0].request.detail, /Dva dni ma bolí hrdlo/);
  assert.equal(sentSms.length, 1);
});

test('pri slovenskej poziadavke s prilohou posle jednosegmentovu SMS a nevytvori duplicitny EDS zaznam', async () => {
  const callSid = 'CA-KUTAKOVA-ATTACHMENT-SK-000000000001';
  await incoming(callSid);
  await answer(callSid, 'slovensky');
  await answer(callSid, 'áno');
  await answer(callSid, '2');
  assert.match((await answer(callSid, '4')).body, /priložiť lekársku správu/);
  const response = await answer(callSid, 'áno');

  assert.match(response.body, /poslali v SMS/);
  assert.equal(sentEvents.length, 0);
  assert.equal(sentSms.length, 1);
  assert.deepEqual(sentSms[0], {
    healthcareProviderId: 158,
    phoneNumber: '+421905111222',
    message: 'MUDr. Kutakova: Lekarsku spravu prilozte cez PriXi: https://prixi.sk/ordinacia/196/bot?fontSize=16&locale=sk&parent_url=https%3A%2F%2Fkafit.sk%2F',
    idempotencyKey: `call-${callSid}-sms-kutakova-attachment-sk`,
  });
  assert.equal(sentSms[0].message.length, 145);
  assert.equal(kutakovaSessionService.get(callSid), undefined);
});

test('pri anglickej poziadavke s prilohou posle anglicku SMS do 160 znakov', async () => {
  const callSid = 'CA-KUTAKOVA-ATTACHMENT-EN-000000000001';
  await incoming(callSid);
  await answer(callSid, 'English');
  await answer(callSid, 'yes');
  await answer(callSid, '2');
  await answer(callSid, '4');
  const response = await answer(callSid, 'yes');

  assert.match(response.body, /sent you a link/);
  assert.equal(sentEvents.length, 0);
  assert.equal(sentSms.length, 1);
  assert.equal(sentSms[0].message, 'MUDr. Kutakova: Attach your medical report in PriXi: https://prixi.sk/ordinacia/196/bot?fontSize=16&locale=en&parent_url=https%3A%2F%2Fkafit.sk%2F');
  assert.equal(sentSms[0].message.length, 146);
});

test('bez suhlasu bot neodosle EDS udalost ani SMS', async () => {
  const callSid = 'CA-KUTAKOVA-NO-CONSENT-000000000001';
  await incoming(callSid);
  await answer(callSid, 'slovensky');
  const response = await answer(callSid, 'nie');

  assert.match(response.body, /Bez vášho súhlasu údaje nezaznamenáme/);
  assert.equal(sentEvents.length, 0);
  assert.equal(sentSms.length, 0);
  assert.equal(kutakovaSessionService.get(callSid), undefined);
});

test('bot nepotvrdi ulozenie ked EDS zapis zlyha', async () => {
  neurocentrumEdsService.sendPatientRequest = async () => {
    throw new Error('EDS unavailable');
  };
  const callSid = 'CA-KUTAKOVA-EDS-FAILURE-000000000001';
  await incoming(callSid);
  await answer(callSid, 'slovensky');
  await answer(callSid, 'áno');
  await answer(callSid, '1');
  await provideSlovakPatient(callSid);
  const response = await answer(callSid, 'áno');

  assert.match(response.body, /nepodarilo vašu požiadavku bezpečne uložiť/);
  assert.doesNotMatch(response.body, /bezpečne zaznamenali/);
  assert.equal(sentSms.length, 0);
});

test('zlyhanie potvrdzujucej SMS nezmeni uspesne ulozenu poziadavku na chybu', async () => {
  prixiVoiceSmsService.send = async () => {
    throw new Error('SMS unavailable');
  };
  const callSid = 'CA-KUTAKOVA-SMS-FAILURE-000000000001';
  await incoming(callSid);
  await answer(callSid, 'slovensky');
  await answer(callSid, 'áno');
  await answer(callSid, '1');
  await provideSlovakPatient(callSid);
  const response = await answer(callSid, 'áno');

  assert.match(response.body, /bezpečne zaznamenali/);
  assert.doesNotMatch(response.body, /nepodarilo vašu požiadavku bezpečne uložiť/);
  assert.equal(sentEvents.length, 1);
});
