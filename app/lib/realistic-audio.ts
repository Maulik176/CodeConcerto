import { isTrackAudible, type MusicComposition, type MusicNote, type MusicStyle, type PlaybackOptions } from "./music.ts";

type DisposableNode = { dispose: () => unknown };

export type RealisticAudioSession = {
  startDelayMs: number;
  /** Where in the composition this session was scheduled to begin. */
  offset: number;
  stop: () => void;
  pause: () => Promise<void>;
  resume: () => Promise<void>;
  /** Live master trim, applied without rescheduling the performance. */
  setMasterVolume: (value: number) => void;
  dispose: () => void;
};

type StyleProfile = {
  roomDecay: number;
  roomWet: number;
  preDelay: number;
  filterHz: number;
  pianoDb: number;
  bassDb: number;
  padDb: number;
  accentDb: number;
  drumsDb: number;
  jitter: number;
  length: number;
  swing: number;
  character: "clean" | "delay" | "chorus" | "drive";
};

const STYLE_PROFILES: Record<MusicStyle, StyleProfile> = {
  classical: {
    roomDecay: 2.3,
    roomWet: 0.31,
    preDelay: 0.018,
    filterHz: 10_500,
    pianoDb: -7,
    bassDb: -15,
    padDb: -23,
    accentDb: -17,
    drumsDb: -17,
    jitter: 0.014,
    length: 1.08,
    swing: 0,
    character: "clean",
  },
  electronic: {
    roomDecay: 1.7,
    roomWet: 0.22,
    preDelay: 0.012,
    filterHz: 8_600,
    pianoDb: -12,
    bassDb: -11,
    padDb: -18,
    accentDb: -12,
    drumsDb: -10,
    jitter: 0.003,
    length: 0.83,
    swing: 0,
    character: "delay",
  },
  ambient: {
    roomDecay: 4.8,
    roomWet: 0.48,
    preDelay: 0.045,
    filterHz: 7_200,
    pianoDb: -10,
    bassDb: -18,
    padDb: -14,
    accentDb: -20,
    drumsDb: -22,
    jitter: 0.024,
    length: 1.55,
    swing: 0,
    character: "chorus",
  },
  jazz: {
    roomDecay: 1.35,
    roomWet: 0.2,
    preDelay: 0.01,
    filterHz: 6_900,
    pianoDb: -7,
    bassDb: -12,
    padDb: -22,
    accentDb: -16,
    drumsDb: -15,
    jitter: 0.018,
    length: 0.95,
    swing: 0.055,
    character: "clean",
  },
  rock: {
    roomDecay: 1.15,
    roomWet: 0.16,
    preDelay: 0.008,
    filterHz: 9_400,
    pianoDb: -13,
    bassDb: -9,
    padDb: -22,
    accentDb: -10,
    drumsDb: -7,
    jitter: 0.009,
    length: 0.76,
    swing: 0,
    character: "drive",
  },
};

const PIANO_SAMPLES = {
  A1: "A1.mp3",
  C2: "C2.mp3",
  "D#2": "Ds2.mp3",
  "F#2": "Fs2.mp3",
  A2: "A2.mp3",
  C3: "C3.mp3",
  "D#3": "Ds3.mp3",
  "F#3": "Fs3.mp3",
  A3: "A3.mp3",
  C4: "C4.mp3",
  "D#4": "Ds4.mp3",
  "F#4": "Fs4.mp3",
  A4: "A4.mp3",
  C5: "C5.mp3",
  "D#5": "Ds5.mp3",
  "F#5": "Fs5.mp3",
};

const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

function stableUnit(seed: string) {
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return ((hash >>> 0) % 10_001) / 10_000;
}

function midiToNote(midi: number) {
  const rounded = Math.round(midi);
  return `${NOTE_NAMES[((rounded % 12) + 12) % 12]}${Math.floor(rounded / 12) - 1}`;
}

export function humanizeNote(note: MusicNote, style: MusicStyle, tempo: number) {
  const profile = STYLE_PROFILES[style];
  const timingSeed = stableUnit(`${note.id}:${style}:time`) * 2 - 1;
  const velocitySeed = stableUnit(`${note.id}:${style}:velocity`) * 2 - 1;
  const eighth = 30 / tempo;
  const eighthIndex = Math.round(note.time / eighth);
  const swing = profile.swing > 0 && eighthIndex % 2 === 1 ? profile.swing : 0;

  return {
    time: Math.max(0, note.time + timingSeed * profile.jitter + swing),
    duration: Math.max(0.075, note.duration * profile.length),
    velocity: Math.min(1, Math.max(0.16, note.velocity * 0.83 + 0.12 + velocitySeed * 0.055)),
  };
}

function withTimeout<T>(promise: Promise<T>, milliseconds: number) {
  return new Promise<T>((resolve, reject) => {
    const timeout = window.setTimeout(() => reject(new Error("Studio samples took too long to load")), milliseconds);
    promise.then(
      (value) => {
        window.clearTimeout(timeout);
        resolve(value);
      },
      (error) => {
        window.clearTimeout(timeout);
        reject(error);
      },
    );
  });
}

export async function playRealisticComposition(
  composition: MusicComposition,
  options: PlaybackOptions = {},
): Promise<RealisticAudioSession> {
  const Tone = await import("tone");
  await Tone.start();

  const offset = Math.max(0, Math.min(options.offset || 0, composition.duration));
  const mixer = options.mixer;

  const profile = STYLE_PROFILES[composition.style];
  const nodes: DisposableNode[] = [];
  const limiter = new Tone.Limiter(-1).toDestination();
  const compressor = new Tone.Compressor({
    threshold: -20,
    ratio: 4,
    attack: 0.006,
    release: 0.24,
  }).connect(limiter);
  const masterTrim = Tone.dbToGain(-3.5);
  const master = new Tone.Gain(masterTrim * Math.max(0, options.mixer?.master ?? 1)).connect(compressor);
  const reverb = new Tone.Reverb({
    decay: profile.roomDecay,
    preDelay: profile.preDelay,
    wet: profile.roomWet,
  }).connect(master);
  const filter = new Tone.Filter({
    type: "lowpass",
    frequency: profile.filterHz,
    Q: 0.55,
    rolloff: -12,
  });
  nodes.push(limiter, compressor, master, reverb, filter);

  const characterInput = new Tone.Gain(1);
  nodes.push(characterInput);
  if (profile.character === "delay") {
    const delay = new Tone.FeedbackDelay({
      delayTime: Math.max(0.09, 30 / composition.tempo),
      feedback: 0.22,
      wet: 0.18,
    }).connect(reverb);
    characterInput.connect(delay);
    nodes.push(delay);
  } else if (profile.character === "chorus") {
    const chorus = new Tone.Chorus({
      frequency: 0.8,
      delayTime: 4.5,
      depth: 0.34,
      spread: 150,
      wet: 0.2,
    }).connect(reverb).start();
    characterInput.connect(chorus);
    nodes.push(chorus);
  } else if (profile.character === "drive") {
    const drive = new Tone.Distortion({
      distortion: 0.2,
      oversample: "2x",
      wet: 0.28,
    }).connect(reverb);
    characterInput.connect(drive);
    nodes.push(drive);
  } else {
    characterInput.connect(reverb);
  }
  filter.connect(characterInput);

  const piano = new Tone.Sampler({
    urls: PIANO_SAMPLES,
    baseUrl: "/audio/piano/",
    attack: composition.style === "ambient" ? 0.025 : 0.006,
    release: composition.style === "ambient" ? 2.8 : 1.25,
    volume: profile.pianoDb,
  }).connect(filter);

  const bass = new Tone.MonoSynth({
    oscillator: { type: composition.style === "rock" ? "fatsawtooth" : "sine" },
    envelope: { attack: 0.012, decay: 0.16, sustain: 0.48, release: 0.4 },
    filter: { type: "lowpass", frequency: composition.style === "electronic" ? 860 : 620, Q: 1.2 },
    filterEnvelope: { attack: 0.01, decay: 0.18, sustain: 0.28, release: 0.4, baseFrequency: 70, octaves: 3.2 },
    volume: profile.bassDb,
  }).connect(characterInput);

  const pad = new Tone.PolySynth(Tone.Synth, {
    oscillator: { type: composition.style === "ambient" ? "fatsine" : "triangle" },
    envelope: { attack: 0.28, decay: 0.5, sustain: 0.45, release: 1.8 },
    volume: profile.padDb,
  }).connect(characterInput);

  const accent = new Tone.PolySynth(Tone.FMSynth, {
    harmonicity: composition.style === "rock" ? 1.01 : 1.7,
    modulationIndex: composition.style === "electronic" ? 8 : 3.5,
    oscillator: { type: composition.style === "rock" ? "sawtooth" : "sine" },
    envelope: { attack: 0.006, decay: 0.16, sustain: 0.24, release: 0.38 },
    modulation: { type: "triangle" },
    modulationEnvelope: { attack: 0.01, decay: 0.12, sustain: 0.18, release: 0.3 },
    volume: profile.accentDb,
  }).connect(characterInput);

  const bugDelay = new Tone.FeedbackDelay({
    delayTime: 0.075,
    feedback: 0.14,
    wet: 0.2,
  }).connect(master);
  const bugCrusher = new Tone.BitCrusher(5).connect(bugDelay);
  bugCrusher.wet.value = 0.68;
  const bugChorus = new Tone.Chorus({
    frequency: 3.4,
    delayTime: 2.8,
    depth: 0.46,
    spread: 125,
    wet: 0.32,
  }).connect(bugCrusher).start();
  const bugFilter = new Tone.Filter({
    type: "lowpass",
    frequency: 3_600,
    Q: 0.9,
    rolloff: -12,
  }).connect(bugChorus);
  const bugSynth = new Tone.PolySynth(Tone.FMSynth, {
    harmonicity: 1.37,
    modulationIndex: 5.5,
    oscillator: { type: "square" },
    envelope: { attack: 0.004, decay: 0.08, sustain: 0.16, release: 0.08 },
    modulation: { type: "triangle" },
    modulationEnvelope: { attack: 0.003, decay: 0.07, sustain: 0.1, release: 0.07 },
    volume: -15,
  }).connect(bugFilter);
  const scratchFilter = new Tone.Filter({
    type: "bandpass",
    frequency: 1_650,
    Q: 0.85,
    rolloff: -12,
  }).connect(bugCrusher);
  const scratch = new Tone.NoiseSynth({
    noise: { type: "pink" },
    envelope: { attack: 0.003, decay: 0.12, sustain: 0.04, release: 0.035 },
    volume: -20,
  }).connect(scratchFilter);

  const drumBus = new Tone.Panner(-0.04).connect(master);
  const drums = new Tone.Players({
    urls: {
      kick: "/audio/drums/kick.flac",
      snare: "/audio/drums/snare.flac",
      hihat: "/audio/drums/hihat.flac",
    },
    volume: profile.drumsDb,
    fadeOut: 0.025,
  }).connect(drumBus);
  nodes.push(piano, bass, pad, accent, bugDelay, bugCrusher, bugChorus, bugFilter, bugSynth, scratchFilter, scratch, drumBus, drums);

  try {
    await withTimeout(Promise.all([Tone.loaded(), reverb.ready]).then(() => undefined), 12_000);
  } catch (error) {
    [...nodes].reverse().forEach((node) => node.dispose());
    throw error;
  }

  const startDelayMs = 145;
  const startAt = Tone.now() + startDelayMs / 1000;
  const glitchNotes = composition.events.filter((note) => note.track === "dissonance");
  const glitchWindows = [...new Set(glitchNotes.map((note) => note.line))].map((line) => {
    const lineNotes = glitchNotes.filter((note) => note.line === line);
    return {
      start: Math.min(...lineNotes.map((note) => note.time)) - 0.04,
      end: Math.max(...lineNotes.map((note) => note.time + note.duration)) + 0.08,
    };
  });
  const tapeOscillators: InstanceType<typeof Tone.Oscillator>[] = [];

  /*
   * The drum pattern is derived from the note's position in the *whole* composition, not
   * from the order it happens to be scheduled in. Without this, seeking into the middle of
   * a track — or muting a lane — would rotate the kick/snare pattern and the groove would
   * change depending on where you pressed play.
   */
  const drumPlan = new Map<string, { drum: "kick" | "snare" | "hihat"; insideGlitch: boolean } | null>();
  let percussionIndex = 0;
  for (const note of composition.events) {
    if (note.track !== "percussion") continue;
    const insideGlitch = glitchWindows.some((window) => note.time >= window.start && note.time <= window.end);
    if (insideGlitch && percussionIndex % 3 !== 1) {
      drumPlan.set(note.id, null);
    } else {
      drumPlan.set(note.id, {
        drum: percussionIndex % 4 === 0 ? "kick" : percussionIndex % 4 === 2 ? "snare" : "hihat",
        insideGlitch,
      });
    }
    percussionIndex += 1;
  }

  composition.events.forEach((note) => {
    if (!isTrackAudible(note.track, mixer)) return;
    const performance = humanizeNote(note, composition.style, composition.tempo);
    if (performance.time + performance.duration <= offset) return;
    const start = startAt + Math.max(0, performance.time - offset);
    const pitch = midiToNote(note.midi);

    if (note.track === "percussion") {
      const plan = drumPlan.get(note.id);
      if (!plan) return;
      const player = drums.player(plan.drum);
      player.volume.setValueAtTime(Tone.gainToDb(Math.max(0.18, performance.velocity * (plan.insideGlitch ? 0.48 : 1))), start);
      player.start(start);
      return;
    }

    if (note.track === "bass") {
      bass.triggerAttackRelease(pitch, performance.duration, start, performance.velocity * 0.82);
    } else if (note.track === "ambient") {
      pad.triggerAttackRelease(pitch, performance.duration * 1.35, start, performance.velocity * 0.62);
    } else if (note.track === "dissonance") {
      const microtonalFrequency = note.frequency * 2 ** ((note.detuneCents || 0) / 1200);
      if (note.effect === "tape-stop") {
        const tapeStart = microtonalFrequency * 1.28;
        const tapeOscillator = new Tone.Oscillator({ frequency: tapeStart, type: "sawtooth", volume: -21 }).connect(bugFilter);
        tapeOscillator.frequency.setValueAtTime(tapeStart, start);
        tapeOscillator.frequency.exponentialRampToValueAtTime(Math.max(42, microtonalFrequency * 0.38), start + performance.duration);
        tapeOscillator.start(start).stop(start + performance.duration);
        tapeOscillators.push(tapeOscillator);
        nodes.push(tapeOscillator);
      } else if (note.effect === "scratch") {
        scratch.triggerAttackRelease(Math.min(0.24, performance.duration), start, performance.velocity * 0.72);
      } else {
        bugSynth.triggerAttackRelease(microtonalFrequency, performance.duration, start, Math.min(0.7, performance.velocity * 0.82));
      }
    } else if ((composition.style === "electronic" || composition.style === "rock") && (note.track === "melody" || note.track === "addition")) {
      accent.triggerAttackRelease(pitch, performance.duration, start, performance.velocity * 0.76);
    } else {
      const trackVelocity = note.track === "harmony" ? 0.63 : note.track === "deletion" ? 0.58 : 0.78;
      piano.triggerAttackRelease(pitch, performance.duration, start, performance.velocity * trackVelocity);
    }
  });

  let disposed = false;
  const stop = () => {
    if (disposed) return;
    try { piano.releaseAll(); } catch { /* Playback may already be complete. */ }
    try { bass.triggerRelease(); } catch { /* Playback may already be complete. */ }
    try { pad.releaseAll(); } catch { /* Playback may already be complete. */ }
    try { accent.releaseAll(); } catch { /* Playback may already be complete. */ }
    try { bugSynth.releaseAll(); } catch { /* Playback may already be complete. */ }
    try { scratch.triggerRelease(); } catch { /* Playback may already be complete. */ }
    tapeOscillators.forEach((oscillator) => {
      try { oscillator.stop(); } catch { /* The tape gesture may already have ended. */ }
    });
    try { drums.stopAll(); } catch { /* Playback may already be complete. */ }
  };

  const rawContext = Tone.getContext().rawContext as AudioContext;

  return {
    startDelayMs,
    offset,
    stop,
    pause: async () => {
      if (!disposed && rawContext.state === "running") await rawContext.suspend();
    },
    resume: async () => {
      if (!disposed && rawContext.state === "suspended") await rawContext.resume();
    },
    setMasterVolume: (value: number) => {
      if (disposed) return;
      master.gain.rampTo(masterTrim * Math.max(0, value), 0.05);
    },
    dispose: () => {
      if (disposed) return;
      stop();
      disposed = true;
      [...nodes].reverse().forEach((node) => node.dispose());
    },
  };
}
