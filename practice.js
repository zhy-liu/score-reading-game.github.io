(() => {
  'use strict';

  const names = { right: '右手', left: '左手', both: '双手' };
  const clefs = { right: 'treble', left: 'bass' };
  const stages = Object.keys(names);

  function describe(notes) {
    return notes.length ? notes.map(n => n.label).join('+') : '休止';
  }

  // Each new attack defines one vertical slice of the music. For a held note,
  // use the printed head in this measure, including the far side of a tie.
  function questions(piece, stage) {
    if (stage !== 'both') {
      return piece.targets.filter(n => n.clef === clefs[stage]).map(n => ({
        stage, notes: [n], at: n.at, bar: n.bar, label: n.label,
      }));
    }
    return Array.from(new Set(piece.targets.map(n => n.at)), at => {
      const bar = Math.floor(at / piece.span);
      const hands = piece.tracks.map(track =>
        track[bar].find(e => e.at <= at && at < e.at + e.duration).notes);
      const pair = hands.map(describe);
      return { stage, notes: hands.flat(), at, bar, pair, label: pair.join(' / ') };
    });
  }

  function shuffle(list) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  // Each hand occurs twice among the answers. The player has to check both.
  function choices(piece, question) {
    const variants = question.pair.map((answer, hand) => {
      const events = piece.tracks[hand].flat();
      const values = events.filter(e => e.notes.length).map(e => describe(e.notes));
      const size = answer.split('+').length;
      const alternatives = [...new Set(values)].filter(s => s !== answer && s.split('+').length === size);
      if (alternatives.length) return shuffle(alternatives)[0];

      // A repeated chord may be the only chord in an excerpt. Change just
      // one component by a scale step, keeping the spelling in the current key.
      if (answer === '休止') return values[0] || (hand ? 'C' : 'G');
      const tones = answer.split('+');
      const alphabet = 'CDEFGAB';
      const i = Math.floor(Math.random() * tones.length);
      for (const step of shuffle([-1, 1, -2, 2])) {
        const letter = alphabet[(alphabet.indexOf(tones[i][0]) + step + 7) % 7];
        if (tones.some(tone => tone[0] === letter)) continue;
        const sign = Score.signatures[piece.key].includes(letter) ? Score.signs[Score.marks(piece.key)] : '';
        tones[i] = letter + sign;
        return tones.join('+');
      }
      return '休止';
    });
    const [r, l] = question.pair;
    const [dr, dl] = variants;
    return shuffle([[r, l], [r, dl], [dr, l], [dr, dl]]);
  }

  function demo(piece, stage) {
    if (stage === 'both') return piece;
    const notes = piece.targets.filter(n => n.clef === clefs[stage]);
    // Skip leading silent measures so even alternating-hand exercises start immediately.
    const offset = notes[0].at;
    const targets = notes.map(n => ({ ...n, at: n.at - offset }));
    const length = Math.max(...targets.map(n => n.at + n.duration));
    return { ...piece, targets, playbackLength: length };
  }

  const Score = typeof module !== 'undefined' && module.exports ? require('./score.js') : window.Score;
  const Practice = { stages, names, clefs, questions, choices, demo };
  if (typeof module !== 'undefined' && module.exports) module.exports = Practice;
  else window.Practice = Practice;
})();
