/**
 * Môj pediater uses a short, single-recording intake. The caller says the
 * child's name, birth year and request in one answer; PriXi receives both the
 * original Twilio audio and the complete Slovak transcript.
 */
export const hmirovaBotConfig = {
  id: 'moj-pediater-mudr-lea-hmirova',
  clinic: {
    clinicId: '175',
    displayName: 'Môj pediater – ambulancia MUDr. Ley Hmírovej',
    specialty: 'pediatria',
    inboundTwilioNumber: '+420910924783',
    // The clinic line is not available yet. Until forwarding is introduced,
    // the dedicated Twilio DID is also the authoritative routing identifier.
    routingPhoneNumber: '+420910924783',
    timezone: 'Europe/Bratislava',
  },
  copy: {
    greeting: 'Dobrý deň, tu je virtuálna sestra pani doktorky Ley Hmírovej. Povedzte mi prosím meno dieťaťa, rok jeho narodenia a s čím vám môžeme pomôcť.',
    completion: 'Ďakujem. Vašu požiadavku som zaznamenala a odovzdám ju ambulancii pani doktorky Hmírovej. Ozveme sa vám späť na telefónne číslo, z ktorého voláte. Prajem ešte pekný zvyšok dňa. Dovidenia.',
    greetingAudioPath: '/media/hmirova-01-greeting-v1.wav',
    completionAudioPath: '/media/hmirova-02-completion-v1.wav',
  },
} as const;
