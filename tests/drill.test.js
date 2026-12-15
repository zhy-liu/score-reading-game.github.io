const test = require('node:test');
const assert = require('node:assert/strict');
const Drill = require('../drill.js');

// Expected MIDI pitches in ascending staff order for each clef.
const cases = [
  { treble: [60, 62, 64, 65, 67] },
  { treble: [60, 62, 64, 65, 67, 69, 71, 72, 74, 76, 77] },
  { bass: [43, 45, 47, 48, 50, 52, 53, 55, 57, 59, 60] },
  {
    treble: [57, 59, 60, 62, 64, 65, 67, 69, 71, 72, 74, 76, 77, 79, 81, 83, 84],
    bass: [36, 38, 40, 41, 43, 45, 47, 48, 50, 52, 53, 55, 57, 59, 60, 62, 64],
  },
];

cases.forEach((ranges, index) => {
  test(`level ${index + 1} covers each pitch once per cycle without successive equal answers`, () => {
    const drill = Drill.create(index + 1);
    const size = Object.values(ranges).flat().length;
    let previous;
    for (let cycle = 0; cycle < 100; cycle++) {
      const notes = Array.from({ length: size }, drill.next);
      for (const { name, octave, midi } of notes) {
        assert.notEqual(name, previous);
        assert.equal(name, 'C D EF G A B'[midi % 12]);
        assert.equal(octave, Math.floor(midi / 12) - 1);
        previous = name;
      }
      for (const [clef, expected] of Object.entries(ranges)) {
        const ordered = notes.filter(note => note.clef === clef).sort((a, b) => a.step - b.step);
        assert.deepEqual(ordered.map(note => note.midi), expected);
        const bottom = expected.indexOf(clef === 'treble' ? 64 : 43);
        assert.deepEqual(ordered.map(note => note.step), expected.map((_, i) => i - bottom));
      }
    }
  });
});

test('only the four numbered levels are accepted', () => {
  assert.deepEqual(Drill.levels.map(level => level.name), ['入门', '初级', '进阶', '挑战']);
  for (const invalid of [0, 1.5, 5, NaN, undefined, '1']) {
    assert.throws(() => Drill.create(invalid), RangeError);
  }
});
