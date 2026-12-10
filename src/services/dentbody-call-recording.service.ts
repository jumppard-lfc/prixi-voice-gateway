import twilio from 'twilio';
import { dentbodyBotConfig } from '../config/dentbody.config';

const DEFAULT_ATTEMPT_DELAYS_MS = [750, 1_250, 2_500] as const;
const DENTBODY_TWILIO_REGION = 'ie1' as const;
const DENTBODY_TWILIO_EDGE = 'dublin' as const;

export type DentbodyCallRecordingConfiguration = {
  requested: boolean;
  ready: boolean;
  missingVariables: string[];
};

type RecordingStartParameters = {
  accountSid: string;
  authToken: string;
  callSid: string;
  region: typeof DENTBODY_TWILIO_REGION;
  edge: typeof DENTBODY_TWILIO_EDGE;
  options: {
    recordingTrack: 'inbound';
    recordingChannels: 'mono';
    trim: 'trim-silence';
  };
};

type RecordingStartResult = {
  sid?: string;
};

type RecordingStopParameters = {
  accountSid: string;
  authToken: string;
  callSid: string;
  recordingSid: string;
  region: typeof DENTBODY_TWILIO_REGION;
  edge: typeof DENTBODY_TWILIO_EDGE;
};

type DentbodyCallRecordingDependencies = {
  enabled?: boolean;
  env?: NodeJS.ProcessEnv;
  wait?: (milliseconds: number) => Promise<void>;
  startRecording?: (parameters: RecordingStartParameters) => Promise<RecordingStartResult>;
  stopRecording?: (parameters: RecordingStopParameters) => Promise<unknown>;
  attemptDelaysMs?: readonly number[];
};

export type DentbodyCallRecordingResult =
  | { status: 'disabled' }
  | { status: 'not_configured'; missingVariables: string[] }
  | { status: 'started'; recordingSid?: string; attempts: number };

function wait(milliseconds: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}

function errorStatus(error: unknown): number | undefined {
  if (!error || typeof error !== 'object' || !('status' in error)) return undefined;
  const status = Number((error as { status?: unknown }).status);
  return Number.isFinite(status) ? status : undefined;
}

function maySucceedOnRetry(error: unknown): boolean {
  const status = errorStatus(error);
  // Twilio can briefly return 400/404 while the incoming call is still being
  // established. Rate limits and server/network errors are also retryable.
  return status === undefined || status === 400 || status === 404 || status === 409
    || status === 429 || status >= 500;
}

export function getDentbodyCallRecordingConfiguration(
  enabled: boolean = dentbodyBotConfig.callRecording.enabled,
  env: NodeJS.ProcessEnv = process.env
): DentbodyCallRecordingConfiguration {
  if (!enabled) return { requested: false, ready: false, missingVariables: [] };

  const missingVariables = ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN']
    .filter(variable => !env[variable]?.trim());

  return {
    requested: true,
    ready: missingVariables.length === 0,
    missingVariables,
  };
}

export class DentbodyCallRecordingService {
  constructor(private readonly dependencies: DentbodyCallRecordingDependencies = {}) {}

  configuration(): DentbodyCallRecordingConfiguration {
    return getDentbodyCallRecordingConfiguration(
      this.dependencies.enabled ?? dentbodyBotConfig.callRecording.enabled,
      this.dependencies.env || process.env
    );
  }

  async start(callSid: string): Promise<DentbodyCallRecordingResult> {
    const configuration = this.configuration();
    if (!configuration.requested) return { status: 'disabled' };
    if (!configuration.ready) {
      return {
        status: 'not_configured',
        missingVariables: configuration.missingVariables,
      };
    }
    if (!/^CA[0-9a-f]{32}$/i.test(callSid)) {
      throw new Error('Cannot start Dentbody recording: invalid Twilio CallSid');
    }

    const env = this.dependencies.env || process.env;
    const accountSid = env.TWILIO_ACCOUNT_SID!.trim();
    const authToken = env.TWILIO_AUTH_TOKEN!.trim();
    const waitFor = this.dependencies.wait || wait;
    const attemptDelays = this.dependencies.attemptDelaysMs || DEFAULT_ATTEMPT_DELAYS_MS;
    const startRecording = this.dependencies.startRecording || (async parameters => {
      // Dentbody's phone number, calls and credentials live in Ireland (IE1).
      // Without both values the SDK silently targets US1 and rejects the IE1 token.
      const client = twilio(parameters.accountSid, parameters.authToken, {
        region: parameters.region,
        edge: parameters.edge,
      });
      return client.calls(parameters.callSid).recordings.create(parameters.options);
    });

    let lastError: unknown;
    for (let attempt = 0; attempt < attemptDelays.length; attempt += 1) {
      // The REST request must not race Twilio processing the initial TwiML.
      await waitFor(attemptDelays[attempt]);
      try {
        const recording = await startRecording({
          accountSid,
          authToken,
          callSid,
          region: DENTBODY_TWILIO_REGION,
          edge: DENTBODY_TWILIO_EDGE,
          options: {
            // Store only what the patient says, not the bot prompts.
            recordingTrack: 'inbound',
            recordingChannels: 'mono',
            trim: 'trim-silence',
          },
        });
        return {
          status: 'started',
          recordingSid: recording.sid,
          attempts: attempt + 1,
        };
      } catch (error) {
        lastError = error;
        if (!maySucceedOnRetry(error) || attempt === attemptDelays.length - 1) throw error;
      }
    }

    throw lastError || new Error('Cannot start Dentbody call recording');
  }

  async stop(callSid: string, recordingSid: string): Promise<void> {
    const configuration = this.configuration();
    if (!configuration.ready) {
      throw new Error('Cannot stop Dentbody recording: Twilio recording is not configured');
    }
    if (!/^CA[0-9a-f]{32}$/i.test(callSid) || !/^RE[0-9a-f]{32}$/i.test(recordingSid)) {
      throw new Error('Cannot stop Dentbody recording: invalid Twilio SID');
    }

    const env = this.dependencies.env || process.env;
    const parameters: RecordingStopParameters = {
      accountSid: env.TWILIO_ACCOUNT_SID!.trim(),
      authToken: env.TWILIO_AUTH_TOKEN!.trim(),
      callSid,
      recordingSid,
      region: DENTBODY_TWILIO_REGION,
      edge: DENTBODY_TWILIO_EDGE,
    };
    const stopRecording = this.dependencies.stopRecording || (async values => {
      const client = twilio(values.accountSid, values.authToken, {
        region: values.region,
        edge: values.edge,
      });
      return client.calls(values.callSid).recordings(values.recordingSid).update({ status: 'stopped' });
    });
    await stopRecording(parameters);
  }
}

export const dentbodyCallRecordingService = new DentbodyCallRecordingService();
