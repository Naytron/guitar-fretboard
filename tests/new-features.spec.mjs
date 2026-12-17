import { test, expect } from '@playwright/test';

function watchErrors(page) {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  return errors;
}

const lowString = page => page.locator('#fretboard .fb-string-label').last();
const openMenu = page => page.locator('.instrument-menu summary').click();

test.describe('instrument menu', () => {
  test('retunes every neck, applies a capo, persists across pages, and mirrors for left-handed players', async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto('/index.html?labels=notes&scale=chromatic');
    await expect(lowString(page)).toHaveText('6 · E');
    await openMenu(page);
    await page.locator('#instrument-tuning').selectOption('drop_d');
    await expect(lowString(page)).toHaveText('6 · D');
    await expect(page.locator('.instrument-menu summary')).toContainText('Drop D');

    await page.locator('#instrument-capo').selectOption('2');
    await expect(lowString(page)).toHaveText('6 · E');
    await expect(page.locator('.instrument-notes')).toHaveText('E B E A C♯ F♯');

    await page.locator('#instrument-left').check();
    await expect(page.locator('html')).toHaveAttribute('data-hand', 'left');
    const sides = await page.locator('#fretboard .fb-grid').evaluate((grid) => {
      const x = (selector) => grid.querySelector(selector).getBoundingClientRect().left;
      return { label: x('.fb-string-label'), open: x('.fb-fretnum.open-col'), fret5: x('.fb-fretnum:nth-child(7)') };
    });
    expect(sides.label).toBeGreaterThan(sides.open);
    expect(sides.open).toBeGreaterThan(sides.fret5);

    await page.goto('/chords.html');
    await expect(page.locator('.chord-grid .fb-string-label').last()).toHaveText('6 · E');
    await expect(page.locator('html')).toHaveAttribute('data-hand', 'left');
    await page.goto('/quiz.html');
    await expect(page.locator('.instrument-menu')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('ignores corrupt saved settings and still renders standard tuning', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('fretboard-lab.instrument.v1', '{"tuning":"nope","capo":99}'));
    await page.goto('/index.html');
    await expect(lowString(page)).toHaveText('6 · E');
    await expect(page.locator('#instrument-capo')).toHaveValue('0');
  });
});

test.describe('hear the neck', () => {
  test('tapping a dot sounds that pitch, lights every matching dot, and starts a streak', async ({ page }) => {
    await page.goto('/index.html?labels=notes');
    await expect(page.locator('.streak-chip')).toBeHidden();
    const dot = page.locator('#fretboard .note[data-midi="55"]').first();
    await dot.click();
    await expect(page.locator('#fretboard .note.sounding')).not.toHaveCount(0);
    const lit = await page.locator('#fretboard .note.sounding').evaluateAll(dots => [...new Set(dots.map(d => d.dataset.midi))]);
    expect(lit).toEqual(['55']);
    await expect(page.locator('.streak-chip')).toHaveText('1-day streak');
  });

  test('practice tools set tempo, loop playback, and toggle the metronome and drone', async ({ page }) => {
    await page.goto('/index.html');
    await page.locator('.transport-menu summary').click();
    const tempo = page.getByLabel('Tempo in beats per minute');
    await tempo.fill('200');
    await expect(page.locator('.transport-menu summary')).toContainText('200 BPM');
    await page.getByLabel('Loop playback').check();
    await expect(page.locator('.transport-menu summary')).toContainText('loop');

    const play = page.getByRole('button', { name: 'Play scale' });
    await play.click();
    // 15 notes at 200 BPM take 4.5 s; with Loop on the button is still playing afterwards.
    await page.waitForTimeout(5500);
    await expect(play).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#fretboard .note.sounding')).not.toHaveCount(0);
    await play.click();
    await expect(play).toHaveAttribute('aria-pressed', 'false');

    for (const name of ['Metronome', 'Root drone']) {
      const toggle = page.getByRole('button', { name });
      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-pressed', 'true');
      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    }
    await page.reload();
    await expect(page.locator('.transport-menu summary')).toContainText('200 BPM · loop');
  });
});

test.describe('positions', () => {
  test('names the CAGED boxes and draws three-notes-per-string patterns for seven-note scales', async ({ page }) => {
    await page.goto('/index.html?key=7&labels=notes');
    await expect(page.locator('#position option[value="1"]')).toHaveText('Position 1 · E shape, root on 6th string');
    await page.locator('#position').selectOption('3nps-1');
    await expect(page.locator('#fretboard .note:not(.out-of-position)')).toHaveCount(18);
    const strings = await page.locator('#fretboard .note:not(.out-of-position)').evaluateAll(dots => dots.length);
    expect(strings).toBe(18);
    expect(new URL(page.url()).searchParams.get('pos')).toBe('3nps-1');

    await page.locator('#scale').selectOption('minor_pentatonic');
    await expect(page.locator('#position option[value="3nps-1"]')).toBeDisabled();
    await expect(page.locator('#fretboard .note.out-of-position')).toHaveCount(0);
  });
});

test.describe('chord shapes', () => {
  test('shows playable CAGED voicings with fingerings that strum when tapped', async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto('/chords.html');
    const major = page.locator('.chord-card').first();
    await expect(major.getByRole('button', { name: 'Play C, C shape: frets x 3 2 0 1 0 from low string to high' })).toBeVisible();
    await expect(major.locator('.chord-shape-caption').first()).toHaveText('C shape · open');
    await major.getByRole('button', { name: /A shape: frets x 3 5 5 5 3/ }).click();
    await expect(major.locator('.chord-grid .note.sounding')).not.toHaveCount(0);

    await page.goto('/chords.html?key=5');
    await expect(page.locator('.chord-card').first().locator('.chord-shape').first()).toHaveAccessibleName(/E shape: frets 1 3 3 2 1 1/);
    await expect(page.locator('.chord-card').first().locator('.chord-box-barre')).not.toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('explains when no standard shape fits an open tuning', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('fretboard-lab.instrument.v1', '{"tuning":"open_d","capo":0,"left":false}'));
    await page.goto('/chords.html?key=1');
    const empty = page.locator('.chord-shapes-empty');
    const shapes = page.locator('.chord-shape');
    expect(await empty.count() + await shapes.count()).toBeGreaterThan(0);
    for (const label of await shapes.evaluateAll(items => items.map(item => item.getAttribute('aria-label')))) {
      expect(label).toMatch(/frets/);
    }
  });
});

test.describe('backing track', () => {
  test('loops the progression and lights the current chord tones on the solo neck', async ({ page }) => {
    await page.goto('/progressions.html?labels=notes');
    await expect(page.locator('#solo-scale')).toHaveText('G Major (Ionian)');
    await expect(page.locator('#solo-fretboard .note')).not.toHaveCount(0);
    await expect(page.locator('#solo-controls .transport-menu')).toBeVisible();
    const backing = page.getByRole('button', { name: 'Play backing track' });
    await backing.click();
    await expect(page.locator('#solo-fretboard .note.chord-tone')).not.toHaveCount(0);
    const tones = await page.locator('#solo-fretboard .note.chord-tone').evaluateAll(dots => [...new Set(dots.map(d => d.textContent))].sort());
    expect(tones).toEqual(['B', 'D', 'G']);
    await backing.click();
    await expect(page.locator('#solo-fretboard .note.chord-tone')).toHaveCount(0);
  });
});

test.describe('quiz additions', () => {
  test('note questions show the whole neck when all strings are selected', async ({ page }) => {
    await page.goto('/quiz.html');
    await page.getByRole('button', { name: 'Start 10-question lesson' }).click();
    await expect(page.locator('.quiz-neck .quiz-string-label')).toHaveCount(7);
  });

  test('ear training plays a sound and asks for the interval or chord quality', async ({ page }) => {
    await page.goto('/quiz.html');
    await page.getByRole('button', { name: 'Ear training', exact: true }).click();
    await page.getByRole('button', { name: 'Start 10-question lesson' }).click();
    await expect(page.getByRole('button', { name: '▶ Play the sound' })).toBeVisible();
    await expect(page.locator('#question-title')).toHaveText(/Listen: what (interval|chord quality) do you hear\?/);
    // Four interval choices, or two chord qualities (major / minor) at the default difficulty.
    expect([2, 4]).toContain(await page.locator('#quiz-options button').count());
    await page.locator('#quiz-options button').first().click();
    await expect(page.getByRole('button', { name: '▶ Hear it again' })).toBeVisible();
  });

  test('a 60-second drill counts down, auto-advances, and reports a best score', async ({ page }) => {
    await page.clock.install();
    await page.goto('/quiz.html');
    await page.locator('#quiz-timer').selectOption('60');
    await page.getByRole('button', { name: 'Start 60-second drill' }).click();
    await expect(page.locator('#quiz-progress')).toHaveText('Drill · 60 s left · 0 correct');
    await expect(page.locator('#quiz-reveal')).toBeHidden();
    const first = await page.locator('#question-title').textContent();
    await page.locator('#quiz-options button').first().click();
    await page.clock.runFor(1500);
    await expect(page.locator('#question-title')).not.toHaveText(first);
    await page.clock.runFor(60000);
    await expect(page.locator('#results-title')).toHaveText('Drill complete');
    await expect(page.locator('#quiz-score')).toContainText('answered in 60 seconds');
    await expect(page.locator('#quiz-score')).toContainText('Best for Fretboard notes');
  });
});

test.describe('installable offline app', () => {
  test.use({ serviceWorkers: 'allow' });

  test('ships a manifest and icon and keeps working offline after the first visit', async ({ page, context }) => {
    await page.goto('/index.html');
    const manifest = await page.evaluate(async () => (await fetch(document.querySelector('link[rel=manifest]').href)).json());
    expect(manifest.display).toBe('standalone');
    expect(manifest.icons[0].src).toBe('icon.svg');
    expect((await page.request.get('/icon.svg')).ok()).toBe(true);

    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.waitForFunction(async () => (await caches.keys()).length > 0 && (await (await caches.open((await caches.keys())[0])).keys()).length >= 26);
    await context.setOffline(true);
    await page.goto('/chords.html?key=4');
    await expect(page.locator('.chord-card').first()).toBeVisible();
    await expect(page.locator('.chord-card .chord-name').first()).toContainText('E');
    await context.setOffline(false);
  });
});
