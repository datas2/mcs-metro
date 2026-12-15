const SOUND_STORAGE_KEY = 'mcs_metro_sound_enabled';

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) {
    audioCtx = new Ctor();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => undefined);
  }
  return audioCtx;
}

export function isSoundEnabled(): boolean {
  try {
    const saved = localStorage.getItem(SOUND_STORAGE_KEY);
    return saved !== 'false';
  } catch {
    return true;
  }
}

export function persistSoundEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(SOUND_STORAGE_KEY, String(enabled));
  } catch {
    // Ignore storage errors
  }
}

function playTone(
  freq: number,
  durationSec: number,
  type: OscillatorType = 'sine',
  gainPeak = 0.045,
  delaySec = 0
): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const start = ctx.currentTime + delaySec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);

  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(gainPeak, start + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + durationSec + 0.02);
}

/** Subtle pop when placing a station or stop. */
export function playStationSound(enabled: boolean): void {
  if (!enabled) return;
  playTone(520, 0.09, 'sine', 0.04);
  playTone(740, 0.08, 'sine', 0.03, 0.035);
}

/** Short pleasant chord when connecting stations or inaugurating a line. */
export function playConnectSound(enabled: boolean): void {
  if (!enabled) return;
  playTone(440, 0.14, 'triangle', 0.04, 0);
  playTone(554.37, 0.16, 'triangle', 0.035, 0.05);
  playTone(659.25, 0.22, 'triangle', 0.035, 0.1);
}

/** Gentle downward tone on Ctrl+Z undo. */
export function playUndoSound(enabled: boolean): void {
  if (!enabled) return;
  playTone(480, 0.08, 'sine', 0.035, 0);
  playTone(340, 0.12, 'sine', 0.03, 0.05);
}

/** Soft two-pulse chime on dynamic crisis/event alert. */
export function playCrisisSound(enabled: boolean): void {
  if (!enabled) return;
  playTone(587.33, 0.14, 'triangle', 0.04, 0);
  playTone(493.88, 0.18, 'triangle', 0.035, 0.14);
}
