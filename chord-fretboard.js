/* Shared interval-colored neck for chord and progression diagrams. */
function renderChordFretboard(rootPc, chord, notes, fretCount, labelMode) {
  const intervals = chordIntervals(rootPc, chord);
  const names = new Map(chord.steps.map((step, index) => [(rootPc + step) % 12, notes[index]]));
  const grid = document.createElement('div');
  grid.className = 'fb-grid chord-grid';
  grid.style.setProperty('--fret-count', String(fretCount + 1));
  grid.style.gridTemplateColumns = `var(--label-col) repeat(${fretCount + 1}, 1fr)`;

  function cell(className, text = '') {
    const element = document.createElement('div');
    element.className = className;
    element.textContent = text;
    return element;
  }

  grid.appendChild(cell('fb-corner'));
  for (let fret = 0; fret <= fretCount; fret++) {
    const header = cell('fb-fretnum', String(fret));
    if (fret === 0) header.classList.add('open-col');
    if (fret === 1) header.classList.add('nut');
    if (DOUBLE_MARKERS.has(fret)) header.classList.add('marker', 'marker-2');
    else if (SINGLE_MARKERS.has(fret)) header.classList.add('marker');
    grid.appendChild(header);
  }

  for (let index = STRINGS.length - 1; index >= 0; index--) {
    const string = STRINGS[index];
    grid.appendChild(cell('fb-string-label', string.label));
    for (let fret = 0; fret <= fretCount; fret++) {
      const position = cell('fb-cell');
      if (fret === 0) position.classList.add('open-col');
      if (fret === 1) position.classList.add('nut');
      const pc = noteAt(string.pc, fret);
      if (intervals.has(pc)) {
        const interval = intervals.get(pc);
        const name = names.get(pc);
        const dot = document.createElement('span');
        dot.className = `note cat-${intervalCategory(interval)}`;
        dot.dataset.midi = String(string.midi + fret);
        dot.dataset.pc = String(pc);
        if (interval === 'R') dot.classList.add('is-root');
        dot.textContent = labelMode === 'intervals' ? interval : name;
        if (labelMode !== 'notes' && /[♭♯]/.test(interval)) {
          dot.classList.add(interval.includes('♭') ? 'degree-flat' : 'degree-sharp');
        }
        if (labelMode === 'both') {
          dot.classList.add('dot-both');
          const label = document.createElement('small');
          label.textContent = interval;
          dot.appendChild(label);
        }
        dot.title = `${name} — ${interval}`;
        dot.setAttribute('aria-label', `String ${6 - index}, fret ${fret}: ${name}, ${interval}`);
        position.appendChild(dot);
      }
      grid.appendChild(position);
    }
  }
  return grid;
}

/*
 * Playable chord shapes as small vertical chord boxes (strings across, frets
 * down) with finger numbers. Each box is a button that strums that voicing.
 */
function renderChordShapes(rootPc, chordKey, chordName) {
  const SVG = 'http://www.w3.org/2000/svg';
  const voicings = chordVoicings(rootPc, chordKey);
  const wrap = document.createElement('div');
  wrap.className = 'chord-shapes';
  if (!voicings.length) {
    const note = document.createElement('p');
    note.className = 'chord-shapes-empty';
    note.textContent = 'No standard CAGED shape fits this tuning. Use the full-neck map below to build your own.';
    wrap.append(note);
    return wrap;
  }
  const left = document.documentElement.dataset.hand === 'left';
  // The fret-number label sits beside the 1st string, so the grid shifts away from it.
  const edge = left ? 26 : 8;
  const x = (string) => edge + (left ? 5 - string : string) * 16;
  const node = (tag, attrs, text) => {
    const element = document.createElementNS(SVG, tag);
    Object.entries(attrs).forEach(([key, value]) => element.setAttribute(key, String(value)));
    if (text !== undefined) element.textContent = text;
    return element;
  };

  voicings.forEach((voicing) => {
    const fretted = voicing.frets.filter((fret) => fret !== null && fret > 0);
    // Boxes start at the nut when the shape fits in the first four frets; otherwise at its lowest fret.
    const start = Math.max(...fretted, 0) <= 4 ? 1 : Math.min(...fretted);
    const y = (fret) => 30 + (fret - start + 0.5) * 20;
    const svg = node('svg', { viewBox: '0 0 112 142', class: 'chord-box', 'aria-hidden': 'true', focusable: 'false' });
    svg.append(node('rect', { x: edge, y: 30, width: 80, height: 100, class: 'chord-box-board' }));
    for (let fret = 0; fret <= 5; fret++) {
      svg.append(node('line', { x1: edge, x2: edge + 80, y1: 30 + fret * 20, y2: 30 + fret * 20, class: fret === 0 && start === 1 ? 'chord-box-nut' : 'chord-box-fret' }));
    }
    for (let string = 0; string < 6; string++) {
      svg.append(node('line', { x1: x(string), x2: x(string), y1: 30, y2: 130, class: 'chord-box-string' }));
    }
    if (start > 1) svg.append(node('text', { x: left ? 18 : 96, y: y(start) + 4, class: 'chord-box-start', 'text-anchor': left ? 'end' : 'start' }, `${start}fr`));
    if (voicing.barre) {
      const [a, b] = [x(voicing.barre.from), x(voicing.barre.to)].sort((m, n) => m - n);
      svg.append(node('rect', { x: a - 7, y: y(voicing.barre.fret) - 7, width: b - a + 14, height: 14, rx: 7, class: 'chord-box-barre' }));
    }
    voicing.frets.forEach((fret, string) => {
      if (fret === null || fret === 0) {
        svg.append(node('text', { x: x(string), y: 22, class: 'chord-box-open', 'text-anchor': 'middle' }, fret === null ? '×' : '○'));
        return;
      }
      const isRoot = (STRINGS[string].pc + fret) % 12 === rootPc;
      svg.append(node('circle', { cx: x(string), cy: y(fret), r: 7, class: isRoot ? 'chord-box-dot is-root' : 'chord-box-dot' }));
      svg.append(node('text', { x: x(string), y: y(fret) + 3.5, class: 'chord-box-finger', 'text-anchor': 'middle' }, String(voicing.fingers[string])));
    });

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'chord-shape';
    const frets = voicing.frets.map((fret) => (fret === null ? 'x' : fret)).join(' ');
    button.setAttribute('aria-label', `Play ${chordName}, ${voicing.shape}: frets ${frets} from low string to high`);
    const caption = document.createElement('span');
    caption.className = 'chord-shape-caption';
    caption.textContent = voicing.minFret === 0 ? `${voicing.shape} · open` : voicing.shape;
    const tab = document.createElement('span');
    tab.className = 'chord-shape-frets';
    tab.textContent = frets;
    button.append(svg, caption, tab);
    button.addEventListener('click', () => Playback.playChord(voicing.midis));
    wrap.append(button);
  });
  return wrap;
}
