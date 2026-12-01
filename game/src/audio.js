// Sound, synthesised live with WebAudio oscillators — no audio files, no network. The
// context is created on the first user gesture (browsers block sound before that), and every
// effect is a short envelope over one or two oscillators.

export function createAudio() {
  let context = null;

  function ensure() {
    if (context !== null) return context;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      context = new AudioContext();
    } catch {
      context = null;
    }
    return context;
  }

  /** Unlock sound from a user gesture; call it from a key or pointer handler. */
  function unlock() {
    const audio = ensure();
    if (audio !== null && audio.state === 'suspended') audio.resume().catch(() => {});
  }

  function tone(frequency, duration, type, volume, slideTo) {
    const audio = ensure();
    if (audio === null) return;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, audio.currentTime);
    if (slideTo !== undefined) oscillator.frequency.exponentialRampToValueAtTime(slideTo, audio.currentTime + duration);
    gain.gain.setValueAtTime(volume, audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + duration);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start();
    oscillator.stop(audio.currentTime + duration);
  }

  /** One named event from the simulation in, one little sound out. */
  function play(event) {
    if (event === 'chop') tone(140, 0.09, 'square', 0.12, 70);
    else if (event === 'pickup') { tone(660, 0.08, 'sine', 0.14); setTimeout(() => tone(880, 0.1, 'sine', 0.12), 70); }
    else if (event === 'build') { tone(180, 0.14, 'triangle', 0.18, 90); setTimeout(() => tone(240, 0.12, 'triangle', 0.14), 110); }
    else if (event === 'eat') { tone(320, 0.07, 'sine', 0.12, 420); setTimeout(() => tone(300, 0.07, 'sine', 0.1, 400), 90); }
    else if (event === 'hurt') tone(220, 0.25, 'sawtooth', 0.16, 60);
    else if (event === 'howl') tone(340, 0.9, 'sine', 0.08, 520);
    else if (event === 'swing') tone(500, 0.07, 'triangle', 0.08, 240);
    else if (event === 'wolfDown') { tone(520, 0.1, 'sine', 0.14); setTimeout(() => tone(780, 0.14, 'sine', 0.12), 90); }
    else if (event === 'spike') tone(180, 0.08, 'square', 0.1, 90);
    else if (event === 'day') { tone(523, 0.16, 'sine', 0.12); setTimeout(() => tone(659, 0.2, 'sine', 0.12), 140); }
    else if (event === 'rain') tone(900, 0.3, 'sine', 0.04, 500);
  }

  return { unlock, play };
}
