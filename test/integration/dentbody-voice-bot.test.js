const test = require('node:test');
const assert = require('node:assert/strict');
const twilio = require('twilio');

process.env.NODE_ENV = 'test';
process.env.TWILIO_AUTH_TOKEN = process.env.TWILIO_AUTH_TOKEN || 'test-auth-token';
const app = require('../../src/app').default;
const { prixiService } = require('../../src/services/prixi.service');
const { dentbodyAudioFileNames } = require('../../src/config/dentbody-audio.config');
const { dentbodyCallRecordingService } = require('../../src/services/dentbody-call-recording.service');
const { dentbodyHandoffAvailabilityService } = require('../../src/services/dentbody-handoff.service');
const { dentbodySessionService } = require('../../src/services/dentbody-session.service');

const originalGetConfig = prixiService.getConfig.bind(prixiService);
const originalRecordingConfiguration = dentbodyCallRecordingService.configuration;
const originalRecordingStart = dentbodyCallRecordingService.start;
const originalRecordingStop = dentbodyCallRecordingService.stop;
const originalHandoffAvailability = dentbodyHandoffAvailabilityService.isAvailable;
const disabledRecordingConfiguration = () => ({
  requested: false,
  ready: false,
  missingVariables: [],
});

dentbodyCallRecordingService.configuration = disabledRecordingConfiguration;
dentbodyHandoffAvailabilityService.isAvailable = () => false;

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

async function incoming(callSid) {
  return post('/voice/incoming', {
    CallSid: callSid,
    From: '+421905111222',
    To: '+420910923269',
  });
}

async function answer(callSid, value, digits = false) {
  return post('/voice/dentbody/answer', {
    CallSid: callSid,
    From: '+421905111222',
    [digits ? 'Digits' : 'SpeechResult']: value,
  });
}

test.before(async () => {
  await app.ready();
});

test.after(async () => {
  prixiService.getConfig = originalGetConfig;
  dentbodyCallRecordingService.configuration = originalRecordingConfiguration;
  dentbodyCallRecordingService.start = originalRecordingStart;
  dentbodyCallRecordingService.stop = originalRecordingStop;
  dentbodyHandoffAvailabilityService.isAvailable = originalHandoffAvailability;
  await app.close();
});

test('produkčný DID spustí prirodzený Dentbody informačný flow', async () => {
  const response = await incoming('CA-DENTBODY-ROUTE-0000000000000001');

  assert.equal(response.statusCode, 200);
  assert.match(response.body, /<Play>https:\/\/127\.0\.0\.1:3000\/media\/dentbody-01-greeting-v3\.wav<\/Play>/);
  assert.doesNotMatch(response.body, /<Say/);
  assert.match(response.body, /action="\/voice\/dentbody\/answer"/);
  assert.match(response.body, /input="speech dtmf"/);
  assert.match(response.body, /timeout="4"/);
  assert.match(response.body, /speechTimeout="1"/);
  assert.ok(response.body.indexOf('<Play') < response.body.indexOf('<Gather'));
  assert.doesNotMatch(response.body, /Kollára|Elissea|Vadkerti/);
});

test('dočasné nahrávanie oznámi pacientovi účel a spustí iba Dentbody recording', async () => {
  const previousAccountSid = process.env.TWILIO_ACCOUNT_SID;
  const startedCallSids = [];

  process.env.TWILIO_ACCOUNT_SID = 'test-account-sid';
  dentbodyCallRecordingService.configuration = () => ({
    requested: true,
    ready: true,
    missingVariables: [],
  });
  dentbodyCallRecordingService.start = async callSid => {
    startedCallSids.push(callSid);
    return { status: 'started', recordingSid: 'RE-test', attempts: 1 };
  };

  try {
    const response = await incoming('CA-DENTBODY-RECORDING-000000000001');

    assert.equal(response.statusCode, 200);
    assert.match(response.body, /<Say[^>]*>Tento hovor sa nahráva na účely kontroly kvality a zlepšovania služby PriXi\.<\/Say>/);
    assert.match(response.body, /dentbody-01-greeting-v3\.wav/);
    assert.ok(response.body.indexOf('<Say') < response.body.indexOf('dentbody-01-greeting-v3.wav'));
    assert.deepEqual(startedCallSids, ['CA-DENTBODY-RECORDING-000000000001']);
  } finally {
    dentbodyCallRecordingService.configuration = disabledRecordingConfiguration;
    dentbodyCallRecordingService.start = originalRecordingStart;
    if (previousAccountSid === undefined) delete process.env.TWILIO_ACCOUNT_SID;
    else process.env.TWILIO_ACCOUNT_SID = previousAccountSid;
  }
});

test('všetkých 42 aktívnych Dentbody nahrávok je dostupných v Twilio WAV formáte', async () => {
  assert.equal(dentbodyAudioFileNames.length, 42);

  for (const audioFileName of dentbodyAudioFileNames) {
    const response = await app.inject({ method: 'GET', url: `/media/${audioFileName}` });
    assert.equal(response.statusCode, 200, audioFileName);
    assert.match(response.headers['content-type'], /^audio\/wav/, audioFileName);
    assert.equal(response.headers['cache-control'], 'public, max-age=31536000, immutable', audioFileName);

    const wav = response.rawPayload;
    assert.equal(wav.subarray(0, 4).toString('ascii'), 'RIFF', audioFileName);
    assert.equal(wav.subarray(8, 12).toString('ascii'), 'WAVE', audioFileName);
    const fmtOffset = wav.indexOf(Buffer.from('fmt '));
    assert.ok(fmtOffset >= 0, `${audioFileName}: missing fmt chunk`);
    assert.equal(wav.readUInt16LE(fmtOffset + 8), 7, `${audioFileName}: expected G.711 mu-law`);
    assert.equal(wav.readUInt16LE(fmtOffset + 10), 1, `${audioFileName}: expected mono`);
    assert.equal(wav.readUInt32LE(fmtOffset + 12), 8000, `${audioFileName}: expected 8 kHz`);
  }
});

test('žiadosť o zopakovanie e-mailu prehrá iba pomalú e-mailovú nahrávku', async () => {
  const callSid = 'CA-DENTBODY-REPEAT-EMAIL-000000001';
  await incoming(callSid);
  await answer(callSid, 'Aký je váš kontakt?');
  const response = await answer(callSid, 'Zopakujte mi e-mailovú adresu');

  assert.match(response.body, /dentbody-43-email-repeat-v1\.wav/);
  assert.doesNotMatch(response.body, /dentbody-11-address-v1\.wav/);
  assert.doesNotMatch(response.body, /dentbody-20-contact-v2\.wav/);
  assert.match(response.body, /dentbody-02-follow-up-v1\.wav/);
});

test('otázka kde sa nachádza ambulancia dostane konkrétnu adresu', async () => {
  const callSid = 'CA-DENTBODY-ADDRESS-00000000000001';
  await incoming(callSid);
  const response = await answer(callSid, 'Kde sa nachádza ambulancia?');

  assert.match(response.body, /dentbody-11-address-v1\.wav/);
  assert.match(response.body, /dentbody-02-follow-up-v1\.wav/);
  assert.doesNotMatch(response.body, /dentbody-04-retry-v1\.wav|dentbody-05-fallback-v1\.wav/);
});

test('zdvorilostné slovo uprostred otázky nezabráni odpovedi s adresou', async () => {
  const callSid = 'CA-DENTBODY-POLITE-ADDRESS-00000001';
  await incoming(callSid);
  const response = await answer(callSid, 'Kde sa prosím nachádza ambulancia?');

  assert.match(response.body, /dentbody-11-address-v1\.wav/);
  assert.doesNotMatch(response.body, /dentbody-04-retry-v1\.wav/);
});

test('otázka na poschodie povie prvé poschodie aj potvrdenú adresu', async () => {
  const callSid = 'CA-DENTBODY-FLOOR-000000000000001';
  await incoming(callSid);
  const response = await answer(callSid, 'Na ktorom poschodí vás nájdem?');

  assert.match(response.body, /dentbody-12-floor-v1\.wav/);
  assert.doesNotMatch(response.body, /dentbody-04-retry-v1\.wav/);
});

test('objednanie a žiadanka dostanú obe schválené odpovede bez rezervácie', async () => {
  const callSid = 'CA-DENTBODY-BOOKING-00000000000001';
  await incoming(callSid);
  const response = await answer(callSid, 'Musím sa objednať a potrebujem žiadanku?');

  assert.match(response.body, /dentbody-09-appointment-v1\.wav/);
  assert.match(response.body, /dentbody-10-referral-v1\.wav/);
  assert.match(response.body, /dentbody-02-follow-up-v1\.wav/);
  assert.match(response.body, /<Gather/);
  assert.doesNotMatch(response.body, /dentbody-06-closing-v1\.wav/);
});

test('nepochopená otázka ponúkne krátky číselný fallback', async () => {
  const callSid = 'CA-DENTBODY-RETRY-000000000000001';
  await incoming(callSid);
  const response = await answer(callSid, 'modrá obloha');

  assert.match(response.body, /dentbody-04-retry-v2\.wav/);
  assert.match(response.body, /<Gather[^>]*bargeIn="true"[^>]*>[\s\S]*dentbody-04-retry-v2\.wav[\s\S]*<\/Gather>/);
  assert.ok(response.body.indexOf('<Gather') < response.body.indexOf('dentbody-04-retry-v2.wav'));
});

test('počas dostupnosti fallback menu ponúkne spojenie s pracovníkom ako voľbu šesť', async () => {
  dentbodyHandoffAvailabilityService.isAvailable = () => true;
  try {
    const callSid = 'CA-DENTBODY-HANDOFF-MENU-00000001';
    await incoming(callSid);
    const response = await answer(callSid, 'modrá obloha');

    assert.match(response.body, /dentbody-04-retry-v2\.wav/);
    assert.match(response.body, /Pre spojenie s pracovníkom stlačte šestku\./);
    assert.match(response.body, /<Gather[^>]*bargeIn="true"[^>]*>[\s\S]*stlačte šestku[\s\S]*<\/Gather>/);
  } finally {
    dentbodyHandoffAvailabilityService.isAvailable = () => false;
  }
});

test('voľba šesť prepojí hovor cez potvrdenie pracovníka jednotkou', async () => {
  dentbodyHandoffAvailabilityService.isAvailable = () => true;
  const callSid = 'CA-DENTBODY-HANDOFF-OPEN-000000001';
  try {
    await incoming(callSid);
    const transfer = await answer(callSid, '6', true);

    assert.match(transfer.body, /Rozumiem\. Prepojím vás na pracovníka\./);
    assert.match(transfer.body, /<Dial[^>]*action="\/voice\/dentbody\/handoff-complete"/);
    assert.match(transfer.body, /answerOnBridge="true"/);
    assert.match(transfer.body, /callerId="\+420910923269"/);
    assert.match(transfer.body, /timeout="18"/);
    assert.match(transfer.body, /<Number[^>]*handoff-screen\?parentCallSid=CA-DENTBODY-HANDOFF-OPEN-000000001[^>]*>\+421910131513<\/Number>/);

    const screen = await post(`/voice/dentbody/handoff-screen?parentCallSid=${callSid}`, {
      CallSid: 'CA-DENTBODY-HANDOFF-CHILD-0000001',
    });
    assert.match(screen.body, /Prichádzajúci hovor z Dentbody voice bota/);
    assert.match(screen.body, /<Gather[^>]*input="dtmf"[^>]*numDigits="1"[^>]*timeout="6"/);
    assert.match(screen.body, /<Hangup/);

    const accepted = await post(`/voice/dentbody/handoff-accept?parentCallSid=${callSid}`, {
      CallSid: 'CA-DENTBODY-HANDOFF-CHILD-0000001',
      Digits: '1',
    });
    assert.match(accepted.body, /Spájam vás s volajúcim\./);
    assert.doesNotMatch(accepted.body, /<Hangup/);

    const completed = await post('/voice/dentbody/handoff-complete', {
      CallSid: callSid,
      DialCallStatus: 'completed',
    });
    assert.match(completed.body, /dentbody-06-closing-v1\.wav/);
    assert.match(completed.body, /<Hangup/);
  } finally {
    dentbodyHandoffAvailabilityService.isAvailable = () => false;
  }
});

test('pred prepojením zastaví aktívne diagnostické nahrávanie', async () => {
  dentbodyHandoffAvailabilityService.isAvailable = () => true;
  const stopped = [];
  dentbodyCallRecordingService.stop = async (callSid, recordingSid) => {
    stopped.push({ callSid, recordingSid });
  };
  const callSid = 'CA-DENTBODY-HANDOFF-RECORDING-0001';
  try {
    await incoming(callSid);
    const session = dentbodySessionService.get(callSid);
    session.recordingStatus = 'active';
    session.recordingSid = 'RE0123456789abcdef0123456789abcdef';
    dentbodySessionService.save(session);

    const response = await answer(callSid, 'Spojte ma prosím s človekom');

    assert.match(response.body, /<Dial/);
    assert.deepEqual(stopped, [{
      callSid,
      recordingSid: 'RE0123456789abcdef0123456789abcdef',
    }]);
    assert.equal(dentbodySessionService.get(callSid).recordingStatus, 'stopped');
  } finally {
    dentbodyCallRecordingService.stop = originalRecordingStop;
    dentbodyHandoffAvailabilityService.isAvailable = () => false;
  }
});

test('neúspešný transfer vráti pacienta k botovi a druhý pokus už nerozvolá mobil', async () => {
  dentbodyHandoffAvailabilityService.isAvailable = () => true;
  const callSid = 'CA-DENTBODY-HANDOFF-NOANSWER-0001';
  try {
    await incoming(callSid);
    const transfer = await answer(callSid, 'Chcem hovoriť s pracovníkom');
    assert.match(transfer.body, /<Dial/);

    const noAnswer = await post('/voice/dentbody/handoff-complete', {
      CallSid: callSid,
      DialCallStatus: 'no-answer',
    });
    assert.match(noAnswer.body, /Pracovník momentálne nemôže prijať hovor/);
    assert.match(noAnswer.body, /<Gather/);
    assert.doesNotMatch(noAnswer.body, /<Dial/);

    const repeated = await answer(callSid, 'Prepojte ma znovu na človeka');
    assert.match(repeated.body, /už v tomto hovore nepodarilo zastihnúť/);
    assert.match(repeated.body, /<Gather/);
    assert.doesNotMatch(repeated.body, /<Dial/);
  } finally {
    dentbodyHandoffAvailabilityService.isAvailable = () => false;
  }
});

test('mimo dostupnosti požiadavku na človeka vysvetlí a pokračuje s botom', async () => {
  const callSid = 'CA-DENTBODY-HANDOFF-CLOSED-0000001';
  await incoming(callSid);
  const response = await answer(callSid, 'Prepojte ma na recepciu');

  assert.match(response.body, /Telefonické spojenie s pracovníkom je dostupné/);
  assert.match(response.body, /v piatok od siedmej tridsať do trinástej/);
  assert.match(response.body, /<Gather/);
  assert.doesNotMatch(response.body, /<Dial/);
});

test('číselná voľba päť prehrá novú informáciu o platbe a cenníku', async () => {
  const callSid = 'CA-DENTBODY-DTMF-PAYMENT-000000001';
  await incoming(callSid);
  const response = await answer(callSid, '5', true);

  assert.match(response.body, /dentbody-44-payment-pricing-v1\.wav/);
  assert.doesNotMatch(response.body, /dentbody-14-payment-v1\.wav|dentbody-21-pricing-v2\.wav/);
  assert.match(response.body, /dentbody-02-follow-up-v1\.wav/);
});

test('číselný fallback pre snímky vysvetlí oba spôsoby výstupu', async () => {
  const callSid = 'CA-DENTBODY-DTMF-0000000000000001';
  await incoming(callSid);
  const response = await answer(callSid, '3', true);

  assert.match(response.body, /dentbody-15-dental-images-v1\.wav/);
  assert.match(response.body, /dentbody-16-general-images-v1\.wav/);
  assert.match(response.body, /dentbody-17-radiology-report-v1\.wav/);
});

test('prirodzené nie ďakujem hovor slušne ukončí', async () => {
  const callSid = 'CA-DENTBODY-END-00000000000000001';
  await incoming(callSid);
  const response = await answer(callSid, 'Nie, ďakujem, to je všetko');

  assert.match(response.body, /dentbody-06-closing-v1\.wav/);
  assert.match(response.body, /<Hangup/);
  assert.doesNotMatch(response.body, /<Gather/);
});

test('už nepotrebujem nič viac ukončí hovor príjemnou rozlúčkou', async () => {
  const callSid = 'CA-DENTBODY-NOTHING-ELSE-000000001';
  await incoming(callSid);
  const response = await answer(callSid, 'Už nepotrebujem nič viac');

  assert.match(response.body, /dentbody-06-closing-v1\.wav/);
  assert.match(response.body, /<Hangup/);
  assert.doesNotMatch(response.body, /dentbody-04-retry-v1\.wav/);
  assert.doesNotMatch(response.body, /<Gather/);
});

test('nie to bude všetko ďakujem ukončí hovor bez chybového fallbacku', async () => {
  const callSid = 'CA-DENTBODY-THATS-ALL-0000000000001';
  await incoming(callSid);
  const response = await answer(callSid, 'Nie, to bude všetko, ďakujem');

  assert.match(response.body, /dentbody-06-closing-v1\.wav/);
  assert.match(response.body, /<Hangup/);
  assert.doesNotMatch(response.body, /dentbody-04-retry-v1\.wav/);
  assert.doesNotMatch(response.body, /<Gather/);
});

test('už nie ďakujem pekne po doplňujúcej otázke ukončí hovor', async () => {
  const callSid = 'CA-DENTBODY-CONTEXT-END-00000000001';
  await incoming(callSid);
  const firstResponse = await answer(callSid, 'Môžem platiť kartou?');
  assert.match(firstResponse.body, /dentbody-02-follow-up-v1\.wav/);

  const response = await answer(callSid, 'Už nie, ďakujem pekne');
  assert.match(response.body, /dentbody-06-closing-v1\.wav/);
  assert.match(response.body, /<Hangup/);
  assert.doesNotMatch(response.body, /dentbody-04-retry-v1\.wav/);
  assert.doesNotMatch(response.body, /<Gather/);
});

test('záporný úvod s novou otázkou hovor neukončí', async () => {
  const callSid = 'CA-DENTBODY-CONTEXT-QUESTION-00001';
  await incoming(callSid);
  await answer(callSid, 'Môžem platiť kartou?');

  const response = await answer(callSid, 'Nie, ale kedy máte otvorené?');
  assert.match(response.body, /dentbody-23-hours-full-week-v1\.wav/);
  assert.match(response.body, /dentbody-02-follow-up-v1\.wav/);
  assert.match(response.body, /<Gather/);
  assert.doesNotMatch(response.body, /<Hangup/);
});

test('po deviatej otázke pokračuje a po desiatej odpovedi hovor ukončí', async () => {
  const callSid = 'CA-DENTBODY-LIMIT-0000000000000001';
  await incoming(callSid);

  let response;
  for (let question = 1; question <= 9; question += 1) {
    response = await answer(callSid, 'Môžem platiť kartou?');
    assert.match(response.body, /dentbody-02-follow-up-v1\.wav/);
    assert.match(response.body, /<Gather/);
    assert.doesNotMatch(response.body, /<Hangup/);
  }

  response = await answer(callSid, 'Potrebujem žiadanku?');
  assert.match(response.body, /dentbody-10-referral-v1\.wav/);
  assert.match(response.body, /dentbody-06-closing-v1\.wav/);
  assert.match(response.body, /<Hangup/);
  assert.doesNotMatch(response.body, /dentbody-02-follow-up-v1\.wav/);
});

test('nesprávny clinic ID zastaví Dentbody flow', async () => {
  const validGetConfig = prixiService.getConfig;
  prixiService.getConfig = async () => ({
    clinicId: '999',
    voiceBotEnabled: true,
    timezone: 'Europe/Bratislava',
  });
  try {
    const response = await incoming('CA-DENTBODY-WRONG-CLINIC-000000001');
    assert.match(response.body, /dentbody-08-technical-v1\.wav/);
    assert.doesNotMatch(response.body, /\/voice\/dentbody\/answer/);
  } finally {
    prixiService.getConfig = validGetConfig;
  }
});
