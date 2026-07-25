import type { Finding, FunctionUnit, ProgramStructure, ReviewResult } from "./concerto.ts";
import { deriveLightStructure } from "./structure-lite.ts";

export { detectLanguage, getLanguageSignature } from "./language.ts";
import { detectLanguage, getLanguageSignature } from "./language.ts";

export type MusicStyle = "classical" | "electronic" | "ambient" | "jazz" | "rock";
export type TrackKind = "melody" | "bass" | "harmony" | "percussion" | "ambient" | "dissonance" | "addition" | "deletion";

export type DiffChange = {
  type: "added" | "deleted" | "unchanged";
  value: string;
  oldLine?: number;
  newLine?: number;
};

export type CodeProfile = {
  language: string;
  lines: number;
  functions: number;
  classes: number;
  loops: number;
  conditionals: number;
  variables: number;
  comments: number;
  nestingDepth: number;
};

export type MusicNote = {
  id: string;
  line: number;
  track: TrackKind;
  midi: number;
  frequency: number;
  time: number;
  duration: number;
  velocity: number;
  label: string;
  effect?: "glitch" | "tape-stop" | "scratch";
  detuneCents?: number;
};

export type MusicTrack = {
  kind: TrackKind;
  name: string;
  detail: string;
  color: string;
  notes: MusicNote[];
};

/** One function rendered as a movement: its span in the source and in the timeline. */
export type CompositionSection = {
  name: string;
  startLine: number;
  endLine: number;
  startTime: number;
  endTime: number;
  cyclomatic: number;
  recursive: boolean;
  /** The scale degrees this function's melodic motif is built from. */
  motif: number[];
};

export type MusicComposition = {
  title: string;
  language: string;
  style: MusicStyle;
  tempo: number;
  key: string;
  scale: string;
  complexity: number;
  duration: number;
  noteCount: number;
  events: MusicNote[];
  tracks: MusicTrack[];
  interpretation: string;
  /** Chord symbols in the order the arrangement moves through them. */
  progression?: string[];
  sections?: CompositionSection[];
  diffStats?: {
    added: number;
    deleted: number;
    unchanged: number;
  };
};

/** Desk state shared by both playback engines and the studio mixer UI. */
export type MixerState = {
  /** Linear master gain, 1 is unity. */
  master: number;
  muted: TrackKind[];
  solo: TrackKind[];
};

export const DEFAULT_MIXER: MixerState = { master: 1, muted: [], solo: [] };

/** Solo wins over mute, matching every mixing desk anyone has used. */
export function isTrackAudible(track: TrackKind, mixer?: MixerState) {
  if (!mixer) return true;
  if (mixer.solo.length) return mixer.solo.includes(track);
  return !mixer.muted.includes(track);
}

export type PlaybackOptions = {
  /** Seconds into the composition to start from, for scrubbing. */
  offset?: number;
  mixer?: MixerState;
};

const SOURCE_LINE_TRACK_PRIORITY: Record<TrackKind, number> = {
  dissonance: 8,
  addition: 7,
  deletion: 7,
  melody: 6,
  harmony: 5,
  bass: 4,
  percussion: 3,
  ambient: 1,
};

export function activeSourceLineAt(events: MusicNote[], currentTime: number) {
  let activeLine: number | null = null;
  let latestStart = -1;
  let priority = -1;

  for (const note of events) {
    if (note.label === "Key bed" || note.time > currentTime + 0.02) continue;
    const nextPriority = SOURCE_LINE_TRACK_PRIORITY[note.track];
    if (note.time > latestStart + 0.001 || (Math.abs(note.time - latestStart) <= 0.001 && nextPriority > priority)) {
      activeLine = note.line;
      latestStart = note.time;
      priority = nextPriority;
    }
  }

  return activeLine;
}

type StylePreset = {
  label: string;
  icon: string;
  key: string;
  rootMidi: number;
  scale: string;
  intervals: number[];
  tempo: [number, number];
  waveforms: Record<TrackKind, OscillatorType>;
};

export const MUSIC_STYLES: Record<MusicStyle, StylePreset> = {
  classical: {
    label: "Classical",
    icon: "🎻",
    key: "C",
    rootMidi: 60,
    scale: "major",
    intervals: [0, 2, 4, 5, 7, 9, 11],
    tempo: [82, 122],
    waveforms: { melody: "triangle", bass: "sine", harmony: "sine", percussion: "square", ambient: "sine", dissonance: "sawtooth", addition: "triangle", deletion: "sine" },
  },
  electronic: {
    label: "Electronic",
    icon: "🎹",
    key: "A",
    rootMidi: 57,
    scale: "minor",
    intervals: [0, 2, 3, 5, 7, 8, 10],
    tempo: [112, 148],
    waveforms: { melody: "sawtooth", bass: "square", harmony: "triangle", percussion: "square", ambient: "sine", dissonance: "sawtooth", addition: "square", deletion: "sawtooth" },
  },
  ambient: {
    label: "Ambient",
    icon: "🌊",
    key: "D",
    rootMidi: 62,
    scale: "pentatonic",
    intervals: [0, 2, 4, 7, 9],
    tempo: [64, 88],
    waveforms: { melody: "sine", bass: "sine", harmony: "triangle", percussion: "sine", ambient: "sine", dissonance: "sawtooth", addition: "sine", deletion: "triangle" },
  },
  jazz: {
    label: "Jazz",
    icon: "🎷",
    key: "F",
    rootMidi: 65,
    scale: "dorian",
    intervals: [0, 2, 3, 5, 7, 9, 10],
    tempo: [94, 136],
    waveforms: { melody: "triangle", bass: "sine", harmony: "triangle", percussion: "square", ambient: "sine", dissonance: "sawtooth", addition: "triangle", deletion: "sine" },
  },
  rock: {
    label: "Rock",
    icon: "🎸",
    key: "E",
    rootMidi: 64,
    scale: "blues",
    intervals: [0, 3, 5, 6, 7, 10],
    tempo: [108, 152],
    waveforms: { melody: "sawtooth", bass: "square", harmony: "sawtooth", percussion: "square", ambient: "triangle", dissonance: "sawtooth", addition: "sawtooth", deletion: "square" },
  },
};

const TRACK_META: Record<TrackKind, Omit<MusicTrack, "notes">> = {
  melody: { kind: "melody", name: "Melody", detail: "Functions, calls & returns", color: "#6ea8ff" },
  bass: { kind: "bass", name: "Bass", detail: "Variables & data", color: "#a78bfa" },
  harmony: { kind: "harmony", name: "Harmony", detail: "Conditionals & branches", color: "#38d39f" },
  percussion: { kind: "percussion", name: "Rhythm", detail: "Loops & operators", color: "#f7b84b" },
  ambient: { kind: "ambient", name: "Ambient", detail: "Comments & structure", color: "#39c6df" },
  dissonance: { kind: "dissonance", name: "Bug glitch", detail: "Playful off-beat failure cue", color: "#ff5d86" },
  addition: { kind: "addition", name: "Added", detail: "Bright ascending changes", color: "#53e5ad" },
  deletion: { kind: "deletion", name: "Deleted", detail: "Dark descending changes", color: "#ff6f91" },
};

const TRACK_ORDER: TrackKind[] = ["addition", "melody", "ambient", "harmony", "bass", "percussion", "deletion", "dissonance"];

const midiToFrequency = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

function hash(value: string) {
  let result = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    result ^= value.charCodeAt(index);
    result = Math.imul(result, 16777619);
  }
  return result >>> 0;
}

export function analyzeCodeProfile(code: string): CodeProfile {
  const matches = (pattern: RegExp) => code.match(pattern)?.length || 0;
  const declaredFunctions = matches(/\b(?:async\s+)?(?:function|def|fn|func)\b/g);
  const arrowFunctions = matches(/=>/g);
  const classMethods = code.split("\n").filter((line) =>
    /^\s*(?:(?:public|private|protected|static)\s+)*(?:async\s+)?[A-Za-z_$][\w$]*\s*\([^)]*\)\s*\{/.test(line)
    && !/^\s*(?:if|for|while|switch|catch)\b/.test(line),
  ).length;
  let braceDepth = 0;
  let nestingDepth = 0;
  code.split("\n").forEach((line) => {
    const indentation = Math.floor((line.match(/^\s*/)?.[0].replace(/\t/g, "  ").length || 0) / 2);
    nestingDepth = Math.max(nestingDepth, indentation);
    for (const character of line) {
      if (character === "{") {
        braceDepth += 1;
        nestingDepth = Math.max(nestingDepth, braceDepth);
      } else if (character === "}") {
        braceDepth = Math.max(0, braceDepth - 1);
      }
    }
  });

  return {
    language: detectLanguage(code),
    lines: code.split("\n").length,
    functions: declaredFunctions + arrowFunctions + classMethods,
    classes: matches(/\bclass\s+[A-Za-z_$][\w$]*/g),
    loops: matches(/\b(for|while|foreach|map|filter|reduce|forEach|loop)\b/g),
    conditionals: matches(/\b(if|elif|switch|match|when)\b/g),
    variables: matches(/\b(const|let|var|val|static)\b/g),
    comments: matches(/(^|\n)\s*(\/\/|#|\/\*)/g),
    nestingDepth,
  };
}

/**
 * Chord progressions as scale degrees, one per mode.
 * These are the familiar loops — I–V–vi–IV, i–VI–III–VII — so the harmony moves
 * somewhere instead of restating the same triad under every branch.
 */
const PROGRESSIONS: Record<string, number[]> = {
  major: [0, 4, 5, 3],
  minor: [0, 5, 2, 6],
  dorian: [0, 3, 0, 6],
  pentatonic: [0, 3, 4, 1],
  blues: [0, 3, 4, 0],
};

const DEGREE_SYMBOLS = ["I", "II", "III", "IV", "V", "VI", "VII"];

/** Stack thirds through the mode to build the triad on a scale degree. */
function chordTones(intervals: number[], rootMidi: number, degree: number) {
  const size = intervals.length;
  return [0, 2, 4].map((step) => {
    const index = (degree + step) % size;
    const octave = Math.floor((degree + step) / size);
    return rootMidi + intervals[index] + octave * 12;
  });
}

/**
 * A function's melodic signature, derived from its name so the same function always
 * sounds like itself — within one performance and across every replay.
 */
export function motifFor(name: string, scaleSize: number, length = 4) {
  const seed = hash(name);
  // `hash` returns a full unsigned 32-bit value, so the shift must be unsigned too —
  // a signed shift here yields negative degrees and, downstream, NaN pitches.
  return Array.from({ length }, (_, index) => (seed >>> (index * 5)) % scaleSize);
}

/** Move a pitch to the nearest tone of the current chord, so melody and harmony agree. */
function snapToChord(midi: number, chord: number[]) {
  let best = midi;
  let bestDistance = Infinity;
  for (const tone of chord) {
    for (let octave = -2; octave <= 2; octave += 1) {
      const candidate = tone + octave * 12;
      const distance = Math.abs(candidate - midi);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = candidate;
      }
    }
  }
  return best;
}

export function composeCode(
  code: string,
  review: ReviewResult,
  styleName: MusicStyle,
  structureInput?: ProgramStructure | null,
): MusicComposition {
  const style = MUSIC_STYLES[styleName];
  const signature = getLanguageSignature(code);
  const language = signature.language;
  const rootMidi = signature.rootMidi;
  const complexity = Math.max(4, Math.min(100, review.complexity));
  const tempo = Math.round(style.tempo[0] + (style.tempo[1] - style.tempo[0]) * (complexity / 100));
  const beatSeconds = 60 / tempo;
  const notes: MusicNote[] = [];
  const lineStarts = new Map<number, number>();
  const findingsByLine = new Map<number, Finding[]>();

  // The AST structure when the server has produced one, the heuristic scan otherwise.
  const structure = structureInput || review.structure || deriveLightStructure(code);
  const progression = PROGRESSIONS[style.scale] || PROGRESSIONS.major;
  const chordAtBeat = (beat: number) => {
    const degree = progression[Math.floor(Math.max(0, beat) / 4) % progression.length];
    return { degree, tones: chordTones(style.intervals, rootMidi, degree) };
  };

  const motifs = new Map<string, number[]>();
  const unitByStartLine = new Map<number, FunctionUnit>();
  for (const unit of structure.functions) {
    motifs.set(unit.name, motifFor(unit.name, style.intervals.length));
    unitByStartLine.set(unit.startLine, unit);
  }
  const shortNames = new Map<string, FunctionUnit>();
  for (const unit of structure.functions) shortNames.set(unit.name.split(".").pop() as string, unit);

  const unitAtLine = (line: number) =>
    structure.functions.find((unit) => line >= unit.startLine && line <= unit.endLine);

  const sectionTimes = new Map<string, { start: number; end: number }>();
  review.findings.forEach((finding) => {
    for (const line of finding.lines?.length ? finding.lines : [finding.line]) {
      const lineFindings = findingsByLine.get(line) || [];
      lineFindings.push(finding);
      findingsByLine.set(line, lineFindings);
    }
  });
  let beat = 0;
  let noteId = 0;

  const addNote = (
    line: number,
    track: TrackKind,
    midi: number,
    startBeat: number,
    beatLength: number,
    velocity: number,
    label: string,
    expression?: Pick<MusicNote, "effect" | "detuneCents">,
  ) => {
    // A non-finite pitch would silently become a NaN note the synth cannot play,
    // so an unexpected value falls back to the tonic rather than disappearing.
    const safeMidi = Number.isFinite(midi) ? midi : rootMidi;
    const boundedMidi = Math.max(24, Math.min(96, Math.round(safeMidi)));
    notes.push({
      id: `note-${noteId++}`,
      line,
      track,
      midi: boundedMidi,
      frequency: midiToFrequency(boundedMidi),
      time: startBeat * beatSeconds,
      duration: Math.max(0.05, beatLength * beatSeconds),
      velocity,
      label,
      ...expression,
    });
  };

  const addBugGlitch = (line: number, startBeat: number, title: string) => {
    const stumble = [
      { offset: 0, interval: 7, length: 0.16, velocity: 0.64, detuneCents: -31 },
      { offset: 0.22, interval: 2, length: 0.1, velocity: 0.46, detuneCents: 23 },
      { offset: 0.49, interval: 9, length: 0.2, velocity: 0.58, detuneCents: -47 },
      { offset: 0.63, interval: 4, length: 0.09, velocity: 0.42, detuneCents: 37 },
      { offset: 1.02, interval: 11, length: 0.14, velocity: 0.6, detuneCents: -19 },
      { offset: 1.19, interval: 5, length: 0.22, velocity: 0.48, detuneCents: 44 },
      { offset: 1.58, interval: 8, length: 0.1, velocity: 0.55, detuneCents: -36 },
      { offset: 1.74, interval: 1, length: 0.18, velocity: 0.44, detuneCents: 29 },
    ];

    stumble.forEach(({ offset, interval, length, velocity, detuneCents }) => {
      addNote(line, "dissonance", rootMidi + interval, startBeat + offset, length, velocity, `BUG GLITCH · ${title}`, {
        effect: "glitch",
        detuneCents,
      });
    });
    addNote(line, "dissonance", rootMidi + 12, startBeat + 0.82, 0.72, 0.4, `BUG TAPE STOP · ${title}`, {
      effect: "tape-stop",
      detuneCents: -17,
    });
    addNote(line, "dissonance", rootMidi + 5, startBeat + 1.42, 0.28, 0.34, `BUG SCRATCH · ${title}`, {
      effect: "scratch",
      detuneCents: 41,
    });
  };

  code.split("\n").slice(0, 140).forEach((rawLine, index) => {
    const lineNumber = index + 1;
    const value = rawLine.trim();
    if (!value) {
      beat += 0.35;
      return;
    }

    lineStarts.set(lineNumber, beat);
    const seed = hash(value);
    const depth = Math.min(3, Math.floor((rawLine.match(/^\s*/)?.[0].length || 0) / 2));
    const chord = chordAtBeat(beat);
    const owner = unitAtLine(lineNumber);
    // Denser functions sit slightly higher and louder, so complexity is audible as intensity.
    const intensity = owner ? Math.min(0.22, (owner.cyclomatic - 1) * 0.03) : 0;
    const scaleNote = (offset: number, octaveShift = 0) =>
      rootMidi + style.intervals[Math.abs(offset) % style.intervals.length] + depth * 2 + octaveShift * 12;
    let span = 1.15;

    if (/^(\/\/|#|\/\*|\*)/.test(value)) {
      addNote(lineNumber, "ambient", scaleNote(seed, 1), beat, 2.5, 0.28, "Comment pad");
      span = 1.2;
    } else {
      addNote(lineNumber, "ambient", scaleNote(seed + 1, -1), beat, 1.1, 0.16, "Structural pulse");

      // A function declaration states its own motif — the theme the rest of the file quotes.
      const declared = unitByStartLine.get(lineNumber);
      if (declared) {
        const motif = motifs.get(declared.name) as number[];
        const register = declared.recursive ? 12 : 0;
        motif.forEach((degree, position) => {
          const midi = rootMidi + style.intervals[degree] + depth * 2 + register;
          addNote(
            lineNumber,
            "melody",
            position % 2 === 0 ? snapToChord(midi, chord.tones) : midi,
            beat + position * 0.42,
            0.38,
            Math.min(0.95, 0.68 + position * 0.04 + intensity),
            `Theme · ${declared.name}`,
          );
        });
        span = Math.max(span, 2);
      } else if (/\b(function|def|fn|func|async)\b|=>/.test(value)) {
        for (let phrase = 0; phrase < 4; phrase += 1) {
          addNote(lineNumber, "melody", scaleNote(seed + phrase, 0), beat + phrase * 0.42, 0.38, 0.72 + phrase * 0.04, "Ascending function motif");
        }
        span = Math.max(span, 2);
      }

      // Call sites quote the callee's theme, so the call graph is something you can hear.
      if (!declared) {
        let quoted = 0;
        for (const [shortName, unit] of shortNames) {
          if (quoted >= 2) break;
          if (unit.startLine === lineNumber) continue;
          if (!new RegExp(`\\b${shortName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\(`).test(value)) continue;
          const motif = motifs.get(unit.name) as number[];
          const recursion = owner && owner.name === unit.name ? 12 : 0;
          motif.slice(0, 2).forEach((degree, position) => {
            addNote(
              lineNumber,
              "melody",
              rootMidi + style.intervals[degree] + 12 + recursion,
              beat + 0.18 + position * 0.3,
              0.24,
              0.44 + intensity,
              recursion ? `Recursive call · ${unit.name}` : `Call · ${unit.name}`,
            );
          });
          quoted += 1;
          span = Math.max(span, 1.4);
        }
      }

      if (/\b(class|interface|struct|type|enum)\b/.test(value)) {
        chord.tones.forEach((tone) => addNote(lineNumber, "harmony", tone + depth, beat, 1.7, 0.55, "Structural chord"));
        span = Math.max(span, 1.8);
      }

      if (/\b(if|else|elif|switch|case|match|when)\b/.test(value)) {
        // Branches lean on the next chord in the progression, so a decision moves the harmony.
        const branchChord = /\b(else|elif)\b/.test(value)
          ? chordAtBeat(beat + 4).tones
          : chord.tones;
        branchChord.forEach((tone) => addNote(lineNumber, "harmony", tone + depth * 2, beat, 1.35, 0.58, "Branch chord"));
        span = Math.max(span, 1.5);
      }

      if (/\b(for|while|foreach|map|filter|reduce|forEach|loop)\b/.test(value)) {
        for (let pulse = 0; pulse < 8; pulse += 1) {
          addNote(lineNumber, "percussion", 36 + (pulse % 2) * 12, beat + pulse * 0.25, 0.12, pulse % 2 ? 0.46 : 0.72, "Iteration pulse");
        }
        span = Math.max(span, 2.15);
      }

      if (/\b(const|let|var|val|static)\b/.test(value)) {
        // The bass walks the chord rather than a hash, so the low end supports the harmony.
        addNote(lineNumber, "bass", chord.tones[0] - 24, beat, 1.6, 0.72, "Data foundation");
        addNote(lineNumber, "bass", chord.tones[seed % 3] - 24, beat + 0.85, 0.7, 0.48, "Variable response");
        span = Math.max(span, 1.7);
      }

      if (/\b(return|yield|throw)\b/.test(value)) {
        addNote(lineNumber, "melody", snapToChord(scaleNote(seed + 4), chord.tones), beat, 0.42, 0.66, "Return cadence");
        addNote(lineNumber, "melody", rootMidi + depth, beat + 0.45, 0.85, 0.72, "Tonic resolution");
        span = Math.max(span, 1.45);
      }

      const operators = value.match(/===|!==|=>|==|!=|<=|>=|[+\-*/%=<>]/g) || [];
      operators.slice(0, 5).forEach((operator, operatorIndex) => {
        addNote(lineNumber, "percussion", 48 + (hash(operator) % 10), beat + operatorIndex * 0.2, 0.1, 0.3, `Operator ${operator}`);
      });

      const numbers = value.match(/\b\d+(?:\.\d+)?\b/g) || [];
      numbers.slice(0, 3).forEach((number, numberIndex) => {
        addNote(lineNumber, "melody", scaleNote(Number(number) + numberIndex, 1), beat + 0.2 + numberIndex * 0.28, 0.18, 0.48, "Numeric accent");
      });

      const hasForeground = notes.some((note) => note.line === lineNumber && note.track !== "ambient" && note.track !== "percussion");
      if (!hasForeground) {
        addNote(lineNumber, "melody", snapToChord(scaleNote(seed), chord.tones), beat, 0.42, 0.42, "Control phrase");
        addNote(lineNumber, "melody", scaleNote(seed + 2), beat + 0.46, 0.46, 0.48, "Control response");
      }
    }

    if (owner) {
      const existing = sectionTimes.get(owner.name);
      sectionTimes.set(owner.name, {
        start: existing ? existing.start : beat * beatSeconds,
        end: (beat + span) * beatSeconds,
      });
    }

    const lineFindings = findingsByLine.get(lineNumber);
    if (lineFindings?.length) {
      addBugGlitch(lineNumber, beat + 0.18, lineFindings.map((finding) => finding.title).join(" · "));
      span = Math.max(span, 2.25);
    }

    beat += span;
  });

  findingsByLine.forEach((lineFindings, line) => {
    if (lineStarts.has(line)) return;
    addBugGlitch(line, beat, lineFindings.map((finding) => finding.title).join(" · "));
    beat += 2.25;
  });

  const foregroundDuration = Math.max(beat, 2);
  for (let padBeat = 0; padBeat < foregroundDuration; padBeat += 4) {
    addNote(1, "ambient", rootMidi - 12, padBeat, 3.8, styleName === "ambient" ? 0.28 : 0.12, "Key bed");
  }

  const orderedNotes = notes
    .sort((left, right) => left.time - right.time || TRACK_ORDER.indexOf(left.track) - TRACK_ORDER.indexOf(right.track));
  const glitchCueNotes = orderedNotes.filter((note) => note.track === "dissonance");
  const limitedNotes = orderedNotes.length <= 420
    ? orderedNotes
    : [...glitchCueNotes, ...orderedNotes.filter((note) => note.track !== "dissonance").slice(0, Math.max(0, 420 - glitchCueNotes.length))]
      .sort((left, right) => left.time - right.time || TRACK_ORDER.indexOf(left.track) - TRACK_ORDER.indexOf(right.track));
  const tracks = TRACK_ORDER.map((kind) => ({ ...TRACK_META[kind], notes: limitedNotes.filter((note) => note.track === kind) }))
    .filter((track) => track.notes.length > 0);
  const duration = Math.max(...limitedNotes.map((note) => note.time + note.duration), beatSeconds * 2) + 0.35;
  const isClean = review.findings.length === 0;

  const sections: CompositionSection[] = structure.functions
    .filter((unit) => sectionTimes.has(unit.name))
    .map((unit) => {
      const times = sectionTimes.get(unit.name) as { start: number; end: number };
      return {
        name: unit.name,
        startLine: unit.startLine,
        endLine: unit.endLine,
        startTime: times.start,
        endTime: times.end,
        cyclomatic: unit.cyclomatic,
        recursive: unit.recursive,
        motif: motifs.get(unit.name) || [],
      };
    })
    .sort((left, right) => left.startTime - right.startTime);

  // Lower-case numerals mark the minor triads of each mode, the way lead sheets do.
  const MINOR_DEGREES: Record<string, number[]> = {
    major: [1, 2, 5],
    minor: [0, 3, 4],
    dorian: [0, 1, 4],
    pentatonic: [1, 4],
    blues: [0, 3],
  };
  const minorDegrees = MINOR_DEGREES[style.scale] || MINOR_DEGREES.major;
  const progressionSymbols = progression.map((degree) => {
    const symbol = DEGREE_SYMBOLS[degree % DEGREE_SYMBOLS.length];
    return minorDegrees.includes(degree) ? symbol.toLowerCase() : symbol;
  });

  return {
    title: `CodeConcerto · ${language.toLowerCase()} composition`,
    language,
    style: styleName,
    tempo,
    key: signature.key,
    scale: isClean ? style.scale : `${style.scale} + glitch microtones`,
    complexity,
    duration,
    noteCount: limitedNotes.length,
    events: limitedNotes,
    tracks,
    progression: progressionSymbols,
    sections,
    interpretation: isClean
      ? `${language} rendered as a ${style.label.toLowerCase()} ensemble over ${progressionSymbols.join(" – ")}. ${sections.length ? `${sections.length} ${sections.length === 1 ? "function states its own theme" : "functions each state their own theme"}, quoted again at every call site, ` : ""}while data, branches, loops, and structure resolve together without semantic dissonance.`
      : `${language} rendered as a ${style.label.toLowerCase()} ensemble over ${progressionSymbols.join(" – ")}. ${sections.length ? `Each function carries its own theme and hears it quoted back at every call site. ` : ""}The full program remains musical; ${review.findings.length} semantic ${review.findings.length === 1 ? "risk bends" : "risks bend"} the steady groove into a playful, off-beat glitch-hop stumble at the affected source line. Pause when it sounds to inspect and repair the highlighted finding.`,
  };
}

export function diffCode(oldCode: string, newCode: string): DiffChange[] {
  const oldLines = oldCode.split("\n").slice(0, 180);
  const newLines = newCode.split("\n").slice(0, 180);
  const matrix = Array.from({ length: oldLines.length + 1 }, () => Array<number>(newLines.length + 1).fill(0));

  for (let oldIndex = oldLines.length - 1; oldIndex >= 0; oldIndex -= 1) {
    for (let newIndex = newLines.length - 1; newIndex >= 0; newIndex -= 1) {
      matrix[oldIndex][newIndex] = oldLines[oldIndex] === newLines[newIndex]
        ? matrix[oldIndex + 1][newIndex + 1] + 1
        : Math.max(matrix[oldIndex + 1][newIndex], matrix[oldIndex][newIndex + 1]);
    }
  }

  const changes: DiffChange[] = [];
  let oldIndex = 0;
  let newIndex = 0;
  while (oldIndex < oldLines.length && newIndex < newLines.length) {
    if (oldLines[oldIndex] === newLines[newIndex]) {
      changes.push({ type: "unchanged", value: oldLines[oldIndex], oldLine: oldIndex + 1, newLine: newIndex + 1 });
      oldIndex += 1;
      newIndex += 1;
    } else if (matrix[oldIndex + 1][newIndex] >= matrix[oldIndex][newIndex + 1]) {
      changes.push({ type: "deleted", value: oldLines[oldIndex], oldLine: oldIndex + 1 });
      oldIndex += 1;
    } else {
      changes.push({ type: "added", value: newLines[newIndex], newLine: newIndex + 1 });
      newIndex += 1;
    }
  }
  while (oldIndex < oldLines.length) {
    changes.push({ type: "deleted", value: oldLines[oldIndex], oldLine: oldIndex + 1 });
    oldIndex += 1;
  }
  while (newIndex < newLines.length) {
    changes.push({ type: "added", value: newLines[newIndex], newLine: newIndex + 1 });
    newIndex += 1;
  }
  return changes;
}

function estimateComplexity(code: string) {
  const meaningfulLines = code.split("\n").filter((line) => line.trim()).length;
  const structuralTokens = code.match(/\b(function|class|interface|if|else|switch|case|for|while|map|reduce|async|await|throw|catch)\b/g)?.length || 0;
  const operators = code.match(/===|!==|=>|==|!=|<=|>=|[+\-*/%=<>]/g)?.length || 0;
  return Math.max(5, Math.min(100, Math.round(meaningfulLines * 1.7 + structuralTokens * 3.4 + operators * 0.65)));
}

export function composeDiff(oldCode: string, newCode: string, styleName: MusicStyle): MusicComposition {
  const style = MUSIC_STYLES[styleName];
  const signature = getLanguageSignature(newCode || oldCode);
  const changes = diffCode(oldCode, newCode);
  const complexity = estimateComplexity(newCode);
  const tempo = Math.round(style.tempo[0] + (style.tempo[1] - style.tempo[0]) * (complexity / 100));
  const beatSeconds = 60 / tempo;
  const notes: MusicNote[] = [];
  let beat = 0;
  let noteId = 0;

  const addNote = (line: number, track: TrackKind, midi: number, startBeat: number, beatLength: number, velocity: number, label: string) => {
    const boundedMidi = Math.max(24, Math.min(96, Math.round(midi)));
    notes.push({
      id: `diff-note-${noteId++}`,
      line,
      track,
      midi: boundedMidi,
      frequency: midiToFrequency(boundedMidi),
      time: startBeat * beatSeconds,
      duration: Math.max(0.05, beatLength * beatSeconds),
      velocity,
      label,
    });
  };

  changes.forEach((change, changeIndex) => {
    const value = change.value.trim();
    if (!value) {
      beat += 0.22;
      return;
    }
    const seed = hash(value);
    const line = change.newLine || change.oldLine || changeIndex + 1;
    const scaleMidi = (offset: number, octave = 0) => signature.rootMidi + style.intervals[Math.abs(offset) % style.intervals.length] + octave * 12;

    if (change.type === "added") {
      for (let phrase = 0; phrase < 4; phrase += 1) {
        addNote(line, "addition", scaleMidi(seed + phrase, phrase > 2 ? 1 : 0), beat + phrase * 0.34, 0.3, 0.64 + phrase * 0.08, "Added line ascending");
      }
      if (/\b(for|while|map|reduce|forEach)\b/.test(value)) {
        for (let pulse = 0; pulse < 6; pulse += 1) addNote(line, "percussion", 42 + (pulse % 2) * 6, beat + pulse * 0.22, 0.1, 0.58, "Added loop pulse");
      }
      if (/\b(if|else|switch|case|catch|throw)\b/.test(value)) {
        [0, 4, 7].forEach((interval) => addNote(line, "harmony", signature.rootMidi + interval, beat, 1.15, 0.52, "Added branch chord"));
      }
      if (/\b(class|function|async|interface)\b/.test(value)) {
        addNote(line, "melody", scaleMidi(seed + 5, 1), beat + 0.2, 1.15, 0.64, "New structure lead");
      }
      beat += 1.55;
    } else if (change.type === "deleted") {
      for (let phrase = 0; phrase < 4; phrase += 1) {
        const intervalIndex = style.intervals.length - 1 - (phrase % style.intervals.length);
        addNote(line, "deletion", signature.rootMidi - 12 + style.intervals[intervalIndex], beat + phrase * 0.38, 0.42, 0.68 - phrase * 0.07, "Deleted line descending");
      }
      addNote(line, "bass", signature.rootMidi - 24 + style.intervals[seed % style.intervals.length], beat, 1.45, 0.62, "Removed code bass");
      beat += 1.65;
    } else {
      if (changeIndex % 3 === 0) addNote(line, "ambient", scaleMidi(seed, -1), beat, 1.35, 0.12, "Unchanged code bed");
      beat += 0.42;
    }
  });

  if (!notes.length) addNote(1, "ambient", signature.rootMidi - 12, 0, 2, 0.18, "No changes");
  const limitedNotes = notes
    .sort((left, right) => left.time - right.time || TRACK_ORDER.indexOf(left.track) - TRACK_ORDER.indexOf(right.track))
    .slice(0, 360);
  const tracks = TRACK_ORDER.map((kind) => ({ ...TRACK_META[kind], notes: limitedNotes.filter((note) => note.track === kind) }))
    .filter((track) => track.notes.length > 0);
  const duration = Math.max(...limitedNotes.map((note) => note.time + note.duration), beatSeconds * 2) + 0.35;
  const diffStats = {
    added: changes.filter((change) => change.type === "added").length,
    deleted: changes.filter((change) => change.type === "deleted").length,
    unchanged: changes.filter((change) => change.type === "unchanged").length,
  };

  return {
    title: `CodeConcerto · ${signature.language.toLowerCase()} diff`,
    language: signature.language,
    style: styleName,
    tempo,
    key: signature.key,
    scale: style.scale,
    complexity,
    duration,
    noteCount: limitedNotes.length,
    events: limitedNotes,
    tracks,
    diffStats,
    interpretation: `${signature.language} changes rendered as a ${style.label.toLowerCase()} code review. ${diffStats.added} added lines rise in a bright voice while ${diffStats.deleted} deleted lines descend through a darker register.`,
  };
}

function variableLength(value: number) {
  let buffer = value & 0x7f;
  const bytes: number[] = [];
  while ((value >>= 7)) {
    buffer <<= 8;
    buffer |= (value & 0x7f) | 0x80;
  }
  while (true) {
    bytes.push(buffer & 0xff);
    if (buffer & 0x80) buffer >>= 8;
    else break;
  }
  return bytes;
}

const word = (value: number) => [(value >> 8) & 0xff, value & 0xff];
const dword = (value: number) => [(value >> 24) & 0xff, (value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
const chunk = (name: string, data: number[]) => [...Array.from(name).map((character) => character.charCodeAt(0)), ...dword(data.length), ...data];

export function createMidiFile(composition: MusicComposition) {
  const ticksPerBeat = 480;
  const tempoMicros = Math.round(60_000_000 / composition.tempo);
  const tempoTrack = chunk("MTrk", [
    0x00, 0xff, 0x51, 0x03, (tempoMicros >> 16) & 0xff, (tempoMicros >> 8) & 0xff, tempoMicros & 0xff,
    0x00, 0xff, 0x2f, 0x00,
  ]);
  const programs: Record<TrackKind, number> = { melody: 0, bass: 33, harmony: 48, percussion: 118, ambient: 89, dissonance: 81, addition: 80, deletion: 43 };
  const musicTracks = composition.tracks.map((track, trackIndex) => {
    const channel = track.kind === "percussion" ? 9 : Math.min(15, trackIndex + 1);
    const events = track.notes.flatMap((note) => {
      const startTick = Math.round((note.time * composition.tempo * ticksPerBeat) / 60);
      const endTick = Math.max(startTick + 1, Math.round(((note.time + note.duration) * composition.tempo * ticksPerBeat) / 60));
      return [
        { tick: startTick, order: 1, bytes: [0x90 | channel, note.midi, Math.max(1, Math.min(127, Math.round(note.velocity * 112)))] },
        { tick: endTick, order: 0, bytes: [0x80 | channel, note.midi, 0] },
      ];
    }).sort((left, right) => left.tick - right.tick || left.order - right.order);
    const bytes = [0x00, 0xc0 | channel, programs[track.kind]];
    let previousTick = 0;
    events.forEach((event) => {
      bytes.push(...variableLength(event.tick - previousTick), ...event.bytes);
      previousTick = event.tick;
    });
    bytes.push(0x00, 0xff, 0x2f, 0x00);
    return chunk("MTrk", bytes);
  });
  const header = chunk("MThd", [...word(1), ...word(musicTracks.length + 1), ...word(ticksPerBeat)]);
  return new Uint8Array([...header, ...tempoTrack, ...musicTracks.flat()]);
}
