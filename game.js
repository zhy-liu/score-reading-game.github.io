(() => {
  'use strict';

  const $ = selector => document.querySelector(selector);
  const icon = name => `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;
  const letters = 'CDEFGAB';
  const syllables = ['Do', 'Re', 'Mi', 'Fa', 'Sol', 'La', 'Si'];
  const durations = [30, 60, 120];
  const storageKey = 'miaomiao-reading-v1';
  const modal = $('#modal');
  const keys = new Map();

  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(storageKey)) || {}; } catch { /* private mode */ }
  let level = Drill.levels[saved.level - 1] ? Number(saved.level) : 1;
  let duration = durations.includes(saved.duration) ? saved.duration : 60;
  let muted = !!saved.muted;
  const history = Array.isArray(saved.history) ? saved.history : [];
  const best = saved.best || {};
  let localOnly = false;
  let round = null;
  let phase = 'ready';
  let preview;
  let frame;
  let activeMenu = null;

  function save() {
    try {
      localStorage.setItem(storageKey, JSON.stringify({ level, duration, muted, history, best }));
      localOnly = false;
    } catch { localOnly = true; }
  }
  const levelName = n => `Lv.${n} ${Drill.levels[n - 1].name}`;
  const recordKey = () => `${level}-${duration}`;
  const accuracy = ({ right, wrong }) => right + wrong ? Math.round(100 * right / (right + wrong)) + '%' : '—';
  const clockText = s => [Math.floor(s / 60), s % 60].map(n => String(n).padStart(2, '0')).join(':');

  function updateSound() {
    Piano.mute(muted);
    $('#sound').title = muted ? '开启音效' : '关闭音效';
    $('#sound').setAttribute('aria-pressed', !muted);
    $('#sound use').setAttribute('href', muted ? '#i-muted' : '#i-sound');
  }
  $('#sound').onclick = () => {
    muted = !muted;
    updateSound();
    if (!muted) { Piano.unlock(); Piano.play(72); }
    save();
  };

  Array.from(letters).forEach((letter, i) => {
    const button = document.createElement('button');
    button.className = 'key';
    button.dataset.note = letter;
    button.innerHTML = `<b>${letter}</b><small>${syllables[i]}</small>`;
    button.setAttribute('aria-keyshortcuts', letter);
    button.onclick = () => answer(letter);
    keys.set(letter, button);
    $('#keys').append(button);
  });

  function closeMenu(returnFocus = false) {
    if (!activeMenu) return;
    const { toggle, panel } = activeMenu;
    panel.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    activeMenu = null;
    if (returnFocus) toggle.focus({ preventScroll: true });
  }

  function addMenu(toggle, panel, options, select) {
    options.forEach(({ label, description }, index) => {
      const item = document.createElement('button');
      item.className = 'option';
      item.innerHTML = `<span>${label}${description ? `<small>${description}</small>` : ''}</span>${icon('check')}`;
      item.onclick = () => {
        select(index);
        closeMenu(true);
        save();
        reset();
      };
      panel.append(item);
    });
    toggle.onclick = () => {
      const open = panel.hidden;
      closeMenu();
      if (open) {
        panel.hidden = false;
        toggle.setAttribute('aria-expanded', 'true');
        activeMenu = { toggle, panel };
        panel.querySelector('[aria-pressed=true]').focus({ preventScroll: true });
      }
    };
    panel.onkeydown = event => {
      if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
      event.preventDefault();
      const items = [...panel.children];
      const step = event.key === 'ArrowDown' ? 1 : -1;
      items[(items.indexOf(document.activeElement) + step + items.length) % items.length].focus();
    };
  }

  addMenu($('#level'), $('#levels'), Drill.levels.map(({ description }, i) => ({
    label: levelName(i + 1), description,
  })), index => { level = index + 1; });
  addMenu($('#time'), $('#durations'), durations.map(s => ({ label: s + ' 秒' })),
    index => { duration = durations[index]; });

  for (const type of ['pointerdown', 'focusin']) {
    document.addEventListener(type, e => {
      if (activeMenu && !activeMenu.toggle.parentElement.contains(e.target)) closeMenu();
    });
  }

  function clearFeedback() {
    $('#feedback').textContent = '';
    keys.forEach(button => { button.className = 'key'; });
  }

  function reset() {
    cancelAnimationFrame(frame);
    round = null;
    phase = 'ready';
    clearFeedback();
    $('#settings').hidden = $('#start').hidden = false;
    $('#stats').hidden = $('#pause').hidden = true;
    $('#difficulty').textContent = levelName(level);
    $('#duration').textContent = duration + ' 秒';
    $('#best-score').textContent = best[recordKey()] || 0;
    [...$('#levels').children].forEach((item, i) => item.setAttribute('aria-pressed', i === level - 1));
    [...$('#durations').children].forEach((item, i) => item.setAttribute('aria-pressed', duration === durations[i]));
    preview = level === 3
      ? { name: 'F', midi: 53, octave: 3, clef: 'bass', step: 6 }
      : { name: 'G', midi: 67, octave: 4, clef: 'treble', step: 2 };
    Staff.show(preview);
  }

  function nextQuestion() {
    clearFeedback();
    round.lockUntil = 0;
    round.note = round.drill.next();
    if (round.note.name === round.lastName) round.note = round.drill.next();
    Staff.show(round.note);
  }

  function start(usePreview = false) {
    closeMenu();
    Piano.unlock();
    $('#settings').hidden = $('#start').hidden = true;
    $('#stats').hidden = $('#pause').hidden = false;
    $('#right').textContent = $('#wrong').textContent = '0';
    round = {
      drill: Drill.create(level), right: 0, wrong: 0, streak: 0, longest: 0,
      note: preview, misses: new Map(), lockUntil: 0, end: performance.now() + duration * 1000,
    };
    phase = 'playing';
    if (!usePreview) nextQuestion();
    tick();
  }

  function tick() {
    if (phase !== 'playing') return;
    const now = performance.now();
    const left = round.end - now;
    if (left <= 0) return finish();
    if (round.lockUntil && now >= round.lockUntil) nextQuestion();
    const seconds = Math.ceil(left / 1000);
    if (round.shownSeconds !== seconds) {
      $('#countdown').textContent = clockText(seconds);
      $('.clock').classList.toggle('urgent', seconds <= 10);
      round.shownSeconds = seconds;
    }
    $('#remaining').style.transform = `scaleX(${left / (duration * 1000)})`;
    frame = requestAnimationFrame(tick);
  }

  function answer(letter) {
    if (modal.open || activeMenu) return;
    if (phase === 'ready') start(true);
    if (phase !== 'playing') return;
    const now = performance.now();
    if (now >= round.end) return finish();
    // Only accept an answer once the next question has actually been drawn.
    if (round.lockUntil) return;
    const note = round.note;
    const correct = note.name === letter;
    round.lastName = note.name;
    round.lockUntil = now + (correct ? 235 : 850);
    Piano.play(note.midi);
    const feedback = $('#feedback');
    feedback.className = correct ? 'correct' : 'incorrect';
    feedback.classList.toggle('above', note.step <= -2);
    if (correct && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      $('.mascot img').animate([
        { translate: '0 0' }, { translate: '0 -7px' }, { translate: '0 0' },
      ], { duration: 230, easing: 'ease-out' });
    }
    keys.get(note.name).classList.add('hit');
    if (correct) {
      round.right++;
      round.streak++;
      round.longest = Math.max(round.longest, round.streak);
      $('#right').textContent = round.right;
      feedback.textContent = round.streak > 1 ? `连续答对 ${round.streak} 题！` : '答对了！';
    } else {
      round.wrong++;
      round.streak = 0;
      $('#wrong').textContent = round.wrong;
      const id = [note.clef, note.midi, letter].join('-');
      const miss = round.misses.get(id) || { note, letter, count: 0 };
      miss.count++;
      round.misses.set(id, miss);
      keys.get(letter).classList.add('miss');
      feedback.textContent = `正确答案是 ${note.name}（${syllables[letters.indexOf(note.name)]}）`;
    }
  }

  function pause() {
    if (phase !== 'playing') return;
    const now = performance.now();
    if (now >= round.end) return finish();
    phase = 'paused';
    round.pausedAt = now;
    cancelAnimationFrame(frame);
    show('pause');
  }

  function resume() {
    if (phase !== 'paused') return;
    Piano.unlock();
    modal.close();
    const elapsed = performance.now() - round.pausedAt;
    round.end += elapsed;
    if (round.lockUntil) round.lockUntil += elapsed;
    phase = 'playing';
    tick();
  }

  function finish() {
    if (phase !== 'playing') return;
    phase = 'done';
    cancelAnimationFrame(frame);
    $('#countdown').textContent = '00:00';
    $('#remaining').style.transform = 'scaleX(0)';
    const { right, wrong, longest } = round;
    round.record = right > (best[recordKey()] || 0);
    if (round.record) best[recordKey()] = right;
    history.unshift({ date: Date.now(), level, duration, right, wrong, longest });
    history.splice(50);
    save();
    Piano.finish();
    show('result');
  }

  function historyBody() {
    const section = document.createElement('div');
    if (history.length === 0) {
      section.innerHTML = `<div class="empty">${icon('history')}<p>还没有练习记录</p><small>完成一轮计时练习后，就能在这里看到成绩啦。</small></div>`;
      return section;
    }
    const table = document.createElement('table');
    table.innerHTML = '<thead><tr><th>时间</th><th>练习</th><th>答对 / 总题数</th><th>正确率</th></tr></thead>';
    const body = table.createTBody();
    for (const record of history) {
      const row = body.insertRow();
      const date = new Date(record.date);
      const dateText = date.toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
      const fields = [dateText, `Lv.${record.level} · ${record.duration}s`, `${record.right} / ${record.right + record.wrong}`, accuracy(record)];
      fields.forEach(value => { row.insertCell().textContent = value; });
    }
    section.append(table);
    return section;
  }

  const action = (id, text, symbol, type = 'primary') =>
    `<button class="${type}" data-action="${id}">${symbol ? icon(symbol) : ''}${text}</button>`;
  const modeText = () => `${levelName(level)} · ${duration} 秒`;
  const storageNote = () => localOnly ? '<p class="sub">浏览器未允许保存记录，刷新后将丢失本次成绩。</p>' : '';

  function resultBody() {
    const empty = !round.right && !round.wrong;
    const title = empty ? '时间到啦' : round.record ? '刷新最高分！' : '练习完成！';
    return `<div class="prize">${icon('trophy')}</div><h2 id="modal-title">${title}</h2>
      <p class="sub">${modeText()}</p>
      <div class="scores">
        <div><b>${round.right}</b>答对</div><div><b>${round.wrong}</b>答错</div>
        <div><b>${accuracy(round)}</b>正确率</div><div><b>${round.longest}</b>最高连对</div>
      </div>
      ${empty ? '<p>点击下方音名或按对应字母键来答题。</p>' : ''}
      ${round.wrong ? action('review', '查看错题（' + round.wrong + '）', '', 'modal-link') : ''}
      ${storageNote()}
      <div class="modal-actions">${action('restart', '再来一轮', 'restart')}${action('home', '返回首页', '', 'secondary')}</div>`;
  }

  function reviewBody() {
    const rows = Array.from(round.misses.values(), ({ note, letter, count }) => `
      <div class="miss-row">
        <div><b>${note.clef === 'treble' ? '高音' : '低音'}谱号</b> · ${note.name}${note.octave}
          <small>误选 ${letter} · ${count} 次</small></div>
        <button class="listen" data-play="${note.midi}" aria-label="听 ${note.name}${note.octave} 的琴声">${icon('sound')}</button>
      </div>`).join('');
    return `<h2 id="modal-title">错题回顾</h2><p class="sub">点击喇叭听正确的音高</p>
      <div class="misses">${rows}</div>${action('back', '返回成绩', '', 'secondary')}`;
  }

  function show(view) {
    closeMenu();
    modal.dataset.view = view;
    const content = $('#modal-content');
    const close = $('#close');
    close.setAttribute('aria-label', view === 'pause' ? '继续练习' : '关闭');
    if (view === 'history') {
      content.innerHTML = `<h2 id="modal-title">练习记录</h2>
        <p class="sub">仅在本设备保留最近 50 轮成绩</p>${storageNote()}`;
      content.append(historyBody());
    } else if (view === 'help') {
      content.innerHTML = `<h2 id="modal-title">玩法说明</h2>
        <div class="instructions">
          <p>选择难度和时长，点「开始练习」。看到谱上的音符后，点击对应音名，或按键盘上的同名字母。也可以直接答第一题开始计时。</p>
          <p>每答对一题得 <b>1 分</b>。答错时会显示正确音名。每个难度和时长单独记录最高分。</p>
          <h3>高音谱号 · 从中央 C 开始</h3>${Staff.reference('treble')}
          <h3>低音谱号 · 最右边是中央 C</h3>${Staff.reference('bass')}
        </div>${action('close', '知道了')}`;
    } else if (view === 'pause') {
      content.innerHTML = `<h2 id="modal-title">练习已暂停</h2>
        <p class="sub">${modeText()} · 剩余 ${clockText(Math.ceil((round.end - round.pausedAt) / 1000))}</p>
        <div class="modal-actions">${action('resume', '继续练习', 'play')}${action('home', '放弃本轮', '', 'secondary')}</div>`;
    } else if (view === 'result') {
      content.innerHTML = resultBody();
    } else if (view === 'review') {
      content.innerHTML = reviewBody();
      content.querySelectorAll('.miss-row').forEach((row, i) => {
        row.prepend(Staff.example(Array.from(round.misses.values())[i].note));
      });
    }
    if (!modal.open) modal.showModal();
    modal.scrollTop = 0;
    (content.querySelector('.primary') || close).focus({ preventScroll: true });
  }

  function dismiss() {
    if (modal.dataset.view === 'review') return show('result');
    if (modal.dataset.view === 'pause') return resume();
    if (phase === 'paused') return show('pause');
    modal.close();
    if (phase === 'done') reset();
  }
  modal.oncancel = event => { event.preventDefault(); dismiss(); };
  modal.onclick = event => {
    const button = event.target.closest('button');
    if (event.target === modal || button === $('#close')) return dismiss();
    if (!button) return;
    if (button.dataset.play) {
      if (muted) { muted = false; updateSound(); save(); }
      Piano.unlock();
      Piano.play(Number(button.dataset.play));
      return;
    }
    switch (button.dataset.action) {
      case 'resume': resume(); break;
      case 'restart': modal.close(); start(); break;
      case 'review': show('review'); break;
      case 'back': show('result'); break;
      case 'home': modal.close(); reset(); break;
      case 'close': dismiss(); break;
    }
  };

  for (const view of ['history', 'help']) {
    $('#' + view).onclick = () => {
      if (phase === 'playing') pause();
      if (phase !== 'done') show(view);
    };
  }
  $('#start').onclick = () => start();
  $('#pause').onclick = pause;
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  window.addEventListener('pagehide', pause);
  document.addEventListener('keydown', e => {
    if (e.repeat || e.altKey || e.ctrlKey || e.metaKey || e.isComposing || modal.open) return;
    if (e.key === 'Escape') {
      if (activeMenu) closeMenu(true);
      else pause();
      return;
    }
    const letter = e.key.toUpperCase();
    if (activeMenu || !keys.has(letter)) return;
    e.preventDefault();
    answer(letter);
  });
  updateSound();
  reset();
})();
