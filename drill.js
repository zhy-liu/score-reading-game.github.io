(() => {
  'use strict';

  const names = 'CDEFGAB';
  const semitones = [0, 2, 4, 5, 7, 9, 11];

  // Count staff steps from the bottom line, E4 in treble and G2 in bass.
  function range(clef, first, last) {
    const bottom = clef === 'treble' ? 4 * 7 + 2 : 2 * 7 + 4;
    return Array.from({ length: last - first + 1 }, (_, index) => {
      const step = first + index;
      const pitch = bottom + step;
      const octave = Math.floor(pitch / 7);
      const name = names[pitch % 7];
      const midi = (octave + 1) * 12 + semitones[pitch % 7];
      return Object.freeze({ clef, name, octave, midi, step });
    });
  }

  const levels = [
    { name: '入门', description: '高音谱号 C4–G4' },
    { name: '初级', description: '高音谱号 C4–F5' },
    { name: '进阶', description: '低音谱号 G2–C4' },
    { name: '挑战', description: '高低音谱号随机，含上下两条加线' },
  ];

  const pools = [
    range('treble', -2, 2),
    range('treble', -2, 8),
    range('bass', 0, 10),
    [...range('treble', -4, 12), ...range('bass', -4, 12)],
  ];

  function create(level) {
    if (!Number.isInteger(level) || level < 1 || level > pools.length) {
      throw new RangeError('Invalid practice level');
    }
    const pool = pools[level - 1];
    let bag = [];
    let previous;

    function next() {
      if (!bag.length) bag = pool.slice();
      // A majority letter must go next or the last two notes could be identical.
      const counts = {};
      let required;
      for (const { name } of bag) {
        counts[name] = (counts[name] || 0) + 1;
        if (counts[name] > bag.length / 2) required = name;
      }
      const choices = bag.filter(({ name }) => required ? name === required : name !== previous);
      const note = choices[Math.floor(Math.random() * choices.length)];
      bag.splice(bag.indexOf(note), 1);
      previous = note.name;
      return note;
    }

    return { next };
  }

  const Drill = { levels, create };
  if (typeof window !== 'undefined') window.Drill = Drill;
  if (typeof module !== 'undefined' && module.exports) module.exports = Drill;
})();
