import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { dirname, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import './test-quiz.mjs';
import './test-lessons.mjs';
import './test-features.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { CHORDS, MODES, SCALES, degreeLabelsFor, modeStepPattern, runChordSelfTest, runSelfTest } = require(resolve(root, 'fretboard.engine.js'));
const patterns = ['WWHWWWH', 'WHWWWHW', 'HWWWHWW', 'WWWHWWH', 'WWHWWHW', 'WHWWHWW', 'HWWHWWW'];
Object.keys(MODES).forEach((key, index) => {
  const pattern = modeStepPattern(SCALES[key].steps);
  assert.equal(pattern.join(''), patterns[index], `${key} modal pattern including octave return`);
  assert.equal(pattern.reduce((total, step) => total + (step === 'W' ? 2 : 1), 0), 12);
});
const degreeCases = {
  major: ['1', '2', '3', '4', '5', '6', '7'],
  lydian: ['1', '2', '3', '♯4', '5', '6', '7'],
  dorian: ['1', '2', '♭3', '4', '5', '6', '♭7'],
  locrian: ['1', '♭2', '♭3', '4', '♭5', '♭6', '♭7'],
  minor_pentatonic: ['1', '♭3', '4', '5', '♭7'],
  blues: ['1', '♭3', '4', '♭5', '5', '♭7'],
  dom7: ['1', '3', '5', '♭7'],
};
Object.entries(degreeCases).forEach(([key, want]) => {
  const degrees = degreeLabelsFor(SCALES[key]);
  assert.deepEqual(degrees.map((degree) => degree.label), want, `${key} degree labels`);
  degrees.forEach((degree) => {
    assert.equal(degree.altered, /[♭♯]/.test(degree.label), `${key} ${degree.label} altered flag`);
    assert.equal(degree.direction, degree.label.includes('♭') ? 'flat' : degree.label.includes('♯') ? 'sharp' : null);
    assert.equal(degree.magnitude, (degree.label.match(/[♭♯]/g) || []).length);
  });
});
assert.equal(degreeLabelsFor(SCALES.lydian)[3].step, 6, 'Lydian ♯4 sits six semitones above the root');
assert.equal(degreeLabelsFor(SCALES.chromatic).filter((degree) => degree.altered).length, 5);
const suites = [
  ['note engine', runSelfTest()],
  ['chord engine', runChordSelfTest()],
];
let failed = false;

for (const [name, suite] of suites) {
  for (const result of suite.results) {
    console.log(`${result.ok ? 'PASS' : 'FAIL'} ${name}: ${result.label}`);
  }
  failed ||= !suite.passed;
}

if (Object.keys(CHORDS).length !== 9) {
  console.error(`FAIL chord catalog: expected 9 qualities, found ${Object.keys(CHORDS).length}`);
  failed = true;
}

const JavaScriptFiles = [
  'theme.js',
  'app.js',
  'sw.js',
  'fretboard.engine.js',
  'fretboard.js',
  'chords.js',
  'chord-fretboard.js',
  'progressions.js',
  'quiz.engine.js',
  'quiz.js',
  'lessons.js',
  'lessons.ui.js',
  'page-state.js',
  'playback.js',
  'practice-layout.js',
  'scripts/test-quiz.mjs',
  'scripts/test-lessons.mjs',
  'scripts/build.mjs',
  'scripts/test.mjs',
  'scripts/verify-dist.mjs',
  'playwright.config.mjs',
  'tests/fretboard.spec.mjs',
  'tests/quiz.spec.mjs',
  'tests/mobile-practice.spec.mjs',
  'tests/lessons.spec.mjs',
  'tests/practice-tools.spec.mjs',
];

for (const file of JavaScriptFiles) {
  const check = spawnSync(process.execPath, ['--check', resolve(root, file)], {
    encoding: 'utf8',
  });
  if (check.status !== 0) {
    console.error(`FAIL syntax: ${file}\n${check.stderr.trim()}`);
    failed = true;
  } else {
    console.log(`PASS syntax: ${file}`);
  }
}

for (const file of ['index.html', 'chords.html', 'progressions.html', 'modes.html', 'quiz.html']) {
  const html = await readFile(resolve(root, file), 'utf8');
  const hasVersion = html.includes('class="site-version" data-app-version');
  const hasInlineScript = /<script(?![^>]*\bsrc=)[^>]*>/i.test(html);
  const hasInlineStyle = /<style\b/i.test(html);

  if (!hasVersion || hasInlineScript || hasInlineStyle) {
    console.error(
      `FAIL page shell: ${file} (version=${hasVersion}, inlineScript=${hasInlineScript}, inlineStyle=${hasInlineStyle})`,
    );
    failed = true;
  } else {
    console.log(`PASS page shell: ${file}`);
  }
}

if (failed) {
  process.exit(1);
}

console.log('All fretboard tests passed.');
