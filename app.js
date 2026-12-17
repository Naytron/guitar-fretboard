/*
 * App shell shared by every page: the instrument menu (tuning, capo, left- or
 * right-handed neck), the daily practice streak, and offline support.
 * Loaded right after fretboard.engine.js so the tuning applies before any neck renders.
 */
const AppShell = (() => {
  'use strict';

  const INSTRUMENT_KEY = 'fretboard-lab.instrument.v1';
  const STREAK_KEY = 'fretboard-lab.streak.v1';
  const MAX_CAPO = 7;

  /* Storage can be missing or throw (private mode, blocked site data); the app still works without it. */
  function load(key) {
    try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; }
  }
  function save(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* not persisted */ }
  }

  /* ---- Instrument: tuning, capo, handedness ---- */
  function readInstrument() {
    const saved = load(INSTRUMENT_KEY) || {};
    return {
      tuning: Object.hasOwn(TUNINGS, saved.tuning) ? saved.tuning : 'standard',
      capo: Number.isInteger(saved.capo) && saved.capo >= 0 && saved.capo <= MAX_CAPO ? saved.capo : 0,
      left: saved.left === true,
    };
  }

  let instrument = null;

  function applyInstrument() {
    applyTuning(instrument.tuning, instrument.capo);
    document.documentElement.dataset.hand = instrument.left ? 'left' : 'right';
  }

  function describe() {
    const names = STRINGS.map((string) => string.label.split('· ')[1].replace(/^./, (c) => c.toUpperCase()));
    const capo = instrument.capo ? ` · capo ${instrument.capo}` : '';
    return { name: `${TUNINGS[instrument.tuning].name}${capo}`, notes: names.join(' ') };
  }

  function buildMenu() {
    const topbar = document.querySelector('.topbar');
    if (!topbar) return;
    const menu = document.createElement('details');
    menu.className = 'tuning-chip instrument-menu';
    const summary = document.createElement('summary');
    summary.innerHTML = '<span class="status-dot" aria-hidden="true"></span><span class="instrument-name"></span><strong class="instrument-notes"></strong>';
    const panel = document.createElement('div');
    panel.className = 'instrument-panel';

    const tuning = document.createElement('select');
    tuning.id = 'instrument-tuning';
    Object.entries(TUNINGS).forEach(([key, def]) => tuning.add(new Option(def.name, key)));
    const capo = document.createElement('select');
    capo.id = 'instrument-capo';
    for (let fret = 0; fret <= MAX_CAPO; fret++) capo.add(new Option(fret ? `Fret ${fret}` : 'No capo', String(fret)));
    const left = document.createElement('input');
    left.type = 'checkbox';
    left.id = 'instrument-left';

    const field = (label, control, help) => {
      const wrap = document.createElement('label');
      wrap.className = 'instrument-field';
      wrap.htmlFor = control.id;
      wrap.append(label);
      if (help) {
        const small = document.createElement('small');
        small.textContent = help;
        wrap.append(small);
      }
      return [wrap, control];
    };
    const hand = document.createElement('label');
    hand.className = 'instrument-hand';
    hand.htmlFor = left.id;
    hand.append(left, ' Left-handed neck (nut on the right)');
    panel.append(
      ...field('Tuning', tuning),
      ...field('Capo', capo, 'Fret numbers count up from the capo.'),
      hand,
    );
    menu.append(summary, panel);
    // One right-hand topbar cell holds the streak and the instrument menu, keeping the 3-column header.
    const tools = document.createElement('div');
    tools.className = 'topbar-tools';
    tools.append(menu);
    const chip = topbar.querySelector('.tuning-chip');
    if (chip) chip.replaceWith(tools);
    else topbar.append(tools);

    const sync = () => {
      tuning.value = instrument.tuning;
      capo.value = String(instrument.capo);
      left.checked = instrument.left;
      const { name, notes } = describe();
      menu.querySelector('.instrument-name').textContent = name;
      menu.querySelector('.instrument-notes').textContent = notes;
      summary.setAttribute('aria-label', `Instrument: ${name} tuning, ${notes}${instrument.left ? ', left-handed' : ''}. Change tuning, capo or handedness.`);
      document.querySelectorAll('.shell-title').forEach((title) => { title.textContent = `${name} tuning`; });
    };
    const update = () => {
      instrument = { tuning: tuning.value, capo: Number(capo.value), left: left.checked };
      save(INSTRUMENT_KEY, instrument);
      applyInstrument();
      sync();
      document.dispatchEvent(new CustomEvent('instrumentchange'));
    };
    [tuning, capo, left].forEach((control) => control.addEventListener('change', update));
    document.addEventListener('click', (event) => { if (!menu.contains(event.target)) menu.open = false; });
    menu.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && menu.open) { menu.open = false; summary.focus(); }
    });
    sync();
  }

  /* ---- Daily practice streak ---- */
  function dayKey(date) {
    const pad = (value) => String(value).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }

  function daysBetween(from, to) {
    const [a, b] = [from, to].map((key) => Date.UTC(...key.split('-').map((part, index) => Number(part) - (index === 1 ? 1 : 0))));
    return Math.round((b - a) / 86400000);
  }

  /* Pure: the streak after practising on `today` (YYYY-MM-DD, local). */
  function nextStreak(state, today) {
    if (!state || typeof state.last !== 'string' || !Number.isInteger(state.count)) return { last: today, count: 1, best: 1 };
    const gap = daysBetween(state.last, today);
    if (gap <= 0) return state;
    const count = gap === 1 ? state.count + 1 : 1;
    return { last: today, count, best: Math.max(state.best || 0, count) };
  }

  /* Pure: the streak to show on `today` — it lapses after a missed day. */
  function currentStreak(state, today) {
    if (!state || typeof state.last !== 'string') return 0;
    return daysBetween(state.last, today) <= 1 ? state.count : 0;
  }

  function renderStreak() {
    const chip = document.querySelector('.streak-chip');
    if (!chip) return;
    const state = load(STREAK_KEY);
    const today = dayKey(new Date());
    const count = currentStreak(state, today);
    chip.hidden = count === 0;
    chip.textContent = `${count}-day streak`;
    const practisedToday = state?.last === today;
    chip.title = `${practisedToday ? 'Practised today.' : 'Play, quiz, or mark a lesson today to keep it going.'} Best: ${state?.best || count} days. Saved only in this browser.`;
    chip.classList.toggle('streak-pending', !practisedToday);
  }

  function recordPractice() {
    const today = dayKey(new Date());
    const state = load(STREAK_KEY);
    if (state?.last === today) return;
    save(STREAK_KEY, nextStreak(state, today));
    renderStreak();
  }

  function buildStreak() {
    const tools = document.querySelector('.topbar-tools');
    if (!tools) return;
    const chip = document.createElement('span');
    chip.className = 'streak-chip';
    chip.setAttribute('role', 'status');
    chip.hidden = true;
    tools.prepend(chip);
    renderStreak();
    ['playback:note', 'fretboard:practice'].forEach((type) => document.addEventListener(type, recordPractice));
  }

  /* ---- Offline: cache the app so it installs and opens without a connection ---- */
  function registerWorker() {
    if (!('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return;
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch(() => { /* offline support is optional */ });
    });
  }

  if (typeof document !== 'undefined') {
    instrument = readInstrument();
    applyInstrument();
    document.addEventListener('DOMContentLoaded', () => {
      buildMenu();
      buildStreak();
    });
    registerWorker();
  }

  return { nextStreak, currentStreak, dayKey, recordPractice };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = AppShell;
