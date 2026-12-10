const test = require('node:test');
const assert = require('node:assert/strict');
const {
  DentbodyCallRecordingService,
  getDentbodyCallRecordingConfiguration,
} = require('../../src/services/dentbody-call-recording.service');

const validCallSid = 'CA0123456789abcdef0123456789abcdef';
const enabledEnvironment = {
  TWILIO_ACCOUNT_SID: 'test-account-sid',
  TWILIO_AUTH_TOKEN: 'secret',
};

test('Dentbody recording is safely disabled when its local switch is false', async () => {
  let started = false;
  const service = new DentbodyCallRecordingService({
    enabled: false,
    env: {},
    wait: async () => assert.fail('disabled recording must not wait'),
    startRecording: async () => {
      started = true;
      return {};
    },
  });

  assert.deepEqual(service.configuration(), {
    requested: false,
    ready: false,
    missingVariables: [],
  });
  assert.deepEqual(await service.start(validCallSid), { status: 'disabled' });
  assert.equal(started, false);
});

test('enabled Dentbody recording requires both Twilio secrets', async () => {
  assert.deepEqual(getDentbodyCallRecordingConfiguration(true, {}), {
    requested: true,
    ready: false,
    missingVariables: ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN'],
  });
});

test('starts an inbound-only mono recording after the initial delay', async () => {
  const delays = [];
  const starts = [];
  const service = new DentbodyCallRecordingService({
    enabled: true,
    env: enabledEnvironment,
    attemptDelaysMs: [750],
    wait: async milliseconds => delays.push(milliseconds),
    startRecording: async parameters => {
      starts.push(parameters);
      return { sid: 'RE0123456789abcdef0123456789abcdef' };
    },
  });

  assert.deepEqual(await service.start(validCallSid), {
    status: 'started',
    recordingSid: 'RE0123456789abcdef0123456789abcdef',
    attempts: 1,
  });
  assert.deepEqual(delays, [750]);
  assert.deepEqual(starts, [{
    accountSid: enabledEnvironment.TWILIO_ACCOUNT_SID,
    authToken: enabledEnvironment.TWILIO_AUTH_TOKEN,
    callSid: validCallSid,
    region: 'ie1',
    edge: 'dublin',
    options: {
      recordingTrack: 'inbound',
      recordingChannels: 'mono',
      trim: 'trim-silence',
    },
  }]);
});

test('retries when Twilio has not finished establishing the incoming call', async () => {
  let attempts = 0;
  const delays = [];
  const service = new DentbodyCallRecordingService({
    enabled: true,
    env: enabledEnvironment,
    attemptDelaysMs: [10, 20, 30],
    wait: async milliseconds => delays.push(milliseconds),
    startRecording: async () => {
      attempts += 1;
      if (attempts < 3) throw Object.assign(new Error('call not ready'), { status: 404 });
      return { sid: 'RE-success' };
    },
  });

  assert.deepEqual(await service.start(validCallSid), {
    status: 'started',
    recordingSid: 'RE-success',
    attempts: 3,
  });
  assert.deepEqual(delays, [10, 20, 30]);
});

test('does not retry a permanent Twilio authentication failure', async () => {
  let attempts = 0;
  const service = new DentbodyCallRecordingService({
    enabled: true,
    env: enabledEnvironment,
    attemptDelaysMs: [10, 20, 30],
    wait: async () => {},
    startRecording: async () => {
      attempts += 1;
      throw Object.assign(new Error('unauthorized'), { status: 401 });
    },
  });

  await assert.rejects(() => service.start(validCallSid), /unauthorized/);
  assert.equal(attempts, 1);
});

test('stops the IE1 recording before a human handoff', async () => {
  const stops = [];
  const service = new DentbodyCallRecordingService({
    enabled: true,
    env: enabledEnvironment,
    stopRecording: async parameters => stops.push(parameters),
  });
  const recordingSid = 'RE0123456789abcdef0123456789abcdef';

  await service.stop(validCallSid, recordingSid);

  assert.deepEqual(stops, [{
    accountSid: enabledEnvironment.TWILIO_ACCOUNT_SID,
    authToken: enabledEnvironment.TWILIO_AUTH_TOKEN,
    callSid: validCallSid,
    recordingSid,
    region: 'ie1',
    edge: 'dublin',
  }]);
});
