(() => {
  'use strict';

  // Pitch spellings include the effect of both the key and any local accidental.
  const signatures = {
    C: '', G: 'F', D: 'FC', A: 'FCG', F: 'B', Bb: 'BE', Eb: 'BEA',
  };
  const accidentals = { '#': 1, '': 0, b: -1 };
  const signs = { '#': '♯', '': '', b: '♭' };
  const pitches = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const marks = key => signatures[key].startsWith('B') ? 'b' : '#';

  // Keep the same seven accidentals throughout an excerpt. A local sharp
  // in a flat key (or vice versa) takes priority in its own column.
  function keyRow({ key, targets }) {
    const required = new Map();
    for (const { name, alter } of targets) {
      if (alter) required.set(name, alter);
    }
    const kinds = new Set(required.values());
    const fallback = kinds.size === 1 ? kinds.values().next().value : marks(key);
    return Array.from('CDEFGAB', name => required.get(name) || fallback);
  }

  function pitch(token, clef, key, ledger) {
    const [, name, alter, register] = /^([A-G])([#b]?)([1-7])$/.exec(token);
    const octave = Number(register);
    const midi = (octave + 1) * 12 + pitches[name] + accidentals[alter];
    const step = octave * 7 + 'CDEFGAB'.indexOf(name) - (clef === 'treble' ? 30 : 18);
    const position = name + octave;
    const previous = ledger.get(position) ?? (signatures[key].includes(name) ? marks(key) : '');
    const mark = alter === previous ? '' : alter || 'n';
    ledger.set(position, alter);
    return { name, alter, octave, midi, step, clef, mark, label: name + signs[alter] };
  }

  function parse(source) {
    const { key, meter, page, no } = source;
    const [beats, unit] = meter.split('/').map(Number);
    // One unit is an eighth note. Sixteenth notes use 0.5, so all times are exact.
    const span = beats * 8 / unit;
    const tracks = [];
    const targets = [];
    function check(test, message) {
      if (!test) throw Error(`PDF ${page}/${no}: ${message}`);
    }
    check(signatures[key] !== undefined && span > 0, 'invalid signature');
    for (const clef of ['treble', 'bass']) {
      const bars = (clef === 'treble' ? source.top : source.bottom).split('|');
      check(bars.length === 4, 'expected four measures');
      let tied;
      const track = bars.map((barText, bar) => {
        const ledger = new Map();
        let time = 0;
        const entries = barText.trim().split(/\s+/).map(token => {
          const [names, value] = token.split(':');
          const tie = value.endsWith('~');
          const duration = Number(value.replace(/~$/, ''));
          check([.5, 1, 1.5, 2, 3, 4, 6, 8].includes(duration), token);
          const at = bar * span + time;
          const notes = names === 'R' ? [] : names.split('+').map(name => ({
            ...pitch(name, clef, key, ledger), bar, at, duration,
          }));
          check(!tie || notes.length, 'a rest cannot be tied');
          const event = { clef, time, duration, bar, at, notes, tie, continued: !!tied };
          if (tied) {
            check(tied.length === notes.length && notes.every((n, i) => n.midi === tied[i].midi), 'broken tie');
            notes.forEach((note, i) => {
              note.origin = tied[i];
              note.mark = '';
              tied[i].duration += duration;
            });
          } else {
            targets.push(...notes);
          }
          tied = tie ? tied || notes : null;
          time += duration;
          return event;
        });
        check(time === span, `${clef} measure ${bar + 1} length ${time}, expected ${span}`);
        return entries;
      });
      check(!tied, 'unresolved tie');
      tracks.push(track);
    }
    // At each onset read the lower pitch first, including simultaneous hands.
    targets.sort((a, b) => a.at - b.at || a.midi - b.midi || (a.clef === 'bass' ? -1 : 1));
    targets.forEach((n, i) => { n.index = i; });
    check(targets.length, 'no playable notes');
    return { page, no, meter, key, span, tracks, targets };
  }

  const Score = { parse, signatures, marks, signs, keyRow };
  if (typeof module !== 'undefined' && module.exports) module.exports = Score;
  else window.Score = Score;
})();
