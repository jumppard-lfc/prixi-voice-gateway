export const dentbodyAudioFiles = {
  greeting: 'dentbody-01-greeting-v3.wav',
  followUp: 'dentbody-02-follow-up-v1.wav',
  continue: 'dentbody-03-continue-v1.wav',
  retry: 'dentbody-04-retry-v2.wav',
  fallback: 'dentbody-05-fallback-v2.wav',
  closing: 'dentbody-06-closing-v1.wav',
  expired: 'dentbody-07-expired-v1.wav',
  technical: 'dentbody-08-technical-v1.wav',
  appointment: 'dentbody-09-appointment-v1.wav',
  referral: 'dentbody-10-referral-v1.wav',
  address: 'dentbody-11-address-v1.wav',
  floor: 'dentbody-12-floor-v1.wav',
  patients: 'dentbody-13-patients-v1.wav',
  paymentPricing: 'dentbody-44-payment-pricing-v1.wav',
  dentalImages: 'dentbody-15-dental-images-v1.wav',
  generalImages: 'dentbody-16-general-images-v1.wav',
  radiologyReport: 'dentbody-17-radiology-report-v1.wav',
  certificate: 'dentbody-18-certificate-v1.wav',
  retrospectiveImage: 'dentbody-19-retrospective-image-v2.wav',
  contact: 'dentbody-20-contact-v2.wav',
  medicalAdvice: 'dentbody-22-medical-advice-v1.wav',
  hoursFullWeek: 'dentbody-23-hours-full-week-v1.wav',
  hoursMonday: 'dentbody-24-hours-monday-v1.wav',
  hoursTuesday: 'dentbody-25-hours-tuesday-v1.wav',
  hoursWednesday: 'dentbody-26-hours-wednesday-v1.wav',
  hoursThursday: 'dentbody-27-hours-thursday-v1.wav',
  hoursFriday: 'dentbody-28-hours-friday-v1.wav',
  hoursSaturday: 'dentbody-29-hours-saturday-v1.wav',
  hoursSunday: 'dentbody-30-hours-sunday-v1.wav',
  hoursWeekend: 'dentbody-31-hours-weekend-v1.wav',
  todaySaturdayClosed: 'dentbody-32-today-saturday-closed-v1.wav',
  todaySundayClosed: 'dentbody-33-today-sunday-closed-v1.wav',
  openMondayMorning: 'dentbody-34-open-monday-morning-v1.wav',
  openTuesdayThursdayMorning: 'dentbody-35-open-tuesday-thursday-morning-v1.wav',
  openMondayAfternoon: 'dentbody-36-open-monday-afternoon-v1.wav',
  openTuesdayThursdayAfternoon: 'dentbody-37-open-tuesday-thursday-afternoon-v1.wav',
  openFriday: 'dentbody-38-open-friday-v1.wav',
  lunchMonday: 'dentbody-39-lunch-monday-v1.wav',
  lunchTuesdayThursday: 'dentbody-40-lunch-tuesday-thursday-v1.wav',
  opensToday: 'dentbody-41-opens-today-v1.wav',
  closedToday: 'dentbody-42-closed-today-v1.wav',
  emailRepeat: 'dentbody-43-email-repeat-v1.wav',
} as const;

export type DentbodyAudioKey = keyof typeof dentbodyAudioFiles;

export const dentbodyAudioFileNames = Object.values(dentbodyAudioFiles);

// Optional production prompts. The controller falls back to Slovak TTS until
// the corresponding ElevenLabs WAV is added to src/assets/audio.
export const dentbodyOptionalAudioFiles = {
  recordingNotice: 'dentbody-00-recording-notice-v1.wav',
  handoffMenuOption: 'dentbody-45-handoff-menu-option-v1.wav',
  handoffStart: 'dentbody-46-handoff-start-v1.wav',
  handoffClosed: 'dentbody-47-handoff-closed-v1.wav',
  handoffNotAnswered: 'dentbody-48-handoff-not-answered-v1.wav',
  handoffAlreadyAttempted: 'dentbody-49-handoff-already-attempted-v1.wav',
  handoffUnavailable: 'dentbody-50-handoff-unavailable-v1.wav',
  handoffScreen: 'dentbody-51-handoff-screen-v1.wav',
  handoffAccepted: 'dentbody-52-handoff-accepted-v1.wav',
} as const;

export type DentbodyOptionalAudioKey = keyof typeof dentbodyOptionalAudioFiles;

export const dentbodyRecordingNoticeAudioFile = dentbodyOptionalAudioFiles.recordingNotice;

export const dentbodyServedAudioFileNames = [
  ...dentbodyAudioFileNames,
  ...Object.values(dentbodyOptionalAudioFiles),
];

export function dentbodyAudioMediaPath(key: DentbodyAudioKey): string {
  return `/media/${dentbodyAudioFiles[key]}`;
}
