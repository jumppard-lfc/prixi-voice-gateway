const test = require('node:test');
const assert = require('node:assert/strict');
const twilio = require('twilio');

process.env.NODE_ENV = 'test';
process.env.TWILIO_AUTH_TOKEN = process.env.TWILIO_AUTH_TOKEN || 'test-auth-token';

const app = require('../../src/app').default;
const { prixiService } = require('../../src/services/prixi.service');
const { sttService } = require('../../src/services/stt.service');

const originalGetConfig = prixiService.getConfig.bind(prixiService);
const originalSendEvent = prixiService.sendEvent.bind(prixiService);
const originalTranscribeAudioUrl = sttService.transcribeAudioUrl.bind(sttService);

let configuredClinicId = '175';
let sentEvents = [];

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

test.before(async () => {
  prixiService.getConfig = async () => ({
    clinicId: configuredClinicId,
    voiceBotEnabled: true,
    timezone: 'Europe/Bratislava',
    pediatricMode: true,
  });
  prixiService.sendEvent = async event => sentEvents.push(event);
  sttService.transcribeAudioUrl = async () => 'Dieťa sa volá Adam Novák, narodilo sa v roku 2021 a má od včera horúčku.';
  await app.ready();
});

test.beforeEach(() => {
  configuredClinicId = '175';
  sentEvents = [];
});

test.after(async () => {
  prixiService.getConfig = originalGetConfig;
  prixiService.sendEvent = originalSendEvent;
  sttService.transcribeAudioUrl = originalTranscribeAudioUrl;
  await app.close();
});

test('obe ElevenLabs nahrávky sú dostupné ako Twilio-kompatibilné WAV', async () => {
  const [greeting, completion] = await Promise.all([
    app.inject({ method: 'GET', url: '/media/hmirova-01-greeting-v1.wav' }),
    app.inject({ method: 'GET', url: '/media/hmirova-02-completion-v1.wav' }),
  ]);

  for (const response of [greeting, completion]) {
    assert.equal(response.statusCode, 200);
    assert.match(response.headers['content-type'], /^audio\/wav/);
    assert.equal(response.headers['cache-control'], 'public, max-age=31536000, immutable');
    assert.ok(response.rawPayload.length > 20_000);
    assert.equal(response.rawPayload.subarray(0, 4).toString('ascii'), 'RIFF');
  }
});

test('dedikované číslo spustí jednokrokový pediatrický flow MUDr. Hmírovej', async () => {
  const response = await post('/voice/incoming', {
    CallSid: 'CA-HMIROVA-INCOMING-000000000001',
    From: '+421905111222',
    To: '+420910924783',
  });

  assert.equal(response.statusCode, 200);
  assert.match(response.body, /ambulancie Môj pediater|hmirova-01-greeting-v1\.wav/);
  assert.match(response.body, /<Record/);
  assert.match(response.body, /timeout="3"/);
  assert.match(response.body, /forwardedFrom=%2B420910924783/);
  assert.match(response.body, /pediatricMode=true/);
  assert.doesNotMatch(response.body, /\/voice\/demo\//);
  assert.doesNotMatch(response.body, /record-name|recording-complete/);
});

test('Hmírovej Twilio DID má prednosť pred cudzím ForwardedFrom', async () => {
  const response = await post('/voice/incoming', {
    CallSid: 'CA-HMIROVA-ROUTING-ISOLATION-00001',
    From: '+421905111222',
    To: '+420910924783',
    ForwardedFrom: '+420910927082',
  });

  assert.equal(response.statusCode, 200);
  assert.match(response.body, /ambulancie Môj pediater|hmirova-01-greeting-v1\.wav/);
  assert.match(response.body, /forwardedFrom=%2B420910924783/);
  assert.doesNotMatch(response.body, /doktorky Čelkovej/);
});

test('jedna odpoveď uloží audio a celý prepis do clinic ID 175', async () => {
  const callSid = 'CA-HMIROVA-RECORDING-00000000001';
  await post('/voice/incoming', {
    CallSid: callSid,
    From: '+421905111222',
    To: '+420910924783',
  });

  const response = await post('/voice/record-problem?forwardedFrom=%2B420910924783&pediatricMode=true&dentalMode=false&dobrovodskaVacation=false', {
    CallSid: callSid,
    From: '+421905111222',
    RecordingUrl: 'https://api.twilio.test/hmirova-request',
    RecordingDuration: '18',
  });

  assert.equal(response.statusCode, 200);
  assert.match(response.body, /požiadavku som zaznamenala|hmirova-02-completion-v1\.wav/);
  assert.match(response.body, /<Hangup\/>/);
  assert.doesNotMatch(response.body, /record-name|recording-complete/);

  await new Promise(resolve => setImmediate(resolve));
  assert.equal(sentEvents.length, 1);
  assert.equal(sentEvents[0].clinicId, '175');
  assert.equal(sentEvents[0].routingPhoneNumber, '+420910924783');
  assert.equal(sentEvents[0].problemUrl, 'https://api.twilio.test/hmirova-request');
  assert.match(sentEvents[0].problemTranscript, /Adam Novák/);
  assert.match(sentEvents[0].problemTranscript, /2021/);
  assert.match(sentEvents[0].problemTranscript, /horúčku/);
});

test('nesprávny clinic ID zastaví Hmírovej flow pred uložením požiadavky', async () => {
  configuredClinicId = '999';
  const response = await post('/voice/incoming', {
    CallSid: 'CA-HMIROVA-WRONG-CLINIC-0000001',
    From: '+421905111222',
    To: '+420910924783',
  });

  assert.equal(response.statusCode, 200);
  assert.match(response.body, /Momentálne máme technické problémy/);
  assert.match(response.body, /<Reject\/>/);
  assert.equal(sentEvents.length, 0);
});

test('PriXi fallback konfigurácia pozná Twilio číslo Hmírovej', async () => {
  const config = await originalGetConfig('+420910924783');
  assert.equal(config.clinicId, '175');
  assert.equal(config.voiceBotEnabled, true);
  assert.equal(config.pediatricMode, true);
});
