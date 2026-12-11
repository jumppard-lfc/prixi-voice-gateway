# Voice bot pre Môj pediater – MUDr. Lea Hmírová

## Produkčné smerovanie

- Twilio DID: `+420910924783`
- číslo ambulancie / routing number: zatiaľ nie je známe
- dočasný routing number: `+420910924783`
- PriXi clinic ID: `175`
- vstupný webhook: `POST /voice/incoming`
- status callback: `POST /voice/call-status`

Kým nebude známe číslo ambulancie, dedikovaný Twilio DID je autoritatívnym
routing identifikátorom. Po doplnení čísla ambulancie treba zmeniť
`routingPhoneNumber` v `src/config/hmirova.config.ts` a pridať ho do testov
izolácie routovania.

Flow používa jednu súvislú nahrávku. Volajúci v jednej odpovedi povie meno
dieťaťa, rok jeho narodenia a dôvod volania. PriXi dostane pôvodné audio a celý
prepis; bot sa už nepýta na ďalšie údaje.

## Texty

Úvod:

> Dobrý deň, tu je virtuálna sestra pani doktorky Ley Hmírovej. Povedzte mi prosím meno dieťaťa, rok jeho narodenia a s čím vám môžeme pomôcť.

Záver:

> Ďakujem. Vašu požiadavku som zaznamenala a odovzdám ju ambulancii pani doktorky Hmírovej. Ozveme sa vám späť na telefónne číslo, z ktorého voláte. Prajem ešte pekný zvyšok dňa. Dovidenia.

## ElevenLabs nahrávky

Ako východisko použiť prirodzený slovenský ženský hlas a model
`eleven_multilingual_v2`. Pred nasadením cez telefónny reproduktor skontrolovať
najmä výslovnosť slov „PriXi“, „Môj pediater“ a „Hmírovej“.

Vygenerované súbory sú uložené v `src/assets/audio/`:

- `hmirova-01-greeting-v1.wav`
- `hmirova-02-completion-v1.wav`

Ak ElevenLabs vráti MP3, previesť ho do mono WAV vhodného pre Twilio:

```bash
ffmpeg -i greeting.mp3 -ac 1 -ar 8000 -c:a pcm_mulaw src/assets/audio/hmirova-01-greeting-v1.wav
ffmpeg -i completion.mp3 -ac 1 -ar 8000 -c:a pcm_mulaw src/assets/audio/hmirova-02-completion-v1.wav
```

Gateway automaticky používa statické nahrávky. Ak by niektorá chýbala,
bezpečne použije slovenský Google Wavenet TTS hlas.
