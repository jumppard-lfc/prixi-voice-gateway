export type DentbodyIntent =
  | 'appointment'
  | 'office_hours'
  | 'address'
  | 'floor'
  | 'referral'
  | 'patients'
  | 'payment'
  | 'dental_images'
  | 'general_images'
  | 'radiology_report'
  | 'certificate'
  | 'retrospective_image'
  | 'contact'
  | 'email_repeat'
  | 'pricing'
  | 'medical_advice';

export type DentbodyHandoffWeekday = 1 | 2 | 3 | 4 | 5;

export const dentbodyBotConfig = {
  id: 'dentbody-xray-petrzalka',
  // Temporary diagnostic switch scoped only to Dentbody. Set this to false
  // after the call-quality investigation; no global environment flag is used.
  callRecording: {
    enabled: true,
  },
  handoff: {
    enabled: true,
    destination: '+421910131513',
    ringTimeoutSeconds: 18,
    screeningTimeoutSeconds: 6,
    timezone: 'Europe/Bratislava',
    // End times are exclusive: at 15:00 (Friday 13:00) handoff is closed.
    businessHours: {
      1: { from: '07:30', to: '15:00' },
      2: { from: '07:30', to: '15:00' },
      3: { from: '07:30', to: '15:00' },
      4: { from: '07:30', to: '15:00' },
      5: { from: '07:30', to: '13:00' },
    },
  },
  clinic: {
    clinicId: '163',
    displayName: 'Dentbody X-ray',
    specialty: 'zubné a všeobecné RTG',
    inboundTwilioNumber: '+420910923269',
    publicPhoneNumber: '+421904810888',
    timezone: 'Europe/Bratislava',
    address: 'Zdravotné stredisko FEDINOVA, Fedinova 9, Bratislava – Petržalka',
    email: 'ambulancia.rtg@dentbodyxray.sk',
    website: 'www.dentbodyxray.sk',
  },
} as const;
