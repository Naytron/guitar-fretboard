/*
 * Playback — tiny Web Audio synth so scales, modes, chords, and progressions can
 * be heard. No samples, no dependencies; every pitch comes from the same pitch
 * classes the diagrams draw. Audio only starts from a user gesture.
 *
 * Shared practice tools live here too: a tempo setting, looping, a metronome,
 * a root drone, tap-a-dot-to-hear, and highlighting of the dots that are sounding.
 */
const Playback = (() => {
  'use strict';

  const SETTINGS_KEY = 'fretboard-lab.playback.v1';
  const MIDI_C3 = 48;
  const MIN_BPM = 40;
  const MAX_BPM = 200;

  let context;
  let activeStop = null;
  let highlightTimers = [];
  let metronome = null;
  let drone = null;

  const settings = (() => {
    const fallback = { bpm: 100, loop: false };
    try {
      const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
      const bpm = Number(saved?.bpm);
      return {
        bpm: Number.isInteger(bpm) && bpm >= MIN_BPM && bpm <= MAX_BPM ? bpm : fallback.bpm,
        loop: saved?.loop === true,
      };
    } catch {
      return fallback;
    }
  })();

  function persist() {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch { /* not persisted */ }
  }

  const beat = () => 60 / settings.bpm;

  function audioContext() {
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    context ??= new Ctor();
    if (context.state === 'suspended') context.resume();
    return context;
  }

  const frequency = midi => 440 * 2 ** ((midi - 69) / 12);

  /* Pitch classes → ascending MIDI numbers starting at the tonic in the C3 octave. */
  function scaleMidis(rootPc, steps) {
    const tonic = MIDI_C3 + rootPc;
    return [...steps.map(step => tonic + step), tonic + 12];
  }

  /* Up the scale and back down, so a loop returns to the tonic. */
  function scaleUpDown(rootPc, steps) {
    const up = scaleMidis(rootPc, steps);
    return [...up, ...up.slice(0, -1).reverse()];
  }

  function chordMidis(rootPc, steps) {
    const root = MIDI_C3 + rootPc;
    return steps.map(step => root + step);
  }

  function pluck(ac, destination, midi, at, duration, peak) {
    const osc = ac.createOscillator();
    const filter = ac.createBiquadFilter();
    const gain = ac.createGain();
    osc.type = 'triangle';
    osc.frequency.value = frequency(midi);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2400, at);
    filter.frequency.exponentialRampToValueAtTime(600, at + duration);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(peak, at + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    osc.connect(filter).connect(gain).connect(destination);
    osc.start(at);
    osc.stop(at + duration + 0.05);
    return osc;
  }

  /* ---- Dot highlighting: tell the page which pitches are sounding ---- */
  function announce(midis, duration) {
    document.dispatchEvent(new CustomEvent('playback:note', { detail: { midis, duration } }));
  }

  function clearHighlights() {
    highlightTimers.forEach(clearTimeout);
    highlightTimers = [];
    document.querySelectorAll('.note.sounding, .note.chord-tone').forEach((dot) => dot.classList.remove('sounding', 'chord-tone'));
  }

  function highlight({ midis, duration }) {
    const exact = midis.map((midi) => `.note[data-midi="${midi}"]`).join(',');
    const pcs = [...new Set(midis.map((midi) => midi % 12))];
    const followers = pcs.map((pc) => `[data-follow-chord] .note[data-pc="${pc}"]`).join(',');
    const dots = [...document.querySelectorAll(exact)];
    const tones = [...document.querySelectorAll(followers)];
    if (tones.length) document.querySelectorAll('[data-follow-chord] .note.chord-tone').forEach((dot) => dot.classList.remove('chord-tone'));
    dots.forEach((dot) => dot.classList.add('sounding'));
    tones.forEach((dot) => dot.classList.add('chord-tone'));
    highlightTimers.push(setTimeout(() => {
      dots.forEach((dot) => dot.classList.remove('sounding'));
    }, Math.min(duration, beat()) * 1000));
  }

  function stop() {
    if (activeStop) activeStop();
    activeStop = null;
    clearHighlights();
  }

  /*
   * events: [{ midis: number[], at: seconds, duration: seconds }]
   * Notes inside one event are strummed slightly apart so chords sound plucked.
   */
  function schedule(events, onDone) {
    const ac = audioContext();
    if (!ac) return false;
    stop();
    const master = ac.createGain();
    master.gain.value = 0.9;
    master.connect(ac.destination);
    const start = ac.currentTime + 0.03;
    const oscillators = [];
    let end = start;
    for (const event of events) {
      event.midis.forEach((midi, index) => {
        const at = start + event.at + index * 0.035;
        oscillators.push(pluck(ac, master, midi, at, event.duration, (event.peak ?? 0.22) / Math.sqrt(event.midis.length)));
        end = Math.max(end, at + event.duration);
      });
      if (event.announce !== false) {
        highlightTimers.push(setTimeout(() => announce(event.midis, event.duration), (start - ac.currentTime + event.at) * 1000));
      }
    }
    // A melody is "done" when its last note starts to fade, so loops stay in time.
    const length = events.reduce((total, event) => Math.max(total, event.at + (event.span ?? event.duration)), 0);
    const timer = setTimeout(() => { activeStop = null; onDone?.(); }, (start - ac.currentTime + length) * 1000 + 30);
    activeStop = () => {
      clearTimeout(timer);
      for (const osc of oscillators) { try { osc.stop(); } catch { /* already stopped */ } }
      master.disconnect();
      onDone?.(true);
    };
    return true;
  }

  function playNote(midi) {
    return schedule([{ midis: [midi], at: 0, duration: 1.2 }]);
  }

  /* One note per beat at the current tempo. */
  function playMelody(midis, onDone) {
    const step = beat();
    return schedule(midis.map((midi, index) => ({ midis: [midi], at: index * step, duration: step * 1.6, span: step })), onDone);
  }

  function playChord(midis, onDone) {
    return schedule([{ midis, at: 0, duration: 1.6 }], onDone);
  }

  /*
   * A backing track: one bar of four beats per chord — a bass root on beat 1
   * and a strum on beats 1 and 3 — so it can loop under a solo.
   */
  function playProgression(chords, onDone) {
    const step = beat();
    const events = chords.flatMap((midis, index) => {
      const bar = index * step * 4;
      return [
        { midis: [midis[0] - 12], at: bar, duration: step * 4, span: step * 4, peak: 0.28, announce: false },
        { midis, at: bar, duration: step * 2, span: step * 2 },
        { midis, at: bar + step * 2, duration: step * 2, span: step * 2, announce: false },
      ];
    });
    return schedule(events, onDone);
  }

  /* ---- Metronome: a look-ahead scheduler keeps clicks steady between timer ticks ---- */
  function click(ac, at, accent) {
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = 'square';
    osc.frequency.value = accent ? 1600 : 1100;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(accent ? 0.25 : 0.15, at + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.04);
    osc.connect(gain).connect(ac.destination);
    osc.start(at);
    osc.stop(at + 0.05);
  }

  function startMetronome() {
    const ac = audioContext();
    if (!ac) return false;
    let next = ac.currentTime + 0.05;
    let count = 0;
    const tick = () => {
      while (next < ac.currentTime + 0.12) {
        click(ac, next, count % 4 === 0);
        next += beat();
        count += 1;
      }
    };
    tick();
    metronome = setInterval(tick, 25);
    return true;
  }

  function stopMetronome() {
    clearInterval(metronome);
    metronome = null;
  }

  /* ---- Drone: a held root (low octave + one above) to hear scale colours against ---- */
  function startDrone(rootPc) {
    const ac = audioContext();
    if (!ac) return false;
    const gain = ac.createGain();
    gain.gain.setValueAtTime(0.0001, ac.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.12, ac.currentTime + 0.4);
    gain.connect(ac.destination);
    const oscillators = [0, 12].map((octave) => {
      const osc = ac.createOscillator();
      osc.type = octave ? 'sine' : 'triangle';
      osc.connect(gain);
      osc.start();
      return { osc, octave };
    });
    drone = {
      tune(pc) { oscillators.forEach(({ osc, octave }) => osc.frequency.setTargetAtTime(frequency(36 + pc + octave), ac.currentTime, 0.05)); },
      stop() {
        gain.gain.setTargetAtTime(0.0001, ac.currentTime, 0.08);
        oscillators.forEach(({ osc }) => osc.stop(ac.currentTime + 0.5));
      },
    };
    drone.tune(rootPc);
    return true;
  }

  function stopDrone() {
    drone?.stop();
    drone = null;
  }

  /* ---- Buttons ---- */
  function toggleButton(label, className) {
    const element = document.createElement('button');
    element.type = 'button';
    element.className = className;
    const icon = document.createElement('span');
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = '▶';
    const text = document.createElement('span');
    text.textContent = label;
    element.append(icon, text);
    element.setAttribute('aria-pressed', 'false');
    const set = (on) => {
      icon.textContent = on ? '■' : '▶';
      element.setAttribute('aria-pressed', String(on));
    };
    const unavailable = () => {
      text.textContent = 'Audio unavailable';
      element.disabled = true;
    };
    return { element, set, unavailable };
  }

  /* A labelled play button that toggles to Stop while audio runs, and repeats when Loop is on. */
  function button(label, play, className = 'play-button') {
    const { element, set, unavailable } = toggleButton(label, className);
    let playing = false;
    const done = (stopped) => {
      if (playing && !stopped && settings.loop && play(done)) return;
      playing = false;
      set(false);
    };
    element.addEventListener('click', () => {
      if (playing) { playing = false; stop(); return; }
      if (!play(done)) { unavailable(); return; }
      playing = true;
      set(true);
    });
    return element;
  }

  /*
   * Practice transport: tempo, loop, metronome, and (when the page has a root) a drone.
   * options.rootPc() returns the page's current root pitch class.
   */
  function transport(options = {}) {
    // A compact pop-over beside the Play button keeps the neck near the top of the page.
    const menu = document.createElement('details');
    menu.className = 'transport-menu';
    const summary = document.createElement('summary');
    const summaryText = document.createElement('span');
    summary.append(summaryText);
    const bar = document.createElement('div');
    bar.className = 'transport';
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', 'Practice tools');
    const describe = () => {
      summaryText.textContent = `Tools · ${settings.bpm} BPM${settings.loop ? ' · loop' : ''}`;
    };

    const tempo = document.createElement('label');
    tempo.className = 'transport-tempo';
    const range = document.createElement('input');
    range.type = 'range';
    range.min = String(MIN_BPM);
    range.max = String(MAX_BPM);
    range.step = '5';
    range.value = String(settings.bpm);
    range.setAttribute('aria-label', 'Tempo in beats per minute');
    const readout = document.createElement('output');
    readout.textContent = `${settings.bpm} BPM`;
    range.addEventListener('input', () => {
      settings.bpm = Number(range.value);
      readout.textContent = `${settings.bpm} BPM`;
      describe();
      persist();
    });
    tempo.append('Tempo', range, readout);

    const loopLabel = document.createElement('label');
    loopLabel.className = 'transport-loop';
    const loop = document.createElement('input');
    loop.type = 'checkbox';
    loop.checked = settings.loop;
    loop.addEventListener('change', () => { settings.loop = loop.checked; describe(); persist(); });
    loopLabel.append(loop, 'Loop playback');

    const metro = toggleButton('Metronome', 'play-button play-button-small');
    metro.element.addEventListener('click', () => {
      if (metronome) { stopMetronome(); metro.set(false); return; }
      if (!startMetronome()) { metro.unavailable(); return; }
      metro.set(true);
    });

    bar.append(tempo, loopLabel, metro.element);

    if (options.rootPc) {
      const droneButton = toggleButton('Root drone', 'play-button play-button-small');
      droneButton.element.addEventListener('click', () => {
        if (drone) { stopDrone(); droneButton.set(false); return; }
        if (!startDrone(options.rootPc())) { droneButton.unavailable(); return; }
        droneButton.set(true);
      });
      document.getElementById('root')?.addEventListener('change', () => drone?.tune(options.rootPc()));
      bar.append(droneButton.element);
    }
    menu.append(summary, bar);
    menu.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && menu.open) { menu.open = false; summary.focus(); }
    });
    describe();
    return menu;
  }

  if (typeof document !== 'undefined') {
    // Tap or click any dot to hear that exact string and fret.
    document.addEventListener('click', (event) => {
      const dot = event.target.closest?.('.note[data-midi]');
      if (dot) playNote(Number(dot.dataset.midi));
    });
    document.addEventListener('playback:note', (event) => highlight(event.detail));
  }

  return { scaleMidis, scaleUpDown, chordMidis, playNote, playMelody, playChord, playProgression, stop, button, transport, settings };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = Playback;
