import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const theory = require('../fretboard.engine.js');
const shell = require('../app.js');
const quiz = require('../quiz.engine.js');
const names = () => theory.STRINGS.map((string) => string.label).join(' ');

// Tunings and capo retune the shared strings, and standard restores them.
theory.applyTuning('drop_d');
assert.equal(names(), '6 · D 5 · A 4 · D 3 · G 2 · B 1 · e');
assert.equal(theory.STRINGS[0].midi, 38);
theory.applyTuning('half_down');
assert.equal(names(), '6 · E♭ 5 · A♭ 4 · D♭ 3 · G♭ 2 · B♭ 1 · e♭');
theory.applyTuning('standard', 2);
assert.deepEqual(theory.STRINGS.map((string) => string.pc), [6, 11, 4, 9, 1, 6]);
theory.applyTuning('nonsense');
assert.equal(names(), '6 · E 5 · A 4 · D 3 · G 2 · B 1 · e');

// Three notes per string: G major pattern 1 is the textbook 3-5-7 shape.
const g3nps = [...theory.threeNotesPerString(7, theory.SCALES.major, 0)];
assert.deepEqual(g3nps, ['0:3', '0:5', '0:7', '1:3', '1:5', '1:7', '2:4', '2:5', '2:7', '3:4', '3:5', '3:7', '4:5', '4:7', '4:8', '5:5', '5:7', '5:8']);
assert.equal(theory.threeNotesPerString(9, theory.SCALES.minor_pentatonic, 0), null);
for (const key of Object.keys(theory.MODES)) for (let root = 0; root < 12; root++) for (let n = 0; n < 7; n++) {
  const keys = [...theory.threeNotesPerString(root, theory.SCALES[key], n)];
  assert.equal(keys.length, 18, `${key} ${root} 3NPS ${n} has 18 positions`);
  const inScale = theory.scaleSet(root, theory.SCALES[key].steps);
  keys.forEach((position) => {
    const [string, fret] = position.split(':').map(Number);
    assert.ok(fret >= 0 && fret <= 24, `${key} ${root} 3NPS ${n} fret ${fret}`);
    assert.ok(inScale.has(theory.noteAt(theory.STRINGS[string].pc, fret)));
  });
}

// Every chord shape template is a real, playable voicing in every key (the A-shape add9 stretch only works open).
for (const shape of theory.CHORD_SHAPES) for (const chordKey of Object.keys(shape.chords)) for (let root = 0; root < 12; root++) {
  const voicing = theory.chordVoicings(root, chordKey).find((item) => item.shape === shape.name);
  if (shape.name === 'A shape' && chordKey === 'add9') {
    assert.equal(Boolean(voicing), root === 9, `A shape add9 only as open Aadd9, root ${root}`);
    if (!voicing) continue;
  }
  assert.ok(voicing, `${shape.name} ${chordKey} on root ${root}`);
  assert.ok(theory.isChordVoicing(root, theory.CHORDS[chordKey], voicing.frets));
  assert.ok(voicing.frets.every((fret) => fret === null || (fret >= 0 && fret <= 15)));
  const fretted = voicing.frets.filter((fret) => fret !== null && fret > 0);
  assert.ok(Math.max(...fretted) - Math.min(...fretted) <= 3, `${shape.name} ${chordKey} spans at most four frets`);
}
const shape = (root, chordKey, name) => theory.chordVoicings(root, chordKey).find((item) => item.shape === name);
assert.deepEqual(shape(0, 'major', 'C shape').frets, [null, 3, 2, 0, 1, 0]);
assert.deepEqual(shape(0, 'major', 'C shape').fingers, [null, 3, 2, 0, 1, 0]);
assert.deepEqual(shape(4, 'major', 'E shape').fingers, [0, 2, 3, 1, 0, 0]);
assert.deepEqual(shape(5, 'major', 'E shape').barre, { fret: 1, from: 0, to: 5 });
assert.deepEqual(shape(9, 'minor', 'A shape').frets, [null, 0, 2, 2, 1, 0]);
assert.equal(theory.isChordVoicing(0, theory.CHORDS.major, [null, 3, 2, 0, 1, 1]), false, 'C with an F on top is not a C major voicing');
theory.applyTuning('dadgad');
assert.ok(theory.chordVoicings(0, 'major').every((voicing) => theory.isChordVoicing(0, theory.CHORDS.major, voicing.frets)));
theory.applyTuning('standard');

// Daily streak: consecutive days grow it, a missed day resets it, the same day is a no-op.
let streak = shell.nextStreak(null, '2026-12-01');
assert.deepEqual(streak, { last: '2026-12-01', count: 1, best: 1 });
streak = shell.nextStreak(streak, '2026-12-02');
assert.equal(streak.count, 2);
assert.equal(shell.nextStreak(streak, '2026-12-02'), streak);
streak = shell.nextStreak(shell.nextStreak(streak, '2026-12-31'), '2027-01-01');
assert.deepEqual(streak, { last: '2027-01-01', count: 2, best: 2 });
assert.equal(shell.currentStreak(streak, '2027-01-02'), 2);
assert.equal(shell.currentStreak(streak, '2027-01-03'), 0);
assert.equal(shell.currentStreak(null, '2027-01-03'), 0);
assert.equal(shell.dayKey(new Date(2026, 0, 5)), '2026-01-05');

// Quiz: ear training pool, timed drills, and full-neck note boards.
const ear = quiz.pool({ activity: 'ear', key: 0 });
assert.equal(ear.length, 14);
assert.deepEqual(ear.find((question) => question.id === 'ear:interval:7').audio, { kind: 'melody', midis: [48, 55] });
assert.equal(quiz.pool({ activity: 'ear', advanced: true }).length, 17);
const drill = quiz.start({ activity: 'notes', timer: 60 }, () => 0.37);
assert.equal(drill.timed, true);
assert.ok(drill.questions.length >= 60);
assert.equal(quiz.summary(quiz.answer(drill, drill.questions[0].correct.id)).total, 1);
assert.throws(() => quiz.settings({ timer: 30 }), /Invalid/);
assert.deepEqual(quiz.pool({ activity: 'notes' })[0].board.strings, [1, 2, 3, 4, 5, 6]);
assert.deepEqual(quiz.pool({ activity: 'notes', string: '3' })[0].board.strings, [3]);

// The service worker precaches exactly the built page assets.
const build = await readFile(new URL('./build.mjs', import.meta.url), 'utf8');
const built = [...build.slice(build.indexOf('const publicFiles')).split('];')[0].matchAll(/'([^']+)'/g)].map((match) => match[1]);
const worker = await readFile(new URL('../sw.js', import.meta.url), 'utf8');
const cached = [...worker.slice(worker.indexOf('const FILES')).split('];')[0].matchAll(/'([^']+)'/g)].map((match) => match[1]);
assert.deepEqual(new Set(cached), new Set(['./', ...built.filter((file) => !['staticwebapp.config.json', 'sw.js'].includes(file))]));
