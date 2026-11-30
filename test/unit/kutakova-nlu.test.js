const test = require('node:test');
const assert = require('node:assert/strict');

const {
  normalizeKutakovaDateOfBirth,
  parseKutakovaHealthInsurer,
  parseKutakovaLanguage,
  parseKutakovaRequestCategory,
  parseKutakovaRequestSubtype,
  parseKutakovaYesNo,
} = require('../../src/services/kutakova-nlu.service');

test('Kutakova bot rozpozna slovenske poistovne hlasom aj DTMF', () => {
  assert.equal(parseKutakovaHealthInsurer('Všeobecná zdravotná poisťovňa'), 'Všeobecná zdravotná poisťovňa');
  assert.equal(parseKutakovaHealthInsurer('VšZP'), 'Všeobecná zdravotná poisťovňa');
  assert.equal(parseKutakovaHealthInsurer('2'), 'Dôvera');
  assert.equal(parseKutakovaHealthInsurer('Union'), 'Union');
  assert.equal(parseKutakovaHealthInsurer('neviem'), 'Iná alebo neuvedená');
  assert.equal(parseKutakovaHealthInsurer('možno'), undefined);
});

test('Kutakova bot rozpozna volbu slovenciny a anglictiny', () => {
  assert.equal(parseKutakovaLanguage('slovensky'), 'sk');
  assert.equal(parseKutakovaLanguage('1'), 'sk');
  assert.equal(parseKutakovaLanguage('English'), 'en');
  assert.equal(parseKutakovaLanguage('2'), 'en');
});

test('Kutakova bot rozpozna ano a nie v oboch jazykoch', () => {
  assert.equal(parseKutakovaYesNo('áno'), true);
  assert.equal(parseKutakovaYesNo('nie'), false);
  assert.equal(parseKutakovaYesNo('yes'), true);
  assert.equal(parseKutakovaYesNo('no'), false);
});

test('Kutakova bot rozpozna produkcne kategorie hlasom aj DTMF', () => {
  assert.equal(parseKutakovaRequestCategory('1'), 'registration');
  assert.equal(parseKutakovaRequestCategory('chcem byť nový pacient'), 'registration');
  assert.equal(parseKutakovaRequestCategory('objednať na vyšetrenie'), 'appointment');
  assert.equal(parseKutakovaRequestCategory('prescription'), 'prescription');
  assert.equal(parseKutakovaRequestCategory('PN'), 'sick_leave');
  assert.equal(parseKutakovaRequestCategory('potvrdenie'), 'certificate');
  assert.equal(parseKutakovaRequestCategory('infúzia'), 'treatment');
  assert.equal(parseKutakovaRequestCategory('7'), 'message');
});

test('Kutakova bot rozpozna vsetky produkcne podtypy', () => {
  assert.equal(parseKutakovaRequestSubtype('appointment', '1'), 'acute_exam');
  assert.equal(parseKutakovaRequestSubtype('appointment', 'preventívna prehliadka'), 'preventive_exam');
  assert.equal(parseKutakovaRequestSubtype('appointment', 'pracovná prehliadka'), 'occupational_exam');
  assert.equal(parseKutakovaRequestSubtype('appointment', 'predoperačné vyšetrenie'), 'preoperative_exam');
  assert.equal(parseKutakovaRequestSubtype('appointment', 'očkovanie'), 'vaccination');
  assert.equal(parseKutakovaRequestSubtype('prescription', 'dlhodobo užívaný liek'), 'long_term_medication');
  assert.equal(parseKutakovaRequestSubtype('prescription', 'nový liek'), 'new_medication');
  assert.equal(parseKutakovaRequestSubtype('sick_leave', 'nová PN'), 'sick_leave_new');
  assert.equal(parseKutakovaRequestSubtype('sick_leave', 'predĺženie'), 'sick_leave_extension');
  assert.equal(parseKutakovaRequestSubtype('sick_leave', 'ukončenie'), 'sick_leave_end');
  assert.equal(parseKutakovaRequestSubtype('certificate', 'integrovaný posudok'), 'integrated_assessment');
  assert.equal(parseKutakovaRequestSubtype('certificate', 'kúpeľná liečba'), 'spa_treatment');
  assert.equal(parseKutakovaRequestSubtype('certificate', 'vodičský preukaz'), 'drivers_license');
  assert.equal(parseKutakovaRequestSubtype('certificate', 'zbrojný preukaz'), 'firearms_license');
  assert.equal(parseKutakovaRequestSubtype('certificate', 'zdravotný preukaz'), 'health_card');
  assert.equal(parseKutakovaRequestSubtype('treatment', 'infúzia'), 'infusion');
  assert.equal(parseKutakovaRequestSubtype('treatment', 'injekcia'), 'injection');
});

test('Kutakova bot normalizuje anglicky datum narodenia', () => {
  assert.equal(normalizeKutakovaDateOfBirth('April 12th 1985', 'en'), '12.04.1985');
  assert.equal(normalizeKutakovaDateOfBirth('12 April 1985', 'en'), '12.04.1985');
  assert.equal(normalizeKutakovaDateOfBirth('February 31st 1985', 'en'), undefined);
});
