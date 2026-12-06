import { getBellSoundFileUrl } from "../services/api";

let sharedCtx: AudioContext | null = null;
const activeNodes = new Set<{ stop?: () => void; disconnect?: () => void }>();
const activeAudios = new Set<HTMLAudioElement>();
let breakMusicAudio: HTMLAudioElement | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedCtx) {
    sharedCtx = new Ctx();
  }
  if (sharedCtx.state === "suspended") {
    void sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

export async function unlockAudioContext(): Promise<boolean> {
  const ctx = getAudioContext();
  if (!ctx) return false;
  if (ctx.state === "suspended") {
    try {
      await ctx.resume();
    } catch {
      return false;
    }
  }
  return ctx.state === "running";
}

export function isAudioUnlocked(): boolean {
  return sharedCtx !== null && sharedCtx.state === "running";
}

function scheduleTone(
  ctx: AudioContext,
  freq: number,
  startOffsetSec: number,
  durationSec: number,
  volumeGain: number,
  wave: OscillatorType = "sine"
) {
  const now = ctx.currentTime + startOffsetSec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = wave;
  osc.frequency.setValueAtTime(freq, now);

  const peak = Math.max(0.001, Math.min(1, volumeGain));
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(peak, now + 0.03);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + durationSec + 0.02);

  activeNodes.add(osc);
  osc.onended = () => {
    activeNodes.delete(osc);
    try {
      osc.disconnect();
      gain.disconnect();
    } catch {
      // ignore
    }
  };
}

function playBuiltinSound(soundKey: string, volumePct: number): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  const vol = Math.max(0, Math.min(100, volumePct)) / 100;
  if (vol <= 0) return;

  switch (soundKey) {
    case "builtin:westminster": {
      // E4 - G#4 - F#4 - B3 | E4 - F#4 - G#4 - E4
      const seq = [
        [329.63, 0.0, 0.55],
        [415.3, 0.45, 0.55],
        [369.99, 0.9, 0.55],
        [246.94, 1.35, 0.95],
        [329.63, 2.35, 0.55],
        [369.99, 2.8, 0.55],
        [415.3, 3.25, 0.55],
        [329.63, 3.7, 1.1],
      ];
      seq.forEach(([f, o, d]) => scheduleTone(ctx, f, o, d, vol * 0.65, "triangle"));
      break;
    }
    case "builtin:classic_chime": {
      const seq = [
        [523.25, 0.0, 0.5],
        [659.25, 0.35, 0.5],
        [783.99, 0.7, 0.95],
      ];
      seq.forEach(([f, o, d]) => scheduleTone(ctx, f, o, d, vol * 0.65, "sine"));
      break;
    }
    case "builtin:soft_bell": {
      scheduleTone(ctx, 587.33, 0.0, 0.65, vol * 0.55, "sine");
      scheduleTone(ctx, 880.0, 0.0, 0.45, vol * 0.25, "sine");
      scheduleTone(ctx, 440.0, 0.5, 0.9, vol * 0.55, "sine");
      break;
    }
    case "builtin:melody_bright": {
      const seq = [
        [523.25, 0.0, 0.3],
        [587.33, 0.25, 0.3],
        [659.25, 0.5, 0.3],
        [783.99, 0.75, 0.4],
        [1046.5, 1.05, 0.85],
      ];
      seq.forEach(([f, o, d]) => scheduleTone(ctx, f, o, d, vol * 0.6, "triangle"));
      break;
    }
    case "builtin:exam_tone": {
      scheduleTone(ctx, 440.0, 0.0, 1.4, vol * 0.7, "sine");
      scheduleTone(ctx, 659.25, 0.0, 1.0, vol * 0.25, "sine");
      break;
    }
    case "builtin:anthem_fanfare": {
      const seq = [
        [392.0, 0.0, 0.35],
        [523.25, 0.3, 0.35],
        [659.25, 0.6, 0.4],
        [783.99, 0.95, 1.1],
      ];
      seq.forEach(([f, o, d]) => scheduleTone(ctx, f, o, d, vol * 0.65, "triangle"));
      break;
    }
    case "builtin:silence_minute": {
      // Sürekli dikkat / saygı duruşu sireni (5 sn)
      scheduleTone(ctx, 620.0, 0.0, 4.8, vol * 0.55, "sawtooth");
      break;
    }
    case "builtin:emergency_siren": {
      for (let i = 0; i < 6; i++) {
        scheduleTone(ctx, 880.0, i * 0.6, 0.3, vol * 0.75, "sawtooth");
        scheduleTone(ctx, 640.0, i * 0.6 + 0.3, 0.3, vol * 0.75, "sawtooth");
      }
      break;
    }
    default: {
      scheduleTone(ctx, 523.25, 0.0, 0.5, vol * 0.6, "sine");
      scheduleTone(ctx, 659.25, 0.4, 0.7, vol * 0.6, "sine");
      break;
    }
  }
}

export function playBellSound(soundKey: string, volumePct = 85): void {
  if (!soundKey) return;
  if (soundKey.startsWith("custom:")) {
    const filename = soundKey.slice("custom:".length);
    const audio = new Audio(getBellSoundFileUrl(filename));
    audio.volume = Math.max(0, Math.min(1, volumePct / 100));
    activeAudios.add(audio);
    audio.onended = () => activeAudios.delete(audio);
    audio.onerror = () => activeAudios.delete(audio);
    void audio.play().catch(() => {
      activeAudios.delete(audio);
    });
    return;
  }
  playBuiltinSound(soundKey, volumePct);
}

export function speakTurkish(text: string, volumePct = 85): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  const cleaned = text.trim();
  if (!cleaned) return;
  try {
    const utter = new SpeechSynthesisUtterance(cleaned);
    utter.lang = "tr-TR";
    utter.volume = Math.max(0, Math.min(1, volumePct / 100));
    utter.rate = 0.95;
    window.speechSynthesis.speak(utter);
  } catch {
    // Tarayıcı TTS desteklemiyorsa sessiz geç
  }
}

export function startBreakMusic(soundKey: string | null, volumePct = 35): void {
  if (!soundKey || !soundKey.startsWith("custom:")) return;
  const filename = soundKey.slice("custom:".length);
  const url = getBellSoundFileUrl(filename);
  if (breakMusicAudio && breakMusicAudio.src.endsWith(encodeURIComponent(filename))) {
    breakMusicAudio.volume = Math.max(0, Math.min(1, volumePct / 100));
    if (breakMusicAudio.paused) {
      void breakMusicAudio.play().catch(() => {});
    }
    return;
  }
  stopBreakMusic();
  const audio = new Audio(url);
  audio.loop = true;
  audio.volume = Math.max(0, Math.min(1, volumePct / 100));
  breakMusicAudio = audio;
  void audio.play().catch(() => {});
}

export function stopBreakMusic(): void {
  if (breakMusicAudio) {
    breakMusicAudio.pause();
    breakMusicAudio.currentTime = 0;
    breakMusicAudio = null;
  }
}

export function stopAllBellAudio(): void {
  activeNodes.forEach((node) => {
    try {
      node.stop?.();
      node.disconnect?.();
    } catch {
      // ignore
    }
  });
  activeNodes.clear();

  activeAudios.forEach((a) => {
    try {
      a.pause();
      a.currentTime = 0;
    } catch {
      // ignore
    }
  });
  activeAudios.clear();

  stopBreakMusic();

  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}
