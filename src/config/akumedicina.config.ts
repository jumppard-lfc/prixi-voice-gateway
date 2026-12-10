/**
 * Akumedicina uses a deliberately short production intake. The caller says
 * their name, birth year and request in one recording; PriXi receives both the
 * original Twilio audio and the complete Slovak transcript.
 */
export const akumedicinaBotConfig = {
  id: 'akumedicina-mudr-ivana-sanderova',
  clinic: {
    clinicId: '174',
    displayName: 'ambulancia MUDr. Ivany Šanderovej',
    specialty: 'všeobecné lekárstvo a akupunktúra',
    inboundTwilioNumber: '+420910922469',
    // The clinic line is not available yet. Until forwarding is introduced,
    // the dedicated Twilio DID is also the authoritative routing identifier.
    routingPhoneNumber: '+420910922469',
    timezone: 'Europe/Bratislava',
  },
  copy: {
    greeting: 'Dobrý deň, tu je asistentka PriXi z ambulancie pani doktorky Ivany Šanderovej. Môžete mi, prosím, povedať vaše meno, rok narodenia a s čím vám môžem pomôcť?',
    completion: 'Rozumiem. Vašu požiadavku posielam pani doktorke, ktorá sa vám ozve hneď, ako bude môcť. Ďakujem a prajem ešte pekný zvyšok dňa.',
    greetingAudioPath: '/media/akumedicina-01-greeting-v1.wav',
    completionAudioPath: '/media/akumedicina-02-completion-v1.wav',
  },
} as const;
