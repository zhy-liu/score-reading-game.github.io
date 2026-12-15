(() => {
  'use strict';

  let context;
  let output;
  let muted = false;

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

  function note(midi, start, volume) {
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
      envelope.connect(output);

      const peak = volume * strength;
      const end = start + decay * sustain;
      envelope.gain.setValueAtTime(0, start);
      envelope.gain.linearRampToValueAtTime(peak, start + 0.004);
      envelope.gain.exponentialRampToValueAtTime(peak * 0.62, start + 0.045);
      envelope.gain.exponentialRampToValueAtTime(0.00001, end);
      oscillator.start(start);
      oscillator.stop(end);
    }
  }

  function play(midi) {
    if (muted || !Number.isFinite(midi) || midi < 0 || midi > 127) return;
    if (!output || context.state !== 'running') unlock();
    if (output) note(midi, context.currentTime, 1);
  }

  function finish() {
    if (muted) return;
    if (!output || context.state !== 'running') unlock();
    if (!output) return;
    const start = context.currentTime;
    [60, 64, 67, 72].forEach((midi, i) => note(midi, start + i * 0.085, 0.55));
  }

  function mute(value) {
    muted = Boolean(value);
    if (muted && output) {
      // Fade out the entire chord, including any notes scheduled ahead.
      output.gain.setTargetAtTime(0, context.currentTime, 0.004);
      output = null;
    }
  }

  window.Piano = { unlock, play, finish, mute };
})();
