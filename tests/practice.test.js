const test = require('node:test');
const assert = require('node:assert/strict');
const Score = require('../score.js');
const Practice = require('../practice.js');

for (const grade of [1, 2, 3]) require(`../pieces/grade${grade}.js`);
const book = globalThis.PracticeBook;
const hands = { right: 'treble', left: 'bass' };

function excerpt(grade, page, no) {
  return Score.parse(book[grade].find(p => p.page === page && p.no === no));
}

test('practice progresses from right hand to left hand to both hands', () => {
  assert.deepEqual(Practice.stages, ['right', 'left', 'both']);
  assert.deepEqual(Practice.clefs, hands);
});

for (const grade of [1, 2, 3]) {
  test(`grade ${grade}: each hand has an individual question for every attacked note`, () => {
    assert.ok(book[grade].length >= 28);
    for (const source of book[grade]) {
      const piece = Score.parse(source);
      for (const [stage, clef] of Object.entries(hands)) {
        const id = `PDF ${piece.page}/${piece.no} ${stage}`;
        const notes = piece.targets.filter(n => n.clef === clef);
        const questions = Practice.questions(piece, stage);
        assert.ok(questions.length > 0, id);
        assert.equal(questions.length, notes.length, id);
        questions.forEach((q, i) => {
          const n = notes[i];
          assert.deepEqual([q.stage, q.at, q.bar, q.label], [stage, n.at, n.bar, n.label], id);
          assert.deepEqual(q.notes, [n], id);
        });
      }
    }
  });

  test(`grade ${grade}: joint questions cover every onset and all currently sounding pitches`, () => {
    for (const source of book[grade]) {
      const piece = Score.parse(source);
      const id = `PDF ${piece.page}/${piece.no}`;
      const questions = Practice.questions(piece, 'both');
      assert.ok(questions.length > 0, id);
      assert.deepEqual(questions.map(q => q.at), [...new Set(piece.targets.map(n => n.at))], id);
      for (const q of questions) {
        // Sounding durations already include ties. Check the printed heads independently.
        const active = piece.targets.filter(n => n.at <= q.at && q.at < n.at + n.duration);
        const parts = Object.values(hands).map(clef => active.filter(n => n.clef === clef));
        const pair = parts.map(part => part.map(n => n.label).join('+') || '休止');
        assert.equal(q.stage, 'both', id);
        assert.equal(q.bar, Math.floor(q.at / piece.span), id);
        assert.ok(q.notes.every(n => n.bar === q.bar), id);
        assert.deepEqual(q.notes.map(n => n.origin ?? n), parts.flat(), id);
        assert.deepEqual(q.pair, pair, id);
        assert.equal(q.label, pair.join(' / '), id);
      }
    }
  });

  test(`grade ${grade}: four unique choices require reading both hands`, () => {
    for (const source of book[grade]) {
      const piece = Score.parse(source);
      for (const q of Practice.questions(piece, 'both')) {
        const id = `PDF ${piece.page}/${piece.no} at ${q.at}`;
        const choices = Practice.choices(piece, q);
        assert.equal(choices.length, 4, id);
        assert.equal(new Set(choices.map(c => c.join('/'))).size, 4, id);
        for (const choice of choices) {
          assert.equal(choice.length, 2, id);
          for (const label of choice) assert.match(label, /^(休止|[A-G][♯♭]?(\+[A-G][♯♭]?)*)$/, id);
        }
        const [right, left] = q.pair;
        assert.equal(choices.filter(([r, l]) => r === right && l === left).length, 1, id);
        for (const i of [0, 1]) {
          const variants = choices.map(c => c[i]);
          assert.equal(new Set(variants).size, 2, id);
          assert.equal(variants.filter(v => v === q.pair[i]).length, 2, id);
        }
      }
    }
  });

  test(`grade ${grade}: solo demos trim outer rests but retain gaps, chords, ties and highlight indices`, () => {
    for (const source of book[grade]) {
      const piece = Score.parse(source);
      const original = structuredClone(piece.targets);
      for (const [stage, clef] of Object.entries(hands)) {
        const id = `PDF ${piece.page}/${piece.no} ${stage}`;
        const notes = original.filter(n => n.clef === clef);
        const offset = notes[0].at;
        const demo = Practice.demo(piece, stage);
        assert.deepEqual(demo.targets, notes.map(n => ({ ...n, at: n.at - offset })), id);
        assert.equal(demo.playbackLength, Math.max(...notes.map(n => n.at + n.duration)) - offset, id);
      }
      const both = Practice.demo(piece, 'both');
      assert.deepEqual(both.targets, original);
      assert.equal(both.playbackLength ?? both.span * 4, piece.span * 4);
      assert.deepEqual(piece.targets, original);
    }
  });
}

test('a tie in both hands does not create a new question at the barline', () => {
  const piece = excerpt(2, 85, 2);
  const times = Practice.questions(piece, 'both').map(q => q.at);
  assert.deepEqual(times.slice(0, 6), [0, 3, 4, 8, 9, 10]);
});

test('a tied chord follows the printed heads while the other hand plays or rests', () => {
  const piece = excerpt(3, 96, 5);
  const questions = Practice.questions(piece, 'both');
  assert.deepEqual(questions.map(q => [q.at, ...q.pair]), [
    [0, 'A+D', '休止'], [4, 'A+D', 'F'], [6, 'A+D', 'F'], [9, 'A+D', 'E'],
    [10, 'A+D', 'D'], [12, 'A+E', '休止'], [16, 'A+E', 'E'], [18, 'A+E', 'E'],
  ]);
  const heads = questions[2].notes.slice(0, 2);
  assert.deepEqual(heads, piece.tracks[0][1][0].notes);
  assert.deepEqual(heads.map(n => n.origin), questions[0].notes);
  assert.deepEqual(Practice.questions(piece, 'right').map(q => q.label), ['A', 'D', 'A', 'E']);
});

test('an isolated triad still has a three-note distractor against a held bass', () => {
  const piece = excerpt(2, 64, 7);
  const chord = Practice.questions(piece, 'both').at(-1);
  assert.deepEqual(chord.pair, ['C+E+G', 'C']);
  for (const [right] of Practice.choices(piece, chord)) {
    const tones = right.split('+');
    assert.equal(tones.length, 3);
    assert.equal(new Set(tones).size, 3);
  }
});
