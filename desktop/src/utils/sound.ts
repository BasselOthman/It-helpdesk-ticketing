/**
 * Plays a subtle notification chime using Web Audio API and closes the audio context afterward.
 */
export const playNotificationChime = (): void => {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const audioCtx = new AudioCtx();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();

    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, audioCtx.currentTime); // A5
    gain.gain.setValueAtTime(0.12, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.35);

    osc.onended = () => {
      audioCtx.close().catch(() => {});
    };

    osc.start();
    osc.stop(audioCtx.currentTime + 0.35);
  } catch {
    // Ignore browser autoplay or WebAudio restrictions
  }
};
