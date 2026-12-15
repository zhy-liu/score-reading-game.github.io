(() => {
  'use strict';

  let context;
  let output;
  let muted = false;
  let playback;
  const eighth = 0.33;

  // Call synchronously from a tap or key press, including on iOS Safari.
  function unlock() {
    if (muted) return;
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;

    try {
      const fresh = !context || context.state === 'closed';
      if (fresh) {
        context = new Audio();
        output = null;
      }
      if (!output) {
        output = context.createGain();
        output.connect(context.destination);
      }
      if (fresh || context.state !== 'running') {
        if (context.state !== 'running') context.resume()?.catch(() => {});
        const silent = context.createBufferSource();
        silent.buffer = context.createBuffer(1, 1, context.sampleRate);
        silent.connect(output);
        silent.start();
      }
    } catch {
      // A browser that blocks audio must still allow practice.
      output = null;
    }
  }

  // Harmonic, relative strength, decay time. The paired strings beat
  // gently against each other, while the upper partials fade first.
  const strings = [
    [1, 0.130, 1.52],
    [1.0013, 0.060, 1.27],
    [2, 0.082, 0.95],
    [3, 0.045, 0.72],
    [4, 0.024, 0.46],
    [5, 0.013, 0.31],
    [7, 0.008, 0.16],
    [9, 0.004, 0.09],
  ];

  function note(midi, start, volume, session, duration) {
    const fundamental = 440 * 2 ** ((midi - 69) / 12);
    const sustain = Math.min(1.35, Math.max(0.65, 2 ** ((60 - midi) / 48)));

    for (const [harmonic, strength, decay] of strings) {
      // Piano string stiffness pushes high partials slightly sharp.
      const frequency = fundamental * harmonic * Math.sqrt(1 + 0.0002 * (harmonic ** 2 - 1));
      if (frequency >= context.sampleRate / 2) continue;
      const oscillator = context.createOscillator();
      const envelope = context.createGain();
      oscillator.frequency.value = frequency;
      oscillator.connect(envelope);
      envelope.connect(session?.channel ?? output);

      const peak = volume * strength;
      const lifetime = decay * sustain;
      const end = start + (duration ?? lifetime);
      envelope.gain.setValueAtTime(0, start);
      envelope.gain.linearRampToValueAtTime(peak, start + 0.004);
      envelope.gain.exponentialRampToValueAtTime(peak * 0.62, start + 0.045);
      if (session) {
        // Let held strings decay naturally, then damp just before key-up.
        const held = duration - Math.min(0.09, duration * 0.3);
        const level = peak * 0.62 * Math.exp(-2.5 * (held - 0.045) / lifetime);
        envelope.gain.exponentialRampToValueAtTime(Math.max(0.00001, level), start + held);
      }
      envelope.gain.exponentialRampToValueAtTime(0.00001, end);
      oscillator.start(start);
      session?.sources.push(oscillator);
      oscillator.stop(end);
    }
  }

  function play(pitches) {
    const group = (Array.isArray(pitches) ? pitches : [pitches]).filter(n => Number.isFinite(n) && n >= 0 && n <= 127);
    if (muted || !group.length) return;
    if (!output || context.state !== 'running') unlock();
    if (!output) return;
    const start = context.currentTime;
    for (const midi of group) note(midi, start, 1 / Math.sqrt(group.length));
  }

  function finish() {
    if (muted) return;
    if (!output || context.state !== 'running') unlock();
    if (!output) return;
    const start = context.currentTime;
    [60, 64, 67, 72].forEach((midi, i) => note(midi, start + i * 0.085, 0.55));
  }

  function stopDemo() {
    if (!playback) return;
    const { channel, sources } = playback;
    playback = null;
    const now = context.currentTime;
    channel.gain.setTargetAtTime(0, now, 0.003);
    for (const source of sources) {
      source.onended = null;
      source.stop(now + 0.015);
    }
  }

  function demo(piece, onStep, onEnd) {
    stopDemo();
    if (muted || !piece?.targets?.length || !Number.isFinite(piece.span) || piece.span <= 0) return false;
    if (!output || context.state !== 'running') unlock();
    if (!output) return false;

    try {
      const groups = new Map();
      for (const target of piece.targets) {
        const { midi, at, duration } = target;
        if (!Number.isFinite(midi) || midi < 0 || midi > 127 ||
            !Number.isFinite(at) || at < 0 || !Number.isFinite(duration) ||
            duration < 0.5 || at + duration > piece.span * 4) return false;
        if (!groups.has(at)) groups.set(at, []);
        groups.get(at).push(target);
      }

      const channel = context.createGain();
      channel.connect(output);
      const session = { channel, sources: [] };
      playback = session;

      // One silent sample per cue keeps highlights on the audio clock,
      // including when playback is interrupted or the tab is throttled.
      const silent = context.createBuffer(1, 1, context.sampleRate);
      function cue(time, callback) {
        const marker = context.createBufferSource();
        marker.buffer = silent;
        marker.connect(channel);
        marker.onended = () => {
          if (playback === session) callback();
        };
        marker.start(time);
        session.sources.push(marker);
      }

      const start = context.currentTime + 0.03;
      for (const [at, notes] of groups) {
        const time = start + at * eighth;
        const volume = 0.9 / Math.sqrt(notes.length);
        for (const n of notes) note(n.midi, time, volume, session, n.duration * eighth);
        cue(time, () => onStep?.(notes));
      }
      cue(start + (piece.playbackLength ?? piece.span * 4) * eighth, () => {
        playback = null;
        onEnd?.();
      });
      return true;
    } catch {
      stopDemo();
      return false;
    }
  }

  function mute(value) {
    muted = Boolean(value);
    if (muted) stopDemo();
    if (muted && output) {
      // Fade out the entire chord, including any notes scheduled ahead.
      output.gain.setTargetAtTime(0, context.currentTime, 0.004);
      output = null;
    }
  }

  window.Piano = { unlock, play, finish, mute, demo, stopDemo };
})();
