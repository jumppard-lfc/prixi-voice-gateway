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
    clinicId: '174',
    voiceBotEnabled: true,
    timezone: 'Europe/Bratislava',
    pediatricMode: false,
  });
  prixiService.sendEvent = async event => sentEvents.push(event);
  sttService.transcribeAudioUrl = async () => 'Volám sa Ján Novák, narodil som sa v roku 1982 a potrebujem predpísať pravidelný liek.';
  await app.ready();
});

test.beforeEach(() => {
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
    app.inject({ method: 'GET', url: '/media/akumedicina-01-greeting-v1.wav' }),
    app.inject({ method: 'GET', url: '/media/akumedicina-02-completion-v1.wav' }),
  ]);

  for (const response of [greeting, completion]) {
    assert.equal(response.statusCode, 200);
    assert.match(response.headers['content-type'], /^audio\/wav/);
    assert.equal(response.headers['cache-control'], 'public, max-age=31536000, immutable');
    assert.ok(response.rawPayload.length > 20_000);
    assert.equal(response.rawPayload.subarray(0, 4).toString('ascii'), 'RIFF');
  }
});

test('dedikované číslo spustí produkčný jednokrokový flow Akumedicíny', async () => {
  const response = await post('/voice/incoming', {
    CallSid: 'CA-AKUMEDICINA-INCOMING-0000000001',
    From: '+421905111222',
    To: '+420910922469',
  });

  assert.equal(response.statusCode, 200);
  assert.match(response.body, /<Play>https:\/\/127\.0\.0\.1:3000\/media\/akumedicina-01-greeting-v1\.wav<\/Play>/);
  assert.doesNotMatch(response.body, /<Say/);
  assert.match(response.body, /<Record/);
  assert.match(response.body, /timeout="3"/);
  assert.match(response.body, /forwardedFrom=%2B420910922469/);
  assert.doesNotMatch(response.body, /\/voice\/demo\//);
  assert.doesNotMatch(response.body, /record-name|recording-complete/);
});

test('jedna odpoveď uloží audio a celý prepis do clinic ID 174', async () => {
  const callSid = 'CA-AKUMEDICINA-RECORDING-000000001';
  await post('/voice/incoming', {
    CallSid: callSid,
    From: '+421905111222',
    To: '+420910922469',
  });

  const response = await post('/voice/record-problem?forwardedFrom=%2B420910922469&pediatricMode=false&dentalMode=false&dobrovodskaVacation=false', {
    CallSid: callSid,
    From: '+421905111222',
    RecordingUrl: 'https://api.twilio.test/akumedicina-request',
    RecordingDuration: '16',
  });

  assert.equal(response.statusCode, 200);
  assert.match(response.body, /<Play>https:\/\/127\.0\.0\.1:3000\/media\/akumedicina-02-completion-v1\.wav<\/Play>/);
  assert.doesNotMatch(response.body, /<Say/);
  assert.match(response.body, /<Hangup\/>/);
  assert.doesNotMatch(response.body, /record-name|recording-complete/);

  await new Promise(resolve => setImmediate(resolve));
  assert.equal(sentEvents.length, 1);
  assert.equal(sentEvents[0].clinicId, '174');
  assert.equal(sentEvents[0].routingPhoneNumber, '+420910922469');
  assert.equal(sentEvents[0].problemUrl, 'https://api.twilio.test/akumedicina-request');
  assert.match(sentEvents[0].problemTranscript, /Ján Novák/);
  assert.match(sentEvents[0].problemTranscript, /1982/);
  assert.match(sentEvents[0].problemTranscript, /pravidelný liek/);
});

test('PriXi fallback konfigurácia pozná Twilio číslo Akumedicíny', async () => {
  const config = await originalGetConfig('+420910922469');
  assert.equal(config.clinicId, '174');
  assert.equal(config.voiceBotEnabled, true);
  assert.equal(config.pediatricMode, false);
});
