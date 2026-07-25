"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useGSAP } from "@gsap/react";
import {
  ArrowDown,
  ArrowRight,
  Bug,
  CaretLeft,
  CaretRight,
  CheckCircle,
  Code,
  DownloadSimple,
  GitDiff,
  Headphones,
  Keyboard,
  MusicNotes,
  Pause,
  Play,
  SlidersHorizontal,
  Sparkle,
  SpeakerSimpleHigh,
  SpeakerSimpleSlash,
  Stop,
  TreeStructure,
  UploadSimple,
  Warning,
  Waveform,
} from "@phosphor-icons/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import {
  SAMPLE_BUGGY,
  SAMPLE_FIXED,
  analyzeLocally,
  type Finding,
  type ProgramStructure,
  type ReviewResult,
} from "./lib/concerto";
import {
  DEFAULT_MIXER,
  MUSIC_STYLES,
  activeSourceLineAt,
  composeCode,
  composeDiff,
  createMidiFile,
  isTrackAudible,
  type MixerState,
  type MusicComposition,
  type MusicStyle,
  type PlaybackOptions,
  type TrackKind,
} from "./lib/music";
import { maintainabilityBand } from "./lib/maintainability";
import { deriveLightStructure } from "./lib/structure-lite";
import { highlightLines } from "./lib/highlight";
import { playRealisticComposition, type RealisticAudioSession } from "./lib/realistic-audio";

gsap.registerPlugin(useGSAP, ScrollTrigger);

type StudioMode = "compose" | "diff";
type AudioEngineState = "standby" | "loading" | "sampled" | "fallback";

const DIFF_BEFORE = `function add(a, b) {
  return a + b;
}

function divide(a, b) {
  return a / b;
}`;

const DIFF_AFTER = `class Calculator {
  add(a, b) {
    return a + b;
  }

  subtract(a, b) {
    return a - b;
  }

  multiply(a, b) {
    return a * b;
  }

  divide(a, b) {
    if (b === 0) throw new Error("Cannot divide by zero");
    return a / b;
  }
}`;

const EXAMPLES = [
  { id: "checkout", label: "Async checkout bug", language: "TypeScript", code: SAMPLE_BUGGY },
  {
    id: "fibonacci",
    label: "Fibonacci loop",
    language: "JavaScript",
    code: `function fibonacci(n) {
  if (n <= 1) return n;
  let a = 0, b = 1;

  for (let i = 2; i <= n; i++) {
    const next = a + b;
    a = b;
    b = next;
  }

  return b;
}

const sequence = Array.from({ length: 10 }, (_, i) => fibonacci(i));`,
  },
  {
    id: "python",
    label: "Data processing",
    language: "Python",
    code: `def normalize_scores(scores):
    maximum = max(scores)
    normalized = []

    for score in scores:
        if score > 0:
            normalized.append(round(score / maximum, 3))

    return normalized

print(normalize_scores([12, 8, 20, 15]))`,
  },
  { id: "resolved", label: "Resolved checkout", language: "TypeScript", code: SAMPLE_FIXED },
] as const;

const CODE_MAPPINGS = [
  {
    title: "Functions",
    role: "Melodic ascent",
    detail: "Declarations become phrases that climb, resolve, and return with the shape of the call graph.",
    image: "/assets/illustrations/voice-functions.webp",
  },
  {
    title: "Loops",
    role: "Rhythmic repetition",
    detail: "Iteration locks into percussion, making repeated work audible as tempo and pulse.",
    image: "/assets/illustrations/voice-loops.webp",
  },
  {
    title: "Branches",
    role: "Harmonic movement",
    detail: "Conditionals change the chord beneath the melody so every decision has a tonal consequence.",
    image: "/assets/illustrations/voice-branches.webp",
  },
  {
    title: "Bugs",
    role: "Glitch-hop stumble",
    detail: "Verified breaks bend the steady groove into a playful, syncopated stumble exactly where the source stops making sense.",
    image: "/assets/illustrations/voice-bugs.webp",
  },
] as const;

const SYSTEM_CARDS = [
  {
    title: "Structure becomes score",
    copy: "The parser turns syntax, scope, control flow, and complexity into a multi-track arrangement with its own key and tempo.",
    image: "/assets/illustrations/system-structure-score.webp",
  },
  {
    title: "Problems become audible",
    copy: "Deterministic AST analysis and contextual review merge before playback, then semantic failures bend the steady beat into a playful glitch.",
    image: "/assets/illustrations/system-audible-problems.webp",
  },
  {
    title: "Changes become direction",
    copy: "Diff Mode gives additions an ascending voice and removals a darker descent, turning code review into a composition you can export.",
    image: "/assets/illustrations/system-diff-direction.webp",
  },
] as const;

const LISTENING_NOTES = [
  {
    title: "Hear architecture before reading every line.",
    copy: "Dense code accelerates. Repetition locks into rhythm. Functions announce themselves as phrases rather than another metric in a dashboard.",
    source: "Structural listening",
  },
  {
    title: "Stop exactly where the behavior breaks.",
    copy: "Pause the score on the warning, keep the affected line visible, inspect the explanation, and let Codex repair the source before replaying it.",
    source: "Semantic review",
  },
  {
    title: "Take the composition into a real studio.",
    copy: "Export every voice as MIDI and continue in GarageBand, Ableton, Logic, FL Studio, or any production environment that speaks the format.",
    source: "Editable output",
  },
] as const;

const REVEAL_STATEMENT = "Code is not only logic on a screen. It has pace, tension, repetition, resolution, and moments that sound unmistakably wrong.";

const TRACK_LEVELS: Record<TrackKind, number> = {
  melody: 0.15,
  bass: 0.14,
  harmony: 0.095,
  percussion: 0.09,
  ambient: 0.055,
  dissonance: 0.13,
  addition: 0.14,
  deletion: 0.12,
};

/** Geometry of the piano roll, shared by the renderer and the click-to-seek handler. */
function scoreGeometry(canvas: HTMLCanvasElement, composition: MusicComposition, currentTime: number) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const labelWidth = width < 520 ? 48 : 76;
  const rightPadding = 14;
  const topPadding = 14;
  const bottomPadding = 24;
  const plotWidth = Math.max(1, width - labelWidth - rightPadding);
  const plotHeight = Math.max(1, height - topPadding - bottomPadding);
  const followsPlayback = composition.duration > 24;
  const viewDuration = followsPlayback ? Math.min(18, composition.duration) : composition.duration;
  const viewStart = followsPlayback
    ? Math.max(0, Math.min(composition.duration - viewDuration, currentTime - viewDuration * 0.32))
    : 0;
  return {
    width, height, labelWidth, rightPadding, topPadding, bottomPadding,
    plotWidth, plotHeight, viewDuration, viewStart, viewEnd: viewStart + viewDuration,
  };
}

/** The composition time under a pointer event on the score canvas. */
export function timeAtPointer(canvas: HTMLCanvasElement, composition: MusicComposition, currentTime: number, clientX: number) {
  const bounds = canvas.getBoundingClientRect();
  const geometry = scoreGeometry(canvas, composition, currentTime);
  const x = clientX - bounds.left;
  const ratio = (x - geometry.labelWidth) / geometry.plotWidth;
  return Math.max(0, Math.min(composition.duration, geometry.viewStart + ratio * geometry.viewDuration));
}

function drawComposition(canvas: HTMLCanvasElement, composition: MusicComposition, currentTime: number, mixer?: MixerState) {
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!width || !height) return;
  if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
  }

  const context = canvas.getContext("2d");
  if (!context) return;
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.clearRect(0, 0, width, height);

  const {
    labelWidth, rightPadding, topPadding, bottomPadding, plotWidth, plotHeight, viewDuration, viewStart, viewEnd,
  } = scoreGeometry(canvas, composition, currentTime);
  const laneHeight = plotHeight / Math.max(1, composition.tracks.length);
  const timeToX = (time: number) => labelWidth + ((time - viewStart) / viewDuration) * plotWidth;

  context.fillStyle = "#080907";
  context.fillRect(0, 0, width, height);

  // Each function occupies a band of the timeline: the movements of the piece, made visible.
  (composition.sections || []).forEach((section, sectionIndex) => {
    const start = Math.max(section.startTime, viewStart);
    const end = Math.min(section.endTime, viewEnd);
    if (end <= start) return;
    const x = timeToX(start);
    const sectionWidth = Math.max(2, timeToX(end) - x);
    context.fillStyle = sectionIndex % 2 ? "rgba(223,255,63,.045)" : "rgba(110,168,255,.05)";
    context.fillRect(x, topPadding, sectionWidth, plotHeight);
    context.strokeStyle = "rgba(223,255,63,.16)";
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(x, topPadding);
    context.lineTo(x, height - bottomPadding);
    context.stroke();
    if (sectionWidth > 52) {
      context.fillStyle = "rgba(241,240,231,.5)";
      context.font = "8px ui-monospace, SFMono-Regular, Menlo, monospace";
      context.textAlign = "left";
      context.fillText(section.name.slice(0, Math.floor(sectionWidth / 5)).toUpperCase(), x + 5, topPadding + 9);
    }
  });

  for (let grid = 0; grid <= 8; grid += 1) {
    const x = labelWidth + (plotWidth * grid) / 8;
    context.strokeStyle = grid % 2 ? "rgba(241, 240, 231, .055)" : "rgba(223, 255, 63, .09)";
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(x, topPadding);
    context.lineTo(x, height - bottomPadding);
    context.stroke();
  }

  composition.tracks.forEach((track, trackIndex) => {
    const laneTop = topPadding + laneHeight * trackIndex;
    context.fillStyle = trackIndex % 2 ? "rgba(241,240,231,.012)" : "rgba(223,255,63,.022)";
    context.fillRect(labelWidth, laneTop, plotWidth, laneHeight);
    context.strokeStyle = "rgba(241, 240, 231, .08)";
    context.beginPath();
    context.moveTo(labelWidth, laneTop + laneHeight);
    context.lineTo(width - rightPadding, laneTop + laneHeight);
    context.stroke();

    const audible = isTrackAudible(track.kind, mixer);
    context.shadowBlur = 0;
    context.fillStyle = audible ? "rgba(241, 240, 231, .48)" : "rgba(241, 240, 231, .2)";
    context.font = `${width < 520 ? 7 : 9}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    context.textAlign = "right";
    context.fillText(track.name.toUpperCase(), labelWidth - 9, laneTop + laneHeight / 2 + 3);

    track.notes.forEach((note) => {
      const clippedStart = Math.max(note.time, viewStart);
      const clippedEnd = Math.min(note.time + note.duration, viewEnd);
      if (clippedEnd < viewStart || clippedStart > viewEnd || clippedEnd <= clippedStart) return;
      const x = labelWidth + ((clippedStart - viewStart) / viewDuration) * plotWidth;
      const noteWidth = Math.max(3, ((clippedEnd - clippedStart) / viewDuration) * plotWidth);
      const pitchOffset = ((note.midi % 12) / 11 - 0.5) * laneHeight * 0.42;
      const y = laneTop + laneHeight / 2 - pitchOffset - 2;
      const active = currentTime >= note.time && currentTime <= note.time + note.duration;
      const played = note.time < currentTime;
      context.globalAlpha = (active ? 1 : played ? 0.34 : 0.72) * (audible ? 1 : 0.22);
      context.fillStyle = track.color;
      context.shadowColor = track.color;
      context.shadowBlur = active ? 22 : 6;
      context.fillRect(x, y, noteWidth, active ? 7 : 4);
      if (active) {
        context.globalAlpha = 0.2;
        context.fillRect(x - 4, y - 5, noteWidth + 8, 17);
      }
    });
  });

  context.globalAlpha = 1;
  context.shadowBlur = 0;
  const progress = Math.max(0, Math.min(1, (currentTime - viewStart) / viewDuration));
  const playheadX = labelWidth + progress * plotWidth;
  const gradient = context.createLinearGradient(0, topPadding, 0, height - bottomPadding);
  gradient.addColorStop(0, "rgba(255,255,255,0)");
  gradient.addColorStop(0.2, "#f1f0e7");
  gradient.addColorStop(0.8, "#dfff3f");
  gradient.addColorStop(1, "rgba(223,255,63,0)");
  context.strokeStyle = gradient;
  context.lineWidth = 1.5;
  context.beginPath();
  context.moveTo(playheadX, topPadding);
  context.lineTo(playheadX, height - bottomPadding);
  context.stroke();
  context.fillStyle = "rgba(241,240,231,.68)";
  context.font = "9px ui-monospace, SFMono-Regular, Menlo, monospace";
  context.textAlign = "left";
  context.fillText(`${currentTime.toFixed(1)}s / ${composition.duration.toFixed(1)}s`, labelWidth, height - 8);
  if (composition.progression?.length) {
    context.textAlign = "right";
    context.fillStyle = "rgba(223,255,63,.6)";
    context.fillText(composition.progression.join(" · "), width - rightPadding, height - 8);
  }
}

function downloadMidi(composition: MusicComposition) {
  const bytes = createMidiFile(composition);
  const blob = new Blob([bytes], { type: "audio/midi" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `codeconcerto-${composition.style}.mid`;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 500);
}

function findingLines(finding: Finding) {
  const lines = finding.lines?.length ? finding.lines : [finding.line];
  return `${lines.length === 1 ? "line" : "lines"} ${lines.join(", ")}`;
}

export default function CodeConcertoStudio() {
  const initialReview = useMemo(() => analyzeLocally(SAMPLE_BUGGY), []);
  const [mode, setMode] = useState<StudioMode>("compose");
  const [code, setCode] = useState(SAMPLE_BUGGY);
  const [oldCode, setOldCode] = useState(DIFF_BEFORE);
  const [newCode, setNewCode] = useState(DIFF_AFTER);
  const [review, setReview] = useState<ReviewResult>(initialReview);
  const [style, setStyle] = useState<MusicStyle>("classical");
  const [composition, setComposition] = useState<MusicComposition>(() => composeCode(SAMPLE_BUGGY, initialReview, "classical"));
  const [selectedFinding, setSelectedFinding] = useState<string | null>(initialReview.findings[0]?.id || null);
  const [isReviewing, setIsReviewing] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [activeLine, setActiveLine] = useState<number | null>(null);
  const [playbackTime, setPlaybackTime] = useState(0);
  const [status, setStatus] = useState("Ready to perform · choose a style and sonify");
  const [audioEngine, setAudioEngine] = useState<AudioEngineState>("standby");
  const [activeBugCue, setActiveBugCue] = useState<{ line: number; title: string } | null>(null);
  const [activeMapping, setActiveMapping] = useState(0);
  const [activeListeningNote, setActiveListeningNote] = useState(0);
  const [mixer, setMixer] = useState<MixerState>(DEFAULT_MIXER);
  const [showMixer, setShowMixer] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const pageRef = useRef<HTMLElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const lineNumbersRef = useRef<HTMLDivElement | null>(null);
  const highlightRef = useRef<HTMLPreElement | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const activeNodesRef = useRef<AudioScheduledSourceNode[]>([]);
  const audioGraphRef = useRef<AudioNode[]>([]);
  const realisticSessionRef = useRef<RealisticAudioSession | null>(null);
  const playbackRunRef = useRef(0);
  const animationFrameRef = useRef<number | null>(null);
  const playbackAnimationRef = useRef<((timestamp: number) => void) | null>(null);
  const playbackStartedRef = useRef(0);
  const playbackTimeRef = useRef(0);
  const playbackStatusRef = useRef("Performance ready");
  const lastPaintRef = useRef(0);
  const lastBugCueRef = useRef<string | null>(null);
  const sonifyRef = useRef<() => Promise<void>>(async () => {});
  const mixerRef = useRef(mixer);
  const synthMasterRef = useRef<GainNode | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useGSAP(() => {
    const media = gsap.matchMedia();

    media.add("(prefers-reduced-motion: no-preference)", () => {
      gsap.from(".hero-line-inner", {
        yPercent: 110,
        opacity: 0,
        duration: 1.2,
        stagger: 0.12,
        ease: "power4.out",
      });
      gsap.from(".hero-visual", {
        scale: 0.88,
        opacity: 0,
        duration: 1.4,
        delay: 0.25,
        ease: "power3.out",
      });

      const words = gsap.utils.toArray<HTMLElement>(".reveal-word");
      gsap.set(words, { opacity: 0.1 });
      gsap.to(words, {
        opacity: 1,
        stagger: 0.06,
        ease: "none",
        scrollTrigger: {
          trigger: ".manifesto-copy",
          start: "top 82%",
          end: "bottom 46%",
          scrub: true,
        },
      });

      gsap.utils.toArray<HTMLElement>(".stack-card").forEach((card) => {
        gsap.fromTo(card, { y: 90, scale: 0.92, opacity: 0.55 }, {
          y: 0,
          scale: 1,
          opacity: 1,
          ease: "none",
          scrollTrigger: {
            trigger: card,
            start: "top 88%",
            end: "top 36%",
            scrub: 1,
          },
        });
      });
    });

    return () => media.revert();
  }, { scope: pageRef });

  const selected = review.findings.find((finding) => finding.id === selectedFinding) || review.findings[0];
  const lineCount = code.split("\n").length;
  const diffStats = composition.diffStats || { added: 0, deleted: 0, unchanged: 0 };
  const audioEngineLabel: Record<AudioEngineState, string> = {
    standby: "Studio samples load on first play",
    loading: "Loading studio samples",
    sampled: "Sampled studio ensemble",
    fallback: "Synth fallback active",
  };
  const activeTracks = useMemo(() => new Set(composition.events
    .filter((note) => playbackTime >= note.time && playbackTime <= note.time + note.duration)
    .map((note) => note.track)), [composition.events, playbackTime]);

  // The server's AST structure when a review has run; the local scan while you type.
  const structure: ProgramStructure = useMemo(
    () => review.structure || deriveLightStructure(code),
    [code, review.structure],
  );
  const advisories = review.advisories || [];
  const highlighted = useMemo(() => highlightLines(code), [code]);
  const severityByLine = useMemo(() => {
    const map = new Map<number, Finding>();
    const rank = { critical: 0, high: 1, medium: 2, low: 3 } as const;
    for (const finding of review.findings) {
      for (const line of finding.lines?.length ? finding.lines : [finding.line]) {
        const existing = map.get(line);
        if (!existing || rank[finding.severity] < rank[existing.severity]) map.set(line, finding);
      }
    }
    return map;
  }, [review.findings]);
  const activeSection = useMemo(
    () => (composition.sections || []).find((section) =>
      playbackTime >= section.startTime && playbackTime <= section.endTime),
    [composition.sections, playbackTime],
  );

  const paint = useCallback((time = playbackTimeRef.current, target = composition) => {
    if (canvasRef.current) drawComposition(canvasRef.current, target, time, mixerRef.current);
  }, [composition]);

  /**
   * Keep the gutter and the highlighted layer locked to the textarea. Moving the caret can
   * scroll the textarea without a scroll event we can rely on, so callers sync explicitly
   * rather than trusting the handler to fire.
   */
  const syncEditorScroll = useCallback(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    if (lineNumbersRef.current) lineNumbersRef.current.scrollTop = textarea.scrollTop;
    if (highlightRef.current) {
      highlightRef.current.scrollTop = textarea.scrollTop;
      highlightRef.current.scrollLeft = textarea.scrollLeft;
    }
  }, []);

  const stopComposition = useCallback((reset = true) => {
    playbackRunRef.current += 1;
    realisticSessionRef.current?.dispose();
    realisticSessionRef.current = null;
    activeNodesRef.current.forEach((node) => {
      try { node.stop(); } catch { /* A scheduled source may already have ended. */ }
    });
    activeNodesRef.current = [];
    audioGraphRef.current.forEach((node) => {
      try { node.disconnect(); } catch { /* The node may already be disconnected. */ }
    });
    audioGraphRef.current = [];
    if (animationFrameRef.current !== null) cancelAnimationFrame(animationFrameRef.current);
    animationFrameRef.current = null;
    playbackAnimationRef.current = null;
    setIsPlaying(false);
    setIsPaused(false);
    setActiveLine(null);
    setActiveBugCue(null);
    lastBugCueRef.current = null;
    if (reset) {
      playbackTimeRef.current = 0;
      setPlaybackTime(0);
    }
  }, []);

  const ensureAudioContext = useCallback(async () => {
    const context = audioContextRef.current || new AudioContext();
    audioContextRef.current = context;
    if (context.state === "suspended") await context.resume();
    return context;
  }, []);

  const scheduleSynthFallback = useCallback(async (target: MusicComposition, options: PlaybackOptions = {}) => {
    const context = await ensureAudioContext();
    const offset = Math.max(0, Math.min(options.offset || 0, target.duration));
    const desk = options.mixer;

    const startAt = context.currentTime + 0.09;
    const compressor = context.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-18, startAt);
    compressor.knee.setValueAtTime(18, startAt);
    compressor.ratio.setValueAtTime(7, startAt);
    compressor.attack.setValueAtTime(0.004, startAt);
    compressor.release.setValueAtTime(0.18, startAt);
    const master = context.createGain();
    master.gain.setValueAtTime(0.58 * Math.max(0, desk?.master ?? 1), startAt);
    master.connect(compressor);
    compressor.connect(context.destination);
    synthMasterRef.current = master;
    audioGraphRef.current.push(master, compressor);

    const waveforms = MUSIC_STYLES[target.style].waveforms;
    const glitchNotes = target.events.filter((note) => note.track === "dissonance");
    const glitchWindows = [...new Set(glitchNotes.map((note) => note.line))].map((line) => {
      const lineNotes = glitchNotes.filter((note) => note.line === line);
      return {
        start: Math.min(...lineNotes.map((note) => note.time)) - 0.04,
        end: Math.max(...lineNotes.map((note) => note.time + note.duration)) + 0.08,
      };
    });
    // Decided over the whole composition so seeking never rotates the broken-beat pattern.
    const droppedPercussion = new Set<string>();
    let glitchPercussionIndex = 0;
    for (const note of target.events) {
      if (note.track !== "percussion") continue;
      if (glitchWindows.some((window) => note.time >= window.start && note.time <= window.end)) {
        if (glitchPercussionIndex % 3 !== 1) droppedPercussion.add(note.id);
      }
      glitchPercussionIndex += 1;
    }

    target.events.forEach((note) => {
      if (!isTrackAudible(note.track, desk)) return;
      if (droppedPercussion.has(note.id)) return;
      if (note.time + note.duration <= offset) return;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const filter = context.createBiquadFilter();
      const start = startAt + Math.max(0, note.time - offset);
      const duration = Math.max(0.06, note.duration);
      const end = start + duration;
      const peak = TRACK_LEVELS[note.track] * note.velocity;

      oscillator.type = waveforms[note.track];
      const microtonalFrequency = note.frequency * 2 ** ((note.detuneCents || 0) / 1200);
      oscillator.frequency.setValueAtTime(note.effect === "tape-stop" ? microtonalFrequency * 1.28 : microtonalFrequency, start);
      if (note.track === "percussion") {
        oscillator.frequency.exponentialRampToValueAtTime(Math.max(42, note.frequency * 0.45), end);
      }
      if (note.track === "dissonance") {
        oscillator.type = note.effect === "scratch" ? "sawtooth" : "square";
        oscillator.detune.setValueAtTime(-12, start);
        oscillator.detune.setValueAtTime(18, start + duration * 0.34);
        oscillator.detune.setValueAtTime(-7, start + duration * 0.7);
        if (note.effect === "tape-stop") {
          oscillator.frequency.exponentialRampToValueAtTime(Math.max(42, microtonalFrequency * 0.38), end);
        }
      }
      filter.type = note.effect === "scratch" ? "bandpass" : note.track === "dissonance" || note.track === "bass" || note.track === "ambient" || note.track === "deletion" ? "lowpass" : "allpass";
      filter.frequency.setValueAtTime(note.track === "dissonance" ? 3200 : note.track === "ambient" ? 1300 : note.track === "deletion" ? 1900 : 4200, start);
      if (note.effect === "tape-stop") filter.frequency.exponentialRampToValueAtTime(480, end);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.001, peak), start + Math.min(note.track === "ambient" ? 0.14 : 0.035, duration * 0.3));
      gain.gain.setValueAtTime(Math.max(0.001, peak * 0.62), start + duration * 0.58);
      gain.gain.exponentialRampToValueAtTime(0.0001, end);
      oscillator.connect(filter);
      if (note.track === "dissonance") {
        const crusher = context.createWaveShaper();
        crusher.curve = Float32Array.from({ length: 256 }, (_, index) => {
          const sample = (index / 255) * 2 - 1;
          return Math.round(sample * 12) / 12;
        });
        filter.connect(crusher);
        crusher.connect(gain);
        audioGraphRef.current.push(crusher);
      } else {
        filter.connect(gain);
      }
      gain.connect(master);
      audioGraphRef.current.push(filter, gain);
      oscillator.start(start);
      oscillator.stop(end + 0.02);
      activeNodesRef.current.push(oscillator);
    });

    return 90;
  }, [ensureAudioContext]);

  const playComposition = useCallback(async (target: MusicComposition, options: PlaybackOptions = {}) => {
    stopComposition();
    const runId = playbackRunRef.current;
    await ensureAudioContext();
    if (runId !== playbackRunRef.current) return;
    const offset = Math.max(0, Math.min(options.offset || 0, Math.max(0, target.duration - 0.1)));
    const desk = options.mixer || mixerRef.current;
    let startDelayMs = 90;
    let performanceStatus = `Playing ${target.noteCount} notes across ${target.tracks.length} tracks`;

    setIsPlaying(true);
    setIsPaused(false);
    setAudioEngine("loading");
    setStatus("Loading the sampled studio ensemble…");

    try {
      const session = await playRealisticComposition(target, { offset, mixer: desk });
      if (runId !== playbackRunRef.current) {
        session.dispose();
        return;
      }
      realisticSessionRef.current = session;
      startDelayMs = session.startDelayMs;
      setAudioEngine("sampled");
      performanceStatus = `Playing ${target.noteCount} notes with sampled piano, drums and studio effects`;
      setStatus(performanceStatus);
    } catch (error) {
      if (runId !== playbackRunRef.current) return;
      console.warn("Sampled audio unavailable; using the synthesized fallback.", error);
      startDelayMs = await scheduleSynthFallback(target, { offset, mixer: desk });
      if (runId !== playbackRunRef.current) return;
      setAudioEngine("fallback");
      performanceStatus = `Studio samples unavailable · playing ${target.noteCount} notes with the synth fallback`;
      setStatus(performanceStatus);
    }

    playbackTimeRef.current = offset;
    playbackStartedRef.current = performance.now() + startDelayMs - offset * 1000;
    playbackStatusRef.current = performanceStatus;
    lastPaintRef.current = 0;

    const animate = (timestamp: number) => {
      const elapsed = Math.max(offset, (timestamp - playbackStartedRef.current) / 1000);
      const current = Math.min(target.duration, elapsed);
      playbackTimeRef.current = current;
      drawComposition(canvasRef.current as HTMLCanvasElement, target, current, mixerRef.current);
      if (timestamp - lastPaintRef.current > 70) {
        setPlaybackTime(current);
        setActiveLine(activeSourceLineAt(target.events, current));
        const bugNote = target.events.find((note) => note.track === "dissonance" && current >= note.time - 0.035 && current <= note.time + Math.max(note.duration, 1.6));
        const bugCueKey = bugNote ? `${bugNote.line}:${bugNote.label}` : null;
        if (bugCueKey !== lastBugCueRef.current) {
          lastBugCueRef.current = bugCueKey;
          if (bugNote) {
            const bugTitle = bugNote.label.replace(/^BUG (?:GLITCH|TAPE STOP|SCRATCH) · /, "");
            setActiveBugCue({ line: bugNote.line, title: bugTitle });
            setStatus(`Glitch-hop bug cue · line ${bugNote.line}: ${bugTitle}`);
          } else {
            setActiveBugCue(null);
            setStatus(performanceStatus);
          }
        }
        lastPaintRef.current = timestamp;
      }
      if (elapsed < target.duration) {
        animationFrameRef.current = requestAnimationFrame(animate);
      } else {
        setPlaybackTime(target.duration);
        playbackTimeRef.current = target.duration;
        setActiveLine(null);
        setActiveBugCue(null);
        lastBugCueRef.current = null;
        setIsPlaying(false);
        setIsPaused(false);
        setStatus("Performance complete · replay or change the arrangement");
        animationFrameRef.current = null;
        playbackAnimationRef.current = null;
      }
    };
    playbackAnimationRef.current = animate;
    animationFrameRef.current = requestAnimationFrame(animate);
  }, [ensureAudioContext, scheduleSynthFallback, stopComposition]);

  /**
   * Scrubbing restarts the arrangement from a new point rather than moving a transport
   * cursor: both engines schedule against absolute clock time, so re-arming is the honest
   * way to seek. When paused or stopped, we move the playhead without starting audio.
   */
  const seekTo = useCallback(async (seconds: number, options: { play?: boolean } = {}) => {
    const target = Math.max(0, Math.min(composition.duration, seconds));
    if (!isPlaying && !options.play) {
      playbackTimeRef.current = target;
      setPlaybackTime(target);
      setActiveLine(activeSourceLineAt(composition.events, target));
      paint(target);
      setStatus(`Playhead at ${target.toFixed(1)}s · press play to hear from here`);
      return;
    }
    await playComposition(composition, { offset: target });
  }, [composition, isPlaying, paint, playComposition]);

  /** Mute, solo, and level changes re-arm the performance so the desk stays in sync. */
  const applyMixer = useCallback((next: MixerState) => {
    setMixer(next);
    mixerRef.current = next;
    realisticSessionRef.current?.setMasterVolume(next.master);
    if (synthMasterRef.current) synthMasterRef.current.gain.value = 0.58 * Math.max(0, next.master);
    paint();
  }, [paint]);

  const toggleTrack = useCallback((kind: TrackKind, field: "muted" | "solo") => {
    const current = mixerRef.current;
    const list = current[field];
    const next: MixerState = {
      ...current,
      [field]: list.includes(kind) ? list.filter((entry) => entry !== kind) : [...list, kind],
    };
    setMixer(next);
    mixerRef.current = next;
    paint();
    if (isPlaying) void playComposition(composition, { offset: playbackTimeRef.current, mixer: next });
  }, [composition, isPlaying, paint, playComposition]);

  const pauseComposition = useCallback(async () => {
    if (!isPlaying || isPaused || audioEngine === "loading") return;
    if (animationFrameRef.current !== null) cancelAnimationFrame(animationFrameRef.current);
    animationFrameRef.current = null;
    setIsPaused(true);
    await Promise.allSettled([
      realisticSessionRef.current?.pause() || Promise.resolve(),
      audioContextRef.current?.state === "running" ? audioContextRef.current.suspend() : Promise.resolve(),
    ]);
    setStatus(activeBugCue
      ? `Paused at bug · line ${activeBugCue.line}: ${activeBugCue.title}`
      : `Paused at ${playbackTimeRef.current.toFixed(1)}s · inspect the code or resume when ready`);
  }, [activeBugCue, audioEngine, isPaused, isPlaying]);

  const resumeComposition = useCallback(async () => {
    if (!isPlaying || !isPaused) return;
    await Promise.allSettled([
      realisticSessionRef.current?.resume() || Promise.resolve(),
      audioContextRef.current?.state === "suspended" ? audioContextRef.current.resume() : Promise.resolve(),
    ]);
    playbackStartedRef.current = performance.now() - playbackTimeRef.current * 1000;
    lastPaintRef.current = 0;
    setIsPaused(false);
    setStatus(playbackStatusRef.current);
    if (playbackAnimationRef.current) {
      animationFrameRef.current = requestAnimationFrame(playbackAnimationRef.current);
    }
  }, [isPaused, isPlaying]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    paint();
    const observer = new ResizeObserver(() => paint());
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [paint]);

  useEffect(() => {
    if (!isPlaying) paint(playbackTime);
  }, [isPlaying, paint, playbackTime]);

  useEffect(() => {
    if (!isPlaying || mode !== "compose" || activeLine === null) return;
    const textarea = textareaRef.current;
    if (!textarea) return;
    const computedLineHeight = Number.parseFloat(window.getComputedStyle(textarea).lineHeight);
    const lineHeight = Number.isFinite(computedLineHeight) ? computedLineHeight : 22;
    const visibleLines = Math.max(1, Math.floor(textarea.clientHeight / lineHeight));
    const targetTopLine = Math.max(0, activeLine - 1 - Math.floor(visibleLines * 0.4));
    const nextScrollTop = Math.min(textarea.scrollHeight - textarea.clientHeight, targetTopLine * lineHeight);
    textarea.scrollTop = nextScrollTop;
    syncEditorScroll();
  }, [activeLine, isPlaying, mode, syncEditorScroll]);

  useEffect(() => () => stopComposition(), [stopComposition]);

  // Transport shortcuts, ignored while the caret is in an editor so typing still works.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = target?.tagName === "TEXTAREA" || target?.tagName === "INPUT";
      const modifier = event.metaKey || event.ctrlKey;

      if (modifier && event.key === "Enter") {
        event.preventDefault();
        void sonifyRef.current();
        return;
      }
      if (typing || event.altKey || modifier) return;

      if (event.key === " ") {
        event.preventDefault();
        if (!isPlaying) void playComposition(composition, { offset: playbackTimeRef.current });
        else void (isPaused ? resumeComposition() : pauseComposition());
      } else if (event.key.toLowerCase() === "s") {
        stopComposition();
      } else if (event.key.toLowerCase() === "e") {
        downloadMidi(composition);
      } else if (event.key.toLowerCase() === "m") {
        setShowMixer((current) => !current);
      } else if (event.key === "?") {
        setShowShortcuts((current) => !current);
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        void seekTo(playbackTimeRef.current - (event.shiftKey ? 5 : 2));
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        void seekTo(playbackTimeRef.current + (event.shiftKey ? 5 : 2));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [composition, isPaused, isPlaying, pauseComposition, playComposition, resumeComposition, seekTo, stopComposition]);

  const reviewCode = useCallback(async (source: string) => {
    setIsReviewing(true);
    setStatus("Codex is reading semantics and arranging the score…");
    try {
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: source }),
      });
      if (!response.ok) throw new Error("Review failed");
      return (await response.json()) as ReviewResult;
    } catch {
      return analyzeLocally(source);
    } finally {
      setIsReviewing(false);
    }
  }, []);

  const sonify = async () => {
    if (mode === "diff") {
      if (!oldCode.trim() && !newCode.trim()) return;
      await ensureAudioContext();
      stopComposition();
      const nextComposition = composeDiff(oldCode, newCode, style);
      setComposition(nextComposition);
      await playComposition(nextComposition);
      return;
    }
    if (!code.trim()) return;
    await ensureAudioContext();
    stopComposition();
    const nextReview = await reviewCode(code);
    const nextComposition = composeCode(code, nextReview, style);
    setReview(nextReview);
    setSelectedFinding(nextReview.findings[0]?.id || null);
    setComposition(nextComposition);
    await playComposition(nextComposition);
  };

  // Kept in a ref so the global keyboard listener always calls the latest closure.
  useEffect(() => { sonifyRef.current = sonify; });
  useEffect(() => { mixerRef.current = mixer; }, [mixer]);

  const changeStyle = (nextStyle: MusicStyle) => {
    stopComposition();
    setStyle(nextStyle);
    const nextComposition = mode === "diff"
      ? composeDiff(oldCode, newCode, nextStyle)
      : composeCode(code, review, nextStyle);
    setComposition(nextComposition);
    setStatus(`${MUSIC_STYLES[nextStyle].label} arrangement ready`);
  };

  const changeMode = (nextMode: StudioMode) => {
    stopComposition();
    setMode(nextMode);
    const nextComposition = nextMode === "diff"
      ? composeDiff(oldCode, newCode, style)
      : composeCode(code, review, style);
    setComposition(nextComposition);
    setStatus(nextMode === "diff" ? "Diff Mode ready · additions rise, deletions descend" : "Composition Mode ready · every structure becomes an instrument");
  };

  const loadExample = (example: (typeof EXAMPLES)[number]) => {
    stopComposition();
    setMode("compose");
    const nextReview = analyzeLocally(example.code);
    const nextComposition = composeCode(example.code, nextReview, style);
    setCode(example.code);
    setReview(nextReview);
    setComposition(nextComposition);
    setSelectedFinding(nextReview.findings[0]?.id || null);
    setStatus(`${example.label} loaded · ${nextComposition.noteCount} notes ready`);
  };

  const loadDiffExample = () => {
    stopComposition();
    setOldCode(DIFF_BEFORE);
    setNewCode(DIFF_AFTER);
    const nextComposition = composeDiff(DIFF_BEFORE, DIFF_AFTER, style);
    setComposition(nextComposition);
    setStatus(`Calculator upgrade loaded · ${nextComposition.diffStats?.added || 0} additions, ${nextComposition.diffStats?.deleted || 0} deletions`);
  };

  /** Put the caret on a source line and select it, so the eye lands where the ear did. */
  const focusLine = (line: number) => {
    const lines = code.split("\n");
    const start = lines.slice(0, Math.max(0, line - 1)).join("\n").length + (line > 1 ? 1 : 0);
    textareaRef.current?.focus();
    textareaRef.current?.setSelectionRange(start, start + (lines[line - 1]?.length || 0));
    setActiveLine(line);
    requestAnimationFrame(syncEditorScroll);
  };

  const focusFinding = (finding: Finding) => {
    setSelectedFinding(finding.id);
    focusLine(finding.line);
  };

  const loadSourceText = useCallback((source: string, label: string) => {
    stopComposition();
    setMode("compose");
    const nextReview = analyzeLocally(source);
    const nextComposition = composeCode(source, nextReview, style);
    setCode(source);
    setReview(nextReview);
    setComposition(nextComposition);
    setSelectedFinding(nextReview.findings[0]?.id || null);
    setStatus(`${label} loaded · ${nextComposition.noteCount} notes ready · sonify for the full review`);
  }, [stopComposition, style]);

  const loadFile = useCallback(async (file: File | null | undefined) => {
    if (!file) return;
    if (file.size > 400_000) {
      setStatus(`${file.name} is too large · paste the section you want to hear`);
      return;
    }
    try {
      loadSourceText(await file.text(), file.name);
    } catch {
      setStatus(`${file.name} could not be read`);
    }
  }, [loadSourceText]);

  const applyFix = async () => {
    if (!review.patchedCode || review.patchedCode === code) return;
    await ensureAudioContext();
    stopComposition();
    const fixedCode = review.patchedCode;
    setCode(fixedCode);
    const nextReview = await reviewCode(fixedCode);
    const nextComposition = composeCode(fixedCode, nextReview, style);
    setReview(nextReview);
    setComposition(nextComposition);
    setSelectedFinding(nextReview.findings[0]?.id || null);
    await playComposition(nextComposition);
  };

  return (
    <main ref={pageRef} className="concerto-app overflow-x-hidden w-full max-w-full">
      <div className="page-grain" aria-hidden="true" />
      <div className="background-orb orb-lime" aria-hidden="true" />
      <div className="background-orb orb-violet" aria-hidden="true" />

      <header className="app-header">
        <a className="app-brand" href="#top" aria-label="CodeConcerto home">
          <span className="app-brand-mark"><MusicNotes size={17} weight="fill" /></span>
          <span>CodeConcerto</span>
        </a>
        <nav className="app-nav" aria-label="Main navigation"><a href="#studio">Studio</a><a href="#system">System</a><a href="#review">Review</a></nav>
        <div className="header-status" aria-live="polite"><span className={isPlaying && !isPaused ? "status-dot playing" : "status-dot"} /><span>{status}</span></div>
      </header>

      <section className="hero" id="top">
        <div className="hero-copy">
          <h1>
            <span className="hero-line"><span className="hero-line-inner">Every line of code</span></span>
            <span className="hero-line">
              <span className="hero-line-inner">
                can become music<span className="hero-music-mark" aria-hidden="true"><MusicNotes weight="fill" /></span>.
              </span>
            </span>
          </h1>
          <p>CodeConcerto turns program structure into a playable score. Functions rise, loops pulse, branches shift harmony, and verified bugs interrupt the arrangement exactly where the logic breaks.</p>
          <div className="hero-actions">
            <a className="primary-cta" href="#studio">Enter the studio <ArrowDown size={18} weight="bold" /></a>
            <a className="secondary-cta" href="#system">Hear the system <ArrowRight size={18} weight="bold" /></a>
          </div>
        </div>
        <figure className="hero-visual">
          <div className="hero-visual-image" aria-hidden="true" />
          <div className="hero-score-lines" aria-hidden="true">
            {Array.from({ length: 14 }, (_, index) => <i key={index} style={{ "--note": index } as React.CSSProperties} />)}
          </div>
          <figcaption><span>Source in</span><strong>Logic becomes an arrangement</strong><span>Music out</span></figcaption>
        </figure>
      </section>

      <section className="studio-section" id="studio">
        <div className="section-heading">
          <span>Interactive composition studio</span>
          <h2>Paste the logic.<br />Hear the consequence.</h2>
          <p>Compose any source file, compare a Git diff, pause on a warning, resolve the finding with Codex, and export the result as editable music.</p>
        </div>
        <div className="studio-bento" aria-label="CodeConcerto music studio">
      <section className="workbench" aria-label="CodeConcerto music studio">
        <article className="work-card source-work-card bento-source">
          <div className="work-card-header">
            <div><span className="section-icon">{mode === "diff" ? <GitDiff size={18} /> : <Code size={18} />}</span><div><h3>{mode === "diff" ? "Git diff" : "Code input"}</h3><p>{mode === "diff" ? "Compare before and after as a musical code review" : "Paste code or start with an example"}</p></div></div>
            <span className="language-tag">{composition.language}</span>
          </div>

          <div className="mode-switch" aria-label="Sonification mode">
            <button className={mode === "compose" ? "active" : ""} onClick={() => changeMode("compose")}><Code size={15} /> Compose</button>
            <button className={mode === "diff" ? "active" : ""} onClick={() => changeMode("diff")}><GitDiff size={15} /> Diff Mode <small>New</small></button>
          </div>

          {mode === "compose" ? (
            <div
              className={`code-editor-frame ${isDraggingFile ? "dropping" : ""}`}
              onDragOver={(event) => { event.preventDefault(); setIsDraggingFile(true); }}
              onDragLeave={() => setIsDraggingFile(false)}
              onDrop={(event) => {
                event.preventDefault();
                setIsDraggingFile(false);
                void loadFile(event.dataTransfer.files?.[0]);
              }}
            >
              <div className="editor-toolbar">
                <span className="window-dot red" /><span className="window-dot yellow" /><span className="window-dot green" />
                <span>composition.{composition.language === "Python" ? "py" : "ts"}</span>
                <button
                  className="editor-upload"
                  onClick={() => fileInputRef.current?.click()}
                  title="Open a source file (or drop one here)"
                ><UploadSimple size={13} /> Open file</button>
                <strong>{activeLine ? `LINE ${activeLine}` : "READY"}{activeSection ? ` · ${activeSection.name}` : ""}</strong>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".js,.jsx,.ts,.tsx,.mjs,.cjs,.py,.go,.rs,.java,.txt"
                hidden
                onChange={(event) => {
                  void loadFile(event.target.files?.[0]);
                  event.target.value = "";
                }}
              />
              <div className="code-editor-grid">
                <div className="editor-line-numbers" ref={lineNumbersRef}>
                  {Array.from({ length: lineCount }, (_, index) => {
                    const number = index + 1;
                    const marker = severityByLine.get(number);
                    return (
                      <span key={number} className={activeLine === number ? "active" : ""}>
                        {marker ? (
                          <button
                            className={`gutter-marker ${marker.severity}`}
                            title={`${marker.severity} · ${marker.title}`}
                            aria-label={`Line ${number}: ${marker.title}`}
                            onClick={() => focusFinding(marker)}
                          />
                        ) : null}
                        {number}
                      </span>
                    );
                  })}
                </div>
                <div className="code-editor-surface">
                  <pre className="code-highlight" ref={highlightRef} aria-hidden="true">
                    {highlighted.map((line, index) => (
                      <code
                        key={index}
                        className={`${activeLine === index + 1 ? "is-active" : ""} ${severityByLine.has(index + 1) ? `has-finding ${severityByLine.get(index + 1)?.severity}` : ""}`}
                        dangerouslySetInnerHTML={{ __html: line || "&nbsp;" }}
                      />
                    ))}
                  </pre>
                  <textarea
                    ref={textareaRef}
                    value={code}
                    wrap="off"
                    onChange={(event) => {
                      setCode(event.target.value);
                      setStatus("Code changed · ready to compose a new score");
                    }}
                    onScroll={syncEditorScroll}
                    aria-label="Source code to sonify"
                    spellCheck={false}
                  />
                </div>
              </div>
            </div>
          ) : (
            <div className="diff-editor-frame">
              <label className="diff-pane before-pane">
                <span><strong>Before</strong><small>{oldCode.split("\n").length} lines</small></span>
                <textarea value={oldCode} onChange={(event) => { setOldCode(event.target.value); setStatus("Diff changed · ready to sonify the code review"); }} aria-label="Code before changes" spellCheck={false} />
              </label>
              <label className="diff-pane after-pane">
                <span><strong>After</strong><small>{newCode.split("\n").length} lines</small></span>
                <textarea value={newCode} onChange={(event) => { setNewCode(event.target.value); setStatus("Diff changed · ready to sonify the code review"); }} aria-label="Code after changes" spellCheck={false} />
              </label>
            </div>
          )}

          {mode === "compose" ? (
            <div className="example-picker" aria-label="Example code">
              {EXAMPLES.map((example) => <button key={example.id} onClick={() => loadExample(example)}><span>{example.label}</span><small>{example.language}</small></button>)}
            </div>
          ) : (
            <div className="diff-legend">
              <span className="added"><i />{diffStats.added} added lines · bright ascending voice</span>
              <span className="deleted"><i />{diffStats.deleted} deleted lines · dark descending voice</span>
              <button onClick={loadDiffExample}>Reset calculator demo</button>
            </div>
          )}

          <div className="music-controls">
            <label className="style-picker">
              <span>Music style</span>
              <select value={style} onChange={(event) => changeStyle(event.target.value as MusicStyle)} aria-label="Music style">
                {Object.entries(MUSIC_STYLES).map(([value, preset]) => <option key={value} value={value}>{preset.icon} {preset.label}</option>)}
              </select>
            </label>
            <button className="sonify-button" onClick={() => void sonify()} disabled={isReviewing || (mode === "compose" ? !code.trim() : !oldCode.trim() && !newCode.trim())}>
              {isReviewing ? <Sparkle size={17} weight="fill" /> : mode === "diff" ? <GitDiff size={17} /> : <MusicNotes size={17} weight="fill" />}{isReviewing ? "Composing…" : mode === "diff" ? "Sonify diff" : "Sonify code"}
            </button>
            {isPlaying && <button className={`pause-button ${isPaused ? "paused" : ""}`} onClick={() => void (isPaused ? resumeComposition() : pauseComposition())} disabled={audioEngine === "loading"}>{isPaused ? <Play size={16} weight="fill" /> : <Pause size={16} weight="fill" />} {isPaused ? "Resume" : "Pause"}</button>}
            {isPlaying && <button className="stop-button" onClick={() => stopComposition()}><Stop size={15} weight="fill" /> Stop</button>}
            <button className="utility-button" onClick={() => downloadMidi(composition)}><DownloadSimple size={16} /> Export MIDI</button>
            <button
              className={`utility-button ${showMixer ? "is-open" : ""}`}
              onClick={() => setShowMixer((current) => !current)}
              aria-expanded={showMixer}
            ><SlidersHorizontal size={16} /> Mixer</button>
          </div>

          <label className="transport-scrubber">
            <span className="sr-only">Playback position</span>
            <input
              type="range"
              min={0}
              max={Math.max(0.1, composition.duration)}
              step={0.05}
              value={Math.min(playbackTime, composition.duration)}
              onChange={(event) => void seekTo(Number(event.target.value))}
              aria-label={`Playback position, ${playbackTime.toFixed(1)} of ${composition.duration.toFixed(1)} seconds`}
              style={{ "--progress": `${Math.min(100, (playbackTime / Math.max(0.1, composition.duration)) * 100)}%` } as React.CSSProperties}
            />
            <small>{playbackTime.toFixed(1)}s / {composition.duration.toFixed(1)}s</small>
          </label>

          {showMixer && (
            <div className="mixer-panel" aria-label="Track mixer">
              <div className="mixer-master">
                <span>Master</span>
                <input
                  type="range"
                  min={0}
                  max={1.4}
                  step={0.02}
                  value={mixer.master}
                  onChange={(event) => applyMixer({ ...mixer, master: Number(event.target.value) })}
                  aria-label="Master volume"
                />
                <strong>{Math.round(mixer.master * 100)}%</strong>
                {(mixer.muted.length > 0 || mixer.solo.length > 0) && (
                  <button onClick={() => { const reset = { ...mixer, muted: [], solo: [] }; setMixer(reset); mixerRef.current = reset; paint(); if (isPlaying) void playComposition(composition, { offset: playbackTimeRef.current, mixer: reset }); }}>Reset lanes</button>
                )}
              </div>
              <div className="mixer-tracks">
                {composition.tracks.map((track) => {
                  const audible = isTrackAudible(track.kind, mixer);
                  return (
                    <div className={`mixer-track ${audible ? "" : "silenced"}`} key={track.kind}>
                      <span className="track-swatch" style={{ background: track.color }} />
                      <strong>{track.name}</strong>
                      <button
                        className={mixer.muted.includes(track.kind) ? "active" : ""}
                        onClick={() => toggleTrack(track.kind, "muted")}
                        title={`Mute ${track.name}`}
                        aria-pressed={mixer.muted.includes(track.kind)}
                      >{mixer.muted.includes(track.kind) ? <SpeakerSimpleSlash size={13} /> : <SpeakerSimpleHigh size={13} />}</button>
                      <button
                        className={mixer.solo.includes(track.kind) ? "active solo" : "solo"}
                        onClick={() => toggleTrack(track.kind, "solo")}
                        title={`Solo ${track.name}`}
                        aria-pressed={mixer.solo.includes(track.kind)}
                      ><Headphones size={13} /></button>
                    </div>
                  );
                })}
              </div>
              <p className="mixer-note">Muting or soloing a lane re-arms the performance from the current playhead.</p>
            </div>
          )}
          <p className="arrangement-note"><span><strong>{composition.language}</strong> selects the <strong>{composition.key} {composition.scale.split(" +")[0]}</strong> key · complexity <strong>{composition.complexity}/100</strong> drives <strong>{composition.tempo} BPM</strong> · {MUSIC_STYLES[style].label} shapes the instruments</span><span className={`audio-engine-badge ${audioEngine}`}><i />{audioEngineLabel[audioEngine]}</span></p>
        </article>

        <article className="work-card visualization-card bento-score">
          <div className="work-card-header">
            <div><span className="section-icon"><Waveform size={18} /></span><div><h3>Live score</h3><p>{composition.title}</p></div></div>
            <button
              className={`round-play-button ${isPaused ? "paused" : ""}`}
              onClick={isPlaying ? () => void (isPaused ? resumeComposition() : pauseComposition()) : () => void playComposition(composition)}
              aria-label={isPaused ? "Resume composition" : isPlaying ? "Pause composition" : "Play composition"}
              disabled={audioEngine === "loading"}
            >{isPaused ? <Play size={16} weight="fill" /> : isPlaying ? <Pause size={16} weight="fill" /> : <Play size={16} weight="fill" />}</button>
          </div>
          <div className="visualizer-frame">
            <canvas
              ref={canvasRef}
              aria-label="Animated piano-roll visualization of every generated note. Click to move the playhead."
              role="slider"
              tabIndex={0}
              aria-valuemin={0}
              aria-valuemax={Math.round(composition.duration)}
              aria-valuenow={Math.round(playbackTime)}
              onClick={(event) => {
                const canvas = canvasRef.current;
                if (!canvas) return;
                void seekTo(timeAtPointer(canvas, composition, playbackTimeRef.current, event.clientX));
              }}
              onKeyDown={(event) => {
                if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
                event.preventDefault();
                void seekTo(playbackTimeRef.current + (event.key === "ArrowRight" ? 1 : -1));
              }}
            />
          </div>
          {activeBugCue && (
            <div className="bug-cue-banner" role="alert" aria-live="assertive">
              <span className="bug-cue-icon"><Warning size={17} weight="fill" /></span>
              <div><strong>{isPaused ? "Paused at detected bug" : "Glitch-hop bug cue"}</strong><small>Line {activeBugCue.line} · {activeBugCue.title}</small></div>
              <button className="bug-cue-pause" onClick={() => void (isPaused ? resumeComposition() : pauseComposition())}>{isPaused ? <Play size={14} weight="fill" /> : <Pause size={14} weight="fill" />}{isPaused ? "Resume music" : "Pause & inspect"}</button>
            </div>
          )}

          <div className="composition-stats" aria-label="Composition statistics">
            <div><strong>{composition.tempo}</strong><span>BPM</span></div>
            <div><strong>{composition.key} {composition.scale.split(" +")[0]}</strong><span>Key</span></div>
            <div><strong>{composition.complexity}<small>/100</small></strong><span>Complexity</span></div>
            <div><strong>{composition.noteCount}</strong><span>Notes</span></div>
            <div><strong>{composition.duration.toFixed(1)}<small>s</small></strong><span>Duration</span></div>
            <div><strong>{composition.tracks.length}</strong><span>Tracks</span></div>
          </div>

          <div className="track-list" aria-label="Composition tracks">
            {composition.tracks.map((track) => (
              <div className={`track-row ${activeTracks.has(track.kind) ? "active" : ""} ${isTrackAudible(track.kind, mixer) ? "" : "silenced"}`} key={track.kind}>
                <span className="track-swatch" style={{ background: track.color, boxShadow: activeTracks.has(track.kind) ? `0 0 14px ${track.color}` : "none" }} />
                <div><strong>{track.name}</strong><small>{track.detail}</small></div>
                <span className="track-count">{track.notes.length} notes</span>
                <span className="track-meter"><i style={{ width: `${Math.max(8, (track.notes.length / Math.max(1, composition.noteCount)) * 180)}%`, background: track.color }} /></span>
              </div>
            ))}
          </div>
        </article>

        {mode === "compose" && (
          <article className="work-card structure-card bento-structure">
            <div className="work-card-header">
              <div>
                <span className="section-icon"><TreeStructure size={18} /></span>
                <div><h3>Program structure</h3><p>{structure.origin === "ast" ? "Parsed from the syntax tree" : "Fast local scan · sonify for the full parse"}</p></div>
              </div>
              <span className={`maintainability-pill ${maintainabilityBand(structure.maintainability)}`}>
                {structure.maintainability}<small>/100</small> maintainability
              </span>
            </div>

            <div className="structure-stats">
              <div><strong>{structure.functions.length}</strong><span>Functions</span></div>
              <div><strong>{structure.cyclomatic}</strong><span>Cyclomatic</span></div>
              <div><strong>{structure.maxDepth}</strong><span>Max depth</span></div>
              <div><strong>{structure.codeLines}</strong><span>Code lines</span></div>
              <div><strong>{structure.classes.length}</strong><span>Classes</span></div>
              <div><strong>{composition.progression?.join(" ") || "—"}</strong><span>Progression</span></div>
            </div>

            {structure.functions.length > 0 ? (
              <ul className="structure-functions">
                {structure.functions.slice(0, 8).map((unit) => {
                  const section = (composition.sections || []).find((entry) => entry.name === unit.name);
                  const isActive = activeSection?.name === unit.name;
                  return (
                    <li key={unit.id}>
                      <button
                        className={isActive ? "active" : ""}
                        onClick={() => (section ? void seekTo(section.startTime) : focusLine(unit.startLine))}
                        title={section ? `Jump to ${unit.name}'s theme at ${section.startTime.toFixed(1)}s` : `Jump to line ${unit.startLine}`}
                      >
                        <span className="structure-name">
                          {unit.name}
                          {unit.recursive && <em title="Recursive: the theme returns an octave up">recursive</em>}
                          {unit.isAsync && <em className="async">async</em>}
                        </span>
                        <span className="structure-meta">
                          L{unit.startLine}–{unit.endLine} · {unit.calls.length} {unit.calls.length === 1 ? "call" : "calls"}
                        </span>
                        <span className={`structure-complexity ${unit.cyclomatic > 10 ? "hot" : ""}`}>cx {unit.cyclomatic}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="structure-empty">No named functions found — the score falls back to line-by-line phrasing.</p>
            )}

            {advisories.length > 0 && (
              <div className="advisory-list">
                <span>Code health · not sonified</span>
                <ul>
                  {advisories.slice(0, 4).map((advisory) => (
                    <li key={advisory.id}>
                      <button onClick={() => focusLine(advisory.line)}>
                        <strong>{advisory.title}</strong>
                        <small>line {advisory.line} · {advisory.category}</small>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </article>
        )}
      </section>

      {mode === "diff" ? (
        <section className="semantic-review diff-review bento-review" id="review">
          <div className="review-heading">
            <span className="ai-orb"><GitDiff size={19} /></span>
            <div><span>Musical code review</span><h3>Hear the evolution of your code</h3></div>
            <span className="risk-pill diff">Diff Mode · {diffStats.added + diffStats.deleted} changed lines</span>
          </div>
          <div className="review-body">
            <div className="review-copy diff-totals">
              <p>The before and after versions are aligned line-by-line using a real longest-common-subsequence diff.</p>
              <div><strong className="added-count">+{diffStats.added}</strong><span>Added</span><strong className="deleted-count">-{diffStats.deleted}</strong><span>Deleted</span></div>
            </div>
            <div className="musical-explanation"><span>What the score means</span><p>{composition.interpretation}</p><strong>New behavior rises. Removed behavior falls.</strong></div>
            <div className="review-action">
              <span>Editable music</span>
              <p>Replay the code review or export every voice as a multi-track MIDI file for GarageBand, Ableton, FL Studio, or Logic.</p>
              <button onClick={() => void playComposition(composition)}><Play size={15} weight="fill" /> Replay diff composition</button>
            </div>
          </div>
        </section>
      ) : (
        <section className={`semantic-review bento-review ${selected ? "has-risk" : "is-clean"}`} id="review">
          <div className="review-heading">
            <span className="ai-orb">{selected ? <Bug size={19} /> : <CheckCircle size={19} />}</span>
            <div><span>Code Review and Fix</span><h3>{selected ? selected.title : "Harmony restored"}</h3></div>
            <span className={`risk-pill ${selected?.severity || "clean"}`}>{selected ? `${selected.severity} risk · ${findingLines(selected)}` : "No semantic breaks"}</span>
          </div>
          <div className="review-body">
            <div className="review-copy">
              <p>{selected ? selected.explanation : "The program’s semantic intent and its musical structure now resolve together. Every generated track remains audible without a glitch layer."}</p>
              {selected && <div className="finding-tabs">{review.findings.map((finding) => <button key={finding.id} className={selected.id === finding.id ? "active" : ""} onClick={() => focusFinding(finding)}>{findingLines(finding)} · {finding.title}</button>)}</div>}
            </div>
            <div className="musical-explanation"><span>What the score means</span><p>{composition.interpretation}</p>{selected && <><div className="bug-listen-guide"><span>Listen for the bug</span><strong>Playful off-beat glitch-hop stumble</strong><small>Pause when the groove breaks at {findingLines(selected)} to inspect the error, apply the suggested fix, and sonify again.</small></div><strong>{selected.musicalCue}</strong></>}</div>
            <div className="review-action">
              <span>{selected ? "Suggested resolution" : "Resolution"}</span>
              <p>{selected ? selected.suggestion : "The glitch track has disappeared; replay the full arrangement to hear the stable version."}</p>
              {selected ? (
                review.patchedCode !== code
                  ? <button onClick={() => void applyFix()} disabled={isReviewing}><Sparkle size={15} weight="fill" /> Resolve with Codex & hear the fix</button>
                  : <button onClick={() => focusFinding(selected)}><ArrowRight size={15} /> Jump to affected source</button>
              ) : (
                <button onClick={() => void playComposition(composition)}><Play size={15} weight="fill" /> Replay resolved composition</button>
              )}
            </div>
          </div>
        </section>
      )}

        </div>
      </section>

      <section className="manifesto-section" aria-label="CodeConcerto principle">
        <p className="manifesto-copy">
          {REVEAL_STATEMENT.split(" ").map((word, index) => <span className="reveal-word" key={`${word}-${index}`}>{word}{" "}</span>)}
        </p>
      </section>

      <section className="system-section" id="system">
        <div className="section-heading system-heading">
          <span>How the system listens</span>
          <h2>From source tree<br />to full arrangement.</h2>
          <p>CodeConcerto combines structural analysis, semantic review, musical mapping, and a production-minded playback engine in one repeatable flow.</p>
        </div>
        <div className="stack-cards">
          {SYSTEM_CARDS.map((card, index) => (
            <article className="stack-card" key={card.title} style={{ top: `${96 + index * 28}px` }}>
              <div className="stack-card-image" style={{ backgroundImage: `linear-gradient(90deg, rgba(5,5,4,.98) 0%, rgba(5,5,4,.78) 46%, rgba(5,5,4,.12) 100%), url(${card.image})` }} />
              <span>0{index + 1}</span>
              <div><h3>{card.title}</h3><p>{card.copy}</p></div>
              <ArrowRight size={28} weight="light" />
            </article>
          ))}
        </div>
      </section>

      <section className="mapping-section">
        <div className="section-heading compact-heading">
          <span>Code-to-score voices</span>
          <h2>One program.<br />Four musical voices.</h2>
        </div>
        <div className="mapping-accordions">
          {CODE_MAPPINGS.map((mapping, index) => (
            <button
              key={mapping.title}
              className={activeMapping === index ? "mapping-panel active" : "mapping-panel"}
              style={{ backgroundImage: `linear-gradient(180deg, rgba(6,6,5,.08), rgba(6,6,5,.92)), url(${mapping.image})` }}
              onMouseEnter={() => setActiveMapping(index)}
              onFocus={() => setActiveMapping(index)}
              onClick={() => setActiveMapping(index)}
              aria-expanded={activeMapping === index}
            >
              <span className="mapping-index">0{index + 1}</span>
              <div><span>{mapping.role}</span><h3>{mapping.title}</h3><p>{mapping.detail}</p></div>
            </button>
          ))}
        </div>
      </section>

      <section className="listening-section">
        <div className="listening-header">
          <span>Listening notes</span>
          <div>
            <button aria-label="Previous listening note" onClick={() => setActiveListeningNote((current) => (current - 1 + LISTENING_NOTES.length) % LISTENING_NOTES.length)}><CaretLeft size={20} /></button>
            <button aria-label="Next listening note" onClick={() => setActiveListeningNote((current) => (current + 1) % LISTENING_NOTES.length)}><CaretRight size={20} /></button>
          </div>
        </div>
        <article className="listening-card" key={activeListeningNote}>
          <SlidersHorizontal size={30} weight="light" />
          <blockquote>{LISTENING_NOTES[activeListeningNote].title}</blockquote>
          <p>{LISTENING_NOTES[activeListeningNote].copy}</p>
          <span>{LISTENING_NOTES[activeListeningNote].source} · 0{activeListeningNote + 1}/0{LISTENING_NOTES.length}</span>
        </article>
      </section>

      <section className="finale-section">
        <MusicNotes size={48} weight="fill" />
        <h2>Do not just read the code.<br />Conduct it.</h2>
        <p>Paste a real program, choose its character, and listen for the moment the logic stops resolving.</p>
        <a href="#studio">Open the composition studio <ArrowRight size={18} weight="bold" /></a>
      </section>

      <footer className="app-footer">
        <a className="app-brand footer-brand" href="#top"><span className="app-brand-mark"><MusicNotes size={16} weight="fill" /></span><span>CodeConcerto</span></a>
        <span>Compose · Diff · MIDI · five MCP tools</span>
        <button className="shortcut-toggle" onClick={() => setShowShortcuts((current) => !current)} aria-expanded={showShortcuts}>
          <Keyboard size={15} /> Shortcuts
        </button>
        <span>Code is not just logic. It&apos;s music.</span>
      </footer>

      {showShortcuts && (
        <div className="shortcut-sheet" role="dialog" aria-label="Keyboard shortcuts">
          <div>
            <h4>Keyboard</h4>
            <button onClick={() => setShowShortcuts(false)} aria-label="Close shortcuts">×</button>
          </div>
          <dl>
            <dt>Space</dt><dd>Play, pause, resume</dd>
            <dt>⌘ / Ctrl + Enter</dt><dd>Sonify the current source</dd>
            <dt>S</dt><dd>Stop</dd>
            <dt>← / →</dt><dd>Scrub 2s (hold Shift for 5s)</dd>
            <dt>E</dt><dd>Export MIDI</dd>
            <dt>M</dt><dd>Toggle the mixer</dd>
            <dt>?</dt><dd>Show this sheet</dd>
          </dl>
        </div>
      )}
    </main>
  );
}
