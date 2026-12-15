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
  const lowerKeys = [];

  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(storageKey)) || {}; } catch { /* private mode */ }
  // Preserve the three textbook levels' existing storage IDs and high scores.
  const grades = ['交替读谱', '双手合奏', '和弦进阶'];
  const available = [5, 6, 7];
  let level = saved.bookVersion && available.includes(saved.level) ? saved.level : 6;
  const pieces = () => PracticeBook[level - 4];
  let pieceIndex = saved.bookVersion && Number.isInteger(saved.pieceIndex) ? saved.pieceIndex : 0;
  // A teacher can link directly to a specific excerpt without starting the clock.
  const params = new URLSearchParams(location.search);
  const grade = Number(params.get('grade'));
  if ([1, 2, 3].includes(grade)) {
    level = grade + 4;
    const requested = Number(params.get('piece')) - 1;
    pieceIndex = Number.isInteger(requested) && pieces()[requested] ? requested : 0;
  }
  const stageButtons = [...document.querySelectorAll('#stages button')];
  const pairButtons = [];
  let startStage = Practice.stages.includes(params.get('hands')) ? params.get('hands') : 'right';
  let lesson;
  let demoPlaying = false;
  let duration = durations.includes(saved.duration) ? saved.duration : 60;
  let muted = !!saved.muted;
  const history = Array.isArray(saved.history) ? saved.history : [];
  const best = saved.best || {};
  let localOnly = false;
  let round = null;
  let phase = 'ready';
  let frame;
  let activeMenu = null;

  function save() {
    try {
      localStorage.setItem(storageKey, JSON.stringify({ bookVersion: 1, level, pieceIndex, duration, muted, history, best }));
      localOnly = false;
    } catch { localOnly = true; }
  }
  const levelName = n => `第 ${n - 4} 级 · ${grades[n - 5]}`;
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
    stopDemo();
    muted = !muted;
    updateSound();
    if (!muted) { Piano.unlock(); Piano.play(72); }
    save();
  };

  function makeKey(letter, modified) {
    const button = document.createElement('button');
    button.className = 'key';
    button.dataset.note = letter;
    button.dataset.alter = '';
    button.setAttribute('aria-keyshortcuts', modified ? 'Shift+' + letter : letter);
    button.onclick = () => answer(button.dataset.label);
    $('#keys').append(button);
    return button;
  }

  Array.from(letters).forEach((letter, i) => {
    const key = makeKey(letter, false);
    key.dataset.label = letter;
    key.innerHTML = `<b>${letter}</b><small>${syllables[i]}</small>`;
    keys.set(letter, key);
  });
  for (const letter of letters) lowerKeys.push(makeKey(letter, true));

  function updateKeys(piece) {
    Score.keyRow(piece).forEach((sign, i) => {
      const key = lowerKeys[i];
      const letter = letters[i];
      const label = letter + Score.signs[sign];
      keys.delete(key.dataset.label);
      key.dataset.label = label;
      key.dataset.alter = sign;
      key.setAttribute('aria-label', (sign === 'b' ? '降' : '升') + letter);
      key.innerHTML = `<b>${letter}<span>${Score.signs[sign]}</span></b>`;
      keys.set(label, key);
    });
  }

  for (let i = 1; i <= 4; i++) {
    const button = document.createElement('button');
    button.className = 'pair';
    button.setAttribute('aria-keyshortcuts', i);
    button.onclick = () => answer(button.dataset.label);
    $('#pairs').append(button);
    pairButtons.push(button);
  }

  function answerButton(label) {
    return lesson.stage === 'both' ? pairButtons.find(b => b.dataset.label === label) : keys.get(label);
  }

  function displayStage(piece, stage) {
    const both = stage === 'both';
    const questions = Practice.questions(piece, stage);
    lesson = { piece, stage, questions, pos: 0 };
    document.body.dataset.stage = stage;
    stageButtons.forEach(button => {
      button.setAttribute('aria-pressed', button.dataset.stage === stage);
      button.disabled = phase !== 'ready';
    });
    $('#keys').hidden = both;
    $('#pairs').hidden = !both;
    $('.hint span').textContent = both
      ? '上行是右手，下行是左手。点击组合或按数字键 1–4'
      : '按字母键选上排，按住 Shift 再按字母键选下排';
    if (!both) updateKeys(piece);
    Grand.show(piece, stage, questions[0].notes);
    readQuestion(true);
  }

  function readQuestion(first = false) {
    const { questions, pos, piece, stage } = lesson;
    const q = questions[pos];
    if (!first) Grand.focus(q.notes);
    $('#note-progress').innerHTML = `<span>第 ${q.bar + 1} 小节</span><strong>第 ${pos + 1} / ${questions.length} 题</strong>`;
    $('#feedback').dataset.ref = `PDF ${piece.page} 页 · 第 ${piece.no} 题`;
    if (stage === 'both') {
      const tone = label => `<b${label.length > 4 ? ' class="chord"' : ''}>${label}</b>`;
      Practice.choices(piece, q).forEach(([right, left], i) => {
        const button = pairButtons[i];
        button.dataset.label = `${right} / ${left}`;
        button.innerHTML = `<i>${i + 1}</i><span>右手</span>${tone(right)}<span>左手</span>${tone(left)}`;
      });
    }
  }

  for (const button of stageButtons) {
    button.onclick = () => {
      if (phase !== 'ready' || button.dataset.stage === startStage) return;
      stopDemo();
      startStage = button.dataset.stage;
      displayStage(lesson.piece, startStage);
    };
  }

  function stopDemo() {
    if (!demoPlaying) return;
    demoPlaying = false;
    Piano.stopDemo();
    $('#demo').innerHTML = icon('sound') + '试听';
    Grand.focus(lesson.questions[0].notes);
  }

  $('#demo').onclick = () => {
    if (demoPlaying) return stopDemo();
    if (muted) { muted = false; updateSound(); save(); }
    Piano.unlock();
    demoPlaying = Piano.demo(Practice.demo(lesson.piece, lesson.stage), Grand.focus, stopDemo);
    if (demoPlaying) $('#demo').innerHTML = icon('stop') + '停止';
    else $('#feedback').textContent = '请检查浏览器音频权限';
  };

  function choosePiece(index) {
    stopDemo();
    pieceIndex = (index + pieces().length) % pieces().length;
    const selection = Score.parse(pieces()[pieceIndex]);
    $('#pick-piece').value = String(pieceIndex);
    $('#position').textContent = `谱例 ${pieceIndex + 1} / ${pieces().length}`;
    $('#position').title = `PDF 第 ${selection.page} 页 · 第 ${selection.no} 题`;
    $('#source-ref').textContent = `PDF ${selection.page} 页 · 第 ${selection.no} 题`;
    $('#feedback').textContent = '';
    displayStage(selection, startStage);
  }
  $('#prev-piece').onclick = () => { choosePiece(pieceIndex - 1); save(); };
  $('#next-piece').onclick = () => { choosePiece(pieceIndex + 1); save(); };
  $('#pick-piece').onchange = event => {
    choosePiece(Number(event.target.value));
    event.target.blur();
    save();
  };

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
      stopDemo();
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

  const details = ['高低音谱交替，含休止与加线', '同时读两行谱，留意调号和附点', '双音、临时变音与十六分音符'];
  addMenu($('#level'), $('#levels'), available.map(n => ({
    label: levelName(n), description: details[n - 5],
  })), index => {
    if (level !== available[index]) pieceIndex = 0;
    level = available[index];
  });
  addMenu($('#time'), $('#durations'), durations.map(s => ({ label: s + ' 秒' })),
    index => { duration = durations[index]; });

  for (const type of ['pointerdown', 'focusin']) {
    document.addEventListener(type, e => {
      if (activeMenu && !activeMenu.toggle.parentElement.contains(e.target)) closeMenu();
    });
  }

  function clearFeedback() {
    $('#feedback').textContent = '';
    for (const button of [...keys.values(), ...pairButtons]) button.classList.remove('miss', 'hit');
  }

  function reset() {
    stopDemo();
    cancelAnimationFrame(frame);
    round = null;
    phase = 'ready';
    clearFeedback();
    $('#settings').hidden = $('#start').hidden = false;
    $('#stats').hidden = $('#pause').hidden = true;
    document.body.classList.remove('reading');
    $('#note-progress').hidden = true;
    $('.piece-picker').hidden = $('#demo').hidden = false;
    const [title, suffix] = levelName(level).split(' · ');
    $('#difficulty').innerHTML = title + '<span> · ' + suffix + '</span>';
    $('#duration').textContent = duration + ' 秒';
    $('#best-score').textContent = best[recordKey()] || 0;
    [...$('#levels').children].forEach((item, i) => item.setAttribute('aria-pressed', available[i] === level));
    [...$('#durations').children].forEach((item, i) => item.setAttribute('aria-pressed', duration === durations[i]));
    $('#pick-piece').replaceChildren(...pieces().map(({ page, no }, i) =>
      new Option(`谱例 ${i + 1} · PDF 第 ${page} 页 · 第 ${no} 题`, i)));
    choosePiece(pieces()[pieceIndex] ? pieceIndex : 0);
  }

  function nextQuestion() {
    clearFeedback();
    round.lockUntil = 0;
    if (++lesson.pos < lesson.questions.length) return readQuestion();
    const next = Practice.stages[Practice.stages.indexOf(lesson.stage) + 1];
    if (next) return displayStage(lesson.piece, next);

    // A chosen starting stage applies to every excerpt in this round.
    if (!round.unread.length) round.unread = pieces().filter(p => p !== round.source);
    const slot = Math.floor(Math.random() * round.unread.length);
    round.source = round.unread.splice(slot, 1)[0];
    displayStage(Score.parse(round.source), startStage);
  }

  function start() {
    closeMenu();
    stopDemo();
    Piano.unlock();
    if (phase === 'done') reset();
    $('#settings').hidden = $('#start').hidden = true;
    $('#stats').hidden = $('#pause').hidden = false;
    $('#right').textContent = $('#wrong').textContent = '0';
    round = {
      right: 0, wrong: 0, streak: 0, longest: 0, completed: 0,
      source: pieces()[pieceIndex], unread: pieces().filter((_, i) => i !== pieceIndex),
      misses: new Map(), lockUntil: 0, end: performance.now() + duration * 1000,
    };
    phase = 'playing';
    document.body.classList.add('reading');
    $('.piece-picker').hidden = $('#demo').hidden = true;
    $('#note-progress').hidden = false;
    // Keep the same options if the player starts by tapping an answer.
    stageButtons.forEach(button => { button.disabled = true; });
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

  function answer(chosen) {
    if (modal.open || activeMenu) return;
    if (phase === 'ready') start();
    if (phase !== 'playing') return;
    const now = performance.now();
    if (now >= round.end) return finish();
    // Only accept an answer once the next question has actually been drawn.
    if (round.lockUntil) return;
    const { stage, piece, pos, questions } = lesson;
    const question = questions[pos];
    const correct = question.label === chosen;
    const last = pos === questions.length - 1;
    const both = stage === 'both';
    const result = correct ? 'passed' : 'missed';
    const delay = last ? 450 : both ? 320 : 180;
    round.lockUntil = now + (correct ? delay : both ? 1100 : 850);
    for (const note of question.notes) {
      if (note.at === question.at && !note.origin) Grand.mark(note.index, result);
    }
    if (last && both) round.completed++;
    Piano.play(question.notes.map(n => n.midi));

    const feedback = $('#feedback');
    feedback.className = correct ? 'correct' : 'incorrect';
    if (correct && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      $('.mascot img').animate([
        { translate: '0 0' }, { translate: '0 -7px' }, { translate: '0 0' },
      ], { duration: 230, easing: 'ease-out' });
    }
    const solution = answerButton(question.label);
    solution.classList.add('hit');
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
      const id = [piece.page, piece.no, stage, pos, chosen].join('-');
      const miss = round.misses.get(id) || { question, chosen, count: 0, piece };
      miss.count++;
      round.misses.set(id, miss);
      answerButton(chosen).classList.add('miss');
      feedback.textContent = both ? `正确组合是第 ${pairButtons.indexOf(solution) + 1} 项` : `你选了 ${chosen}，正确音名 ${question.label}`;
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
    const records = history.filter(record => available.includes(record.level));
    if (records.length === 0) {
      section.innerHTML = `<div class="empty">${icon('history')}<p>还没有练习记录</p><small>完成一轮计时练习后，就能在这里看到成绩啦。</small></div>`;
      return section;
    }
    const table = document.createElement('table');
    table.innerHTML = '<thead><tr><th>时间</th><th>练习</th><th>答对 / 总题数</th><th>正确率</th></tr></thead>';
    const body = table.createTBody();
    for (const record of records) {
      const row = body.insertRow();
      const date = new Date(record.date);
      const dateText = date.toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
      const type = `第${record.level - 4}级`;
      const fields = [dateText, `${type} · ${record.duration}s`, `${record.right} / ${record.right + record.wrong}`, accuracy(record)];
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
      <p class="sub">${modeText()} · 读完 ${round.completed} 段</p>
      <div class="scores">
        <div><b>${round.right}</b>答对</div><div><b>${round.wrong}</b>答错</div>
        <div><b>${accuracy(round)}</b>正确率</div><div><b>${round.longest}</b>最高连对</div>
      </div>
      ${empty ? '<p>点击谱面下方的选项来答题。</p>' : ''}
      ${round.wrong ? action('review', '查看错题（' + round.wrong + '）', '', 'modal-link') : ''}
      ${storageNote()}
      <div class="modal-actions">${action('restart', '再来一轮', 'restart')}${action('home', '返回首页', '', 'secondary')}</div>`;
  }

  function reviewBody() {
    const rows = Array.from(round.misses.values(), ({ question, chosen, count, piece }) => {
      const { notes, stage, bar, pair, label } = question;
      const correct = pair ? `右手 ${pair[0]}<br>左手 ${pair[1]}` : `${Practice.names[stage]} ${label}${notes[0].octave}`;
      return `<div class="miss-row">
        <div><b>${correct}</b>
          <small>PDF ${piece.page} 页第 ${piece.no} 题<br>第 ${bar + 1} 小节</small>
          <small>误选 ${chosen} · ${count} 次</small></div>
        <button class="listen" data-play="${notes.map(n => n.midi).join(',')}" aria-label="听正确答案">${icon('sound')}</button>
      </div>`;
    }).join('');

    return `<h2 id="modal-title">错题回顾</h2><p class="sub">点击喇叭听正确的音高</p>
      <div class="misses">${rows}</div>${action('back', '返回成绩', '', 'secondary')}`;
  }

  function show(view) {
    stopDemo();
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
          <p>选择级别和时长，点「开始练习」或直接作答。每段先读右手，再读左手，最后读双手。开始前可以点上方步骤，从选中的阶段开始每一段。</p>
          <h3>右手、左手 · 分开读一行</h3>
          <p>跟着紫色音符从左往右读，同一只手的和弦从低到高逐个答。上排选本位音，下排选升音或降音。键盘 A–G 选上排，按住 Shift 加字母键选下排。</p>
          <h3>双手 · 看两行，四选一</h3>
          <p>紫色竖条标出当前时刻。上行是右手，下行是左手，把仍在持续的紫色音也算上。加号表示同手一起弹的音，没有声音的一手选「休止」。点击正确组合或按数字键 1–4。</p>
          <p>每题答对得 1 分，三个阶段共用倒计时。只考音名和升降，不考八度或节奏。读完双手后自动切换同级下一段。</p>
          <p>谱例选自《英皇钢琴视奏进阶教程 1–3 级》，每段四小节。点「谱例」按 PDF 页码选段，点「试听」听当前阶段的演奏。</p>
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
      const misses = Array.from(round.misses.values());
      content.querySelectorAll('.miss-row').forEach((row, i) => {
        const { piece, question } = misses[i];
        row.prepend(Grand.example(piece, question));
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
      Piano.play(button.dataset.play.split(',').map(Number));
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
  function leavePage() { stopDemo(); pause(); }
  document.addEventListener('visibilitychange', () => { if (document.hidden) leavePage(); });
  window.addEventListener('pagehide', leavePage);
  document.addEventListener('keydown', e => {
    if (e.repeat || e.altKey || e.ctrlKey || e.metaKey || e.isComposing || modal.open) return;
    if (e.key === 'Escape') {
      if (activeMenu) closeMenu(true);
      else if (demoPlaying) stopDemo();
      else pause();
      return;
    }
    if (activeMenu || e.target === $('#pick-piece')) return;
    if (lesson.stage === 'both') {
      if (/^[1-4]$/.test(e.key)) {
        e.preventDefault();
        answer(pairButtons[Number(e.key) - 1].dataset.label);
      }
      return;
    }
    const letter = e.key.toUpperCase();
    const column = letters.indexOf(letter);
    if (column < 0 || letter.length !== 1) return;
    e.preventDefault();
    answer(e.shiftKey ? lowerKeys[column].dataset.label : letter);
  });
  updateSound();
  reset();
})();
