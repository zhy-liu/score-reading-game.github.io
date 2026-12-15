const test = require('node:test');
const assert = require('node:assert/strict');
const Score = require('../score.js');

for (const grade of [1, 2, 3]) {
  require(`../pieces/grade${grade}.js`);
  test(`grade ${grade} has distinct, complete four-measure piano excerpts`, () => {
    const pieces = globalThis.PracticeBook[grade];
    assert.ok(pieces.length >= 12);
    assert.equal(new Set(pieces.map(p => [p.page, p.no].join('/'))).size, pieces.length);
    for (const source of pieces) {
      const { tracks, targets, span } = Score.parse(source);
      const [beats, unit] = source.meter.split('/').map(Number);
      const id = `PDF ${source.page}/${source.no}`;
      assert.equal(span, beats * 8 / unit, id);
      assert.equal(tracks.length, 2, id);
      for (const track of tracks) {
        assert.equal(track.length, 4, id);
        assert.equal(track[3].at(-1).tie, false, id);
        track.forEach((events, bar) => {
          let elapsed = 0;
          for (const event of events) {
            assert.equal(event.at, span * bar + elapsed, id);
            elapsed += event.duration;
          }
          assert.equal(elapsed, span, id);
        });
      }
      const attacks = tracks.flat(2).filter(e => !e.continued).flatMap(e => e.notes);
      assert.equal(targets.length, attacks.length, id);
      targets.forEach((n, i) => {
        assert.equal(n.index, i, id);
        if (i) {
          const prev = targets[i - 1];
          assert.ok(prev.at < n.at || (prev.at === n.at && prev.midi <= n.midi), id);
        }
        const natural = n.midi - ({ '#': 1, b: -1, '': 0 })[n.alter];
        assert.equal('C D EF G A B'[natural % 12], n.name, id);
        assert.equal(Math.floor(natural / 12) - 1, n.octave, id);
      });
    }
  });
}

function excerpt(grade, page, no) {
  return Score.parse(globalThis.PracticeBook[grade].find(p => p.page === page && p.no === no));
}

test('one fixed seven-key lower row covers every altered answer in each excerpt', () => {
  for (const source of Object.values(globalThis.PracticeBook).flat()) {
    const piece = Score.parse(source);
    const row = Score.keyRow(piece);
    assert.equal(row.length, 7);
    assert.ok(row.every(sign => sign === '#' || sign === 'b'));
    const altered = piece.targets.filter(note => note.alter);
    for (const note of altered) {
      assert.equal(row['CDEFGAB'.indexOf(note.name)], note.alter, `PDF ${piece.page}/${piece.no} ${note.label}`);
    }
    if (new Set(altered.map(note => note.alter)).size === 1) {
      assert.deepEqual(row, Array(7).fill(altered[0].alter));
    }
  }
});

test('mixed excerpts keep F sharp accessible alongside B flat and E flat', () => {
  assert.equal(Score.keyRow(excerpt(2, 78, 3)).join(''), 'bbb#bbb');
  assert.equal(Score.keyRow(excerpt(2, 82, 2)).join(''), 'bbbbbbb');
  assert.equal(Score.keyRow(excerpt(3, 98, 3)).join(''), '#######');
});

test('key signatures span octaves, while accidentals reset by pitch, staff and measure', () => {
  const score = Score.parse({
    key: 'D', meter: '4/4',
    top: 'F4:2 F4:2 F#5:2 F#4:2 | C5:4 C5:4 | C#5:8 | R:8',
    bottom: 'R:2 F#4:2 F#3:4 | R:8 | R:8 | R:8',
  });
  const marks = score.tracks.map(track => track.flat().flatMap(e => e.notes.map(n => n.mark)));
  assert.deepEqual(marks, [['n', '', '', '#', 'n', '', ''], ['', '']]);
  const flats = excerpt(1, 38, 1).targets.filter(n => n.name === 'B');
  assert.deepEqual(flats.map(n => [n.midi, n.mark, n.label]), [[58, '', 'B♭'], [70, '', 'B♭'], [58, '', 'B♭']]);
  const chromatic = excerpt(3, 106, 4).targets.filter(n => n.bar === 3 && n.clef === 'bass');
  assert.deepEqual(chromatic.map(n => [n.midi, n.mark]), [[58, '#'], [56, '#'], [58, '']]);
});

test('simultaneous chord and melody are read low to high, preserving repeated pitches', () => {
  const { targets } = excerpt(3, 98, 3);
  assert.deepEqual(targets.slice(0, 5).map(n => [n.at, n.midi, n.step, n.clef]), [
    [0, 50, 4, 'bass'], [0, 57, 8, 'bass'], [0, 74, 6, 'treble'],
    [2, 74, 6, 'treble'], [3, 73, 5, 'treble'],
  ]);
});

test('a held note spans the barline without creating another answer or shifting sixteenths', () => {
  const { tracks, targets } = excerpt(3, 122, 1);
  const start = tracks[0][0][1];
  const continuation = tracks[0][1][0];
  assert.equal(start.duration, 2);
  assert.equal(start.notes[0].duration, 3);
  assert.equal(continuation.notes[0].origin, start.notes[0]);
  assert.deepEqual(targets.filter(n => n.clef === 'treble').map(n => n.at), [1, 4, 4.5, 5, 7, 10, 10.5, 11]);
});

test('invalid measures and ties are rejected', () => {
  const base = { key: 'C', meter: '2/4', bottom: 'R:4 | R:4 | R:4 | R:4' };
  for (const top of [
    'C4:4 | C4:4',
    'C4:2 | C4:4 | C4:4 | C4:4',
    'R:4~ | C4:4 | C4:4 | C4:4',
    'C4:4~ | D4:4 | C4:4 | C4:4',
    'C4:4 | C4:4 | C4:4 | C4:4~',
  ]) {
    assert.throws(() => Score.parse({ ...base, top }), /measure|tie/);
  }
});
