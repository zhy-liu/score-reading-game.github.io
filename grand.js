(() => {
  'use strict';

  const paths = { ...Staff.paths, ...MusicGlyphs };
  const staffGap = 9;
  const heightFor = stage => stage === 'both' ? staffGap + 8.8 : 9.6;
  const visibleTracks = stage => stage === 'both' ? [0, 1] : [stage === 'right' ? 0 : 1];
  const ink = '#38324c';
  const glyph = (name, x, y, scale = .004) =>
    `<path transform="translate(${x} ${y}) scale(${scale} ${-scale})" d="${paths[name]}"/>`;
  const stroke = (x1, y1, x2, y2, width = .095) =>
    `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="currentColor" stroke-width="${width}"/>`;
  const anchor = (n, base) => base - n.step / 2;
  const dotted = duration => [1.5, 3, 6].includes(duration);
  const dot = (x, y) => `<circle cx="${x}" cy="${Number.isInteger(y) ? y - .5 : y}" r=".16"/>`;
  const index = n => n.origin?.index ?? n.index;

  const timePosition = key => 5.5 + Score.signatures[key].length * 1.12;

  function header(piece, width, tracks) {
    const { key, meter } = piece;
    const sharp = Score.marks(key) === '#';
    const count = Score.signatures[key].length;
    const brace = glyph('brace', .15, staffGap + 4, (staffGap + 4) / 1000);
    let svg = tracks.length === 2 ? brace + stroke(1.38, 0, 1.38, staffGap + 4, .14) : '';
    const timeX = timePosition(key);
    for (const [rowIndex, staff] of tracks.entries()) {
      const base = rowIndex * staffGap;
      for (let row = 0; row < 5; row++) svg += stroke(1.38, base + row, width, base + row, .085);
      svg += glyph(staff ? 'bass' : 'treble', 1.98, base + (staff ? 1 : 3));
      const pos = sharp ? [0, 1.5, -.5] : [2, .5, 2.5];
      for (let i = 0; i < count; i++) {
        svg += glyph(sharp ? '#' : 'b', 5.1 + 1.12 * i, base + pos[i] + staff);
      }
      const [upper, lower] = meter.split('/');
      svg += glyph(upper, timeX, base + 1) + glyph(lower, timeX, base + 3);
    }
    return svg;
  }

  function columns(piece, bar, tracks) {
    const positions = new Map();
    for (const staff of tracks) {
      for (const e of piece.tracks[staff][bar]) {
        const acc = e.notes.some(n => n.mark);
        const previous = positions.get(e.time) || 0;
        positions.set(e.time, Math.max(previous, acc ? 1.22 : 0));
      }
    }
    const times = [...positions.keys()].sort((a, b) => a - b);
    let width = 1.3;
    const offsets = new Map();
    times.forEach((t, i) => {
      width += positions.get(t);
      offsets.set(t, width);
      const delta = (times[i + 1] ?? piece.span) - t;
      width += 1.08 + 1.05 * Math.sqrt(delta);
    });
    return { offsets, width };
  }

  function groupBeams(events, meter) {
    const groups = [];
    const pulse = meter.endsWith('/8') ? 3 : meter === '4/4' ? 4 : 2;
    for (const e of events) {
      const last = groups.at(-1);
      const short = e.duration < 2 && e.notes.length;
      if (short && last?.short && Math.floor(last[0].time / pulse) === Math.floor(e.time / pulse)) {
        last.push(e);
      } else {
        const group = [e];
        group.short = short;
        groups.push(group);
      }
    }
    return groups;
  }

  function drawGroup(group, base, bar) {
    const ys = group.flatMap(e => e.notes.map(n => anchor(n, base)));
    const up = Math.max(...ys) + Math.min(...ys) > 2 * (base - 2);
    const direction = up ? -1 : 1;
    let svg = '';
    const stems = [];
    for (const { x, notes, duration, wholeRest } of group) {
      if (!notes.length) {
        const d = wholeRest ? 8 : dotted(duration) ? duration * 2 / 3 : duration;
        svg += glyph(`rest${d}`, x - .56, base - (d === 8 ? 3 : 2));
        if (!wholeRest && dotted(duration)) svg += dot(x + 1, base - 2);
        continue;
      }
      const head = duration === 8 ? 'whole' : duration >= 4 ? 'half' : 'head';
      const halfWidth = duration === 8 ? .844 : .59;
      const top = anchor(notes.at(-1), base);
      const bottom = anchor(notes[0], base);
      for (let y = base - 5; y >= top; y--) svg += stroke(x - 1, y, x + 1, y, .14);
      for (let y = base + 1; y <= bottom; y++) svg += stroke(x - 1, y, x + 1, y, .14);
      let priorY = Infinity;
      const order = up ? notes : [...notes].reverse();
      for (const note of order) {
        const y = anchor(note, base);
        const displaced = Math.abs(y - priorY) === .5;
        const hx = x + (displaced ? -direction * 1.05 : 0);
        priorY = displaced ? Infinity : y;
        svg += `<g data-head="${index(note)}" data-bar="${note.bar}" data-x="${hx}" data-y="${y}" fill="currentColor">`;
        if (note.mark) svg += glyph(note.mark, hx - 1.87, y);
        svg += glyph(head, hx - halfWidth, y);
        if (dotted(duration)) svg += dot(hx + .99, y);
        svg += '</g>';
      }
      if (duration < 8) {
        const edge = up ? top : bottom;
        const start = up ? bottom - .12 : top + .12;
        const end = edge + direction * 3.34;
        stems.push({ x: x - direction * .526, start, end, duration, notes });
      }
    }
    if (!stems.length) return svg;
    if (stems.length === 1) {
      const { x, start, end, duration, notes } = stems[0];
      svg += `<g data-stem="${notes.map(index).join(' ')}" data-bar="${bar}">${stroke(x, start, x, end, .132)}`;
      if (duration < 2) svg += glyph((up ? 'up' : 'down') + (duration === .5 ? '2' : ''), x - .062, end);
      return svg + '</g>';
    }
    const first = stems[0], last = stems.at(-1);
    const slope = Math.max(-.75, Math.min(.75, (last.end - first.end) * .38)) / (last.x - first.x);
    const dy = x => slope * (x - first.x);
    const intercepts = stems.map(s => s.end - dy(s.x));
    const heightAt = x => dy(x) + (up ? Math.min(...intercepts) : Math.max(...intercepts));
    const beam = (a, b, extra) =>
      stroke(a, heightAt(a) - extra * direction, b, heightAt(b) - extra * direction, .48);
    svg += beam(first.x - .06, last.x + .06, 0);
    stems.forEach(({ x, start, duration }, i) => {
      svg += stroke(x, start, x, heightAt(x), .13);
      if (duration === .5) {
        const next = stems[i + 1];
        if (next?.duration === .5) svg += beam(x, next.x, .8);
        else if (stems[i - 1]?.duration !== .5) svg += beam(x, x + (i ? -.97 : .97), .8);
      }
    });
    return svg;
  }

  function system(piece, bars, requested, stage) {
    const tracks = visibleTracks(stage);
    const lastLine = tracks.length === 2 ? staffGap + 4 : 4;
    const layout = bars.map(b => columns(piece, b, tracks));
    const baseWidth = layout.reduce((total, c) => total + c.width, 0);
    const left = timePosition(piece.key) + 2.1;
    const width = Math.max(requested, left + baseWidth);
    const ratio = (width - left) / baseWidth;
    let x = left;
    let svg = header(piece, width, tracks);
    bars.forEach((bar, i) => {
      const { offsets, width: natural } = layout[i];
      const end = x + natural * ratio;
      for (const [row, t] of tracks.entries()) {
        const track = piece.tracks[t];
        const base = row * staffGap + 4;
        const positioned = track[bar].map(event => {
          const wholeRest = !event.notes.length && event.duration === piece.span;
          return { ...event, wholeRest, x: wholeRest ? (x + end) / 2 : x + offsets.get(event.time) * ratio };
        });
        for (const group of groupBeams(positioned, piece.meter)) svg += drawGroup(group, base, bar);
        if (i === 0 && positioned[0].continued) {
          for (const n of positioned[0].notes) {
            const side = n.step >= 4 ? -1 : 1;
            svg += `<path d="M${x - .22} ${anchor(n, base) + .68 * side} q.62 ${side * .75} ${positioned[0].x - x - .13} 0" fill="none" stroke="currentColor" stroke-width=".12"/>`;
          }
        }
        const tail = positioned.at(-1);
        if (tail.tie && i + 1 < bars.length) {
          const to = end + layout[i + 1].offsets.get(0) * ratio;
          for (const n of tail.notes) {
            const side = n.step >= 4 ? -1 : 1;
            const y = anchor(n, base) + .68 * side;
            svg += `<path d="M${tail.x + .35} ${y} Q${(tail.x + to) / 2} ${y + 1.1 * side} ${to - .35} ${y}" stroke="currentColor" stroke-width=".12" fill="none"/>`;
          }
        }
        if (tail.tie && i === bars.length - 1) {
          for (const n of tail.notes) {
            const side = n.step >= 4 ? -1 : 1;
            svg += `<path d="M${tail.x + .35} ${anchor(n, base) + .68 * side} q1.1 ${side} ${end - tail.x - .5} 0" fill="none" stroke="currentColor" stroke-width=".12"/>`;
          }
        }
      }
      svg += stroke(end, 0, end, lastLine, bar === 3 ? .36 : .1);
      if (bar === 3) svg += stroke(end - .57, 0, end - .57, lastLine);
      x = end;
    });
    const height = heightFor(stage);
    const inset = stage === 'both' ? 0 : 1.25;
    return `<svg viewBox="${inset} ${(lastLine - height) / 2} ${width + .4 - inset} ${height}" color="${ink}" fill="currentColor" role="img" aria-label="${Practice.names[stage]}谱，第 ${bars[0]+1} 至 ${bars.at(-1)+1} 小节">
      <g class="cursors"></g>${svg}</svg>`;
  }

  function highlight(root, targets, stage) {
    root.querySelectorAll('.active').forEach(el => el.classList.remove('active'));
    root.querySelectorAll('.cursors').forEach(el => el.replaceChildren());
    const at = Math.max(...targets.map(n => n.at));
    let cursorDrawn = false;
    for (const target of targets) {
      const node = root.querySelector(`[data-head="${index(target)}"][data-bar="${target.bar}"]`);
      if (!node) continue;
      const svg = node.ownerSVGElement;
      node.classList.add('active');
      const stem = svg.querySelector(`[data-stem~="${index(target)}"][data-bar="${target.bar}"]`);
      stem?.classList.add('active');
      const { x, y } = node.dataset;
      const cursors = svg.querySelector('.cursors');
      if (!cursorDrawn && target.at === at) {
        cursors.insertAdjacentHTML('afterbegin',
          `<rect x="${x - 1.02}" y="-1.36" width="2.04" height="${stage === 'both' ? staffGap + 6.72 : 6.72}" fill="#eee7ff" rx=".68"/>`);
        cursorDrawn = true;
      }
      cursors.insertAdjacentHTML('beforeend',
        `<circle cx="${x}" cy="${y}" r="1.03" fill="#bc9bff" fill-opacity=".6"/>`);
    }
  }

  const box = document.querySelector('#score');
  let piece;
  let stage;
  let selected = [];
  let page;
  const results = new Map();
  // Keep one system visible. On a phone, turn the page after two measures.
  const currentPage = () => box.clientWidth < 590 ? Math.floor(selected[0].bar / 2) : -1;

  function draw() {
    if (!piece || !box.clientWidth || !box.clientHeight) return;
    page = currentPage();
    const bars = page < 0 ? [0, 1, 2, 3] : [page * 2, page * 2 + 1];
    const requested = box.clientWidth * heightFor(stage) / box.clientHeight;
    box.innerHTML = system(piece, bars, requested, stage);
    for (const [key, value] of results) colorHeads(key, value);
    highlight(box, selected, stage);
  }
  function colorHeads(key, result) {
    box.querySelectorAll(`[data-head="${key}"]`).forEach(n => n.classList.add(result));
  }
  function mark(key, result) {
    results.set(key, result);
    box.classList.add('answered');
    colorHeads(key, result);
  }

  function show(next, hand, notes) {
    piece = next;
    stage = hand;
    selected = notes;
    results.clear();
    box.classList.remove('answered');
    draw();
  }
  function example(piece, question) {
    const div = document.createElement('div');
    div.className = 'excerpt';
    div.innerHTML = system(piece, [question.bar], 24, question.stage);
    highlight(div, question.notes, question.stage);
    return div;
  }
  new ResizeObserver(draw).observe(box);
  function focus(notes) {
    selected = notes;
    box.classList.remove('answered');
    if (page !== currentPage()) draw();
    else highlight(box, selected, stage);
  }
  window.Grand = { show, mark, example, focus };
})();
