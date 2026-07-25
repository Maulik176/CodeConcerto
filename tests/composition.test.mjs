/**
 * Composition tests: the musical contract between the analyzer and the score.
 * Build-independent, so they run under `npm run test:unit`.
 */

import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_MIXER,
  composeCode,
  composeDiff,
  createMidiFile,
  isTrackAudible,
  motifFor,
} from "../app/lib/music.ts";
import { augmentReviewWithStaticAnalysis } from "../app/lib/static-analysis.ts";
import { SAMPLE_BUGGY, analyzeLocally } from "../app/lib/concerto.ts";

const CALL_GRAPH_SOURCE = `function inner(value) {
  return value * 2;
}

function outer(value) {
  const doubled = inner(value);
  return doubled + inner(value);
}

function loopy(n) {
  if (n <= 0) return 0;
  return loopy(n - 1);
}`;

const review = (source) => augmentReviewWithStaticAnalysis(analyzeLocally(source), source);

test("gives every function its own motif and reuses it at call sites", () => {
  const composition = composeCode(CALL_GRAPH_SOURCE, review(CALL_GRAPH_SOURCE), "classical");
  const labels = composition.events.map((note) => note.label);

  assert.ok(labels.includes("Theme · inner"), "each function states its theme where it is declared");
  assert.ok(labels.includes("Theme · outer"));
  assert.ok(labels.includes("Call · inner"), "a call quotes the callee's theme");
  assert.ok(labels.includes("Recursive call · loopy"), "self-calls are marked as recursion");
  assert.ok(!labels.includes("Call · loopy"), "a self-call is recursion, not an ordinary quote");
});

test("motifs are stable for a name and different across names", () => {
  assert.deepEqual(motifFor("checkout", 7), motifFor("checkout", 7), "the same function always sounds like itself");
  assert.notDeepEqual(motifFor("checkout", 7), motifFor("refund", 7));
  for (const scaleSize of [5, 6, 7]) {
    for (const name of ["a", "processOrder", "Calculator.divide", ""]) {
      const motif = motifFor(name, scaleSize);
      assert.equal(motif.length, 4);
      assert.ok(
        motif.every((degree) => Number.isInteger(degree) && degree >= 0 && degree < scaleSize),
        `“${name}” must map into the scale, not outside it`,
      );
    }
  }
});

test("never emits a note the synth cannot play", () => {
  for (const style of ["classical", "electronic", "ambient", "jazz", "rock"]) {
    const composition = composeCode(CALL_GRAPH_SOURCE, review(CALL_GRAPH_SOURCE), style);
    for (const note of composition.events) {
      assert.ok(Number.isFinite(note.midi) && note.midi >= 24 && note.midi <= 96, `${style}: midi ${note.midi}`);
      assert.ok(Number.isFinite(note.frequency) && note.frequency > 0);
      assert.ok(Number.isFinite(note.time) && note.time >= 0);
      assert.ok(Number.isFinite(note.duration) && note.duration > 0);
      assert.ok(note.velocity > 0 && note.velocity <= 1);
    }
  }
});

test("reports the chord progression of the mode it is written in", () => {
  const major = composeCode(CALL_GRAPH_SOURCE, review(CALL_GRAPH_SOURCE), "classical");
  const minor = composeCode(CALL_GRAPH_SOURCE, review(CALL_GRAPH_SOURCE), "electronic");

  assert.deepEqual(major.progression, ["I", "V", "vi", "IV"]);
  assert.deepEqual(minor.progression, ["i", "VI", "III", "VII"]);
  assert.match(major.interpretation, /I – V – vi – IV/);
});

test("maps sections onto both the source and the timeline", () => {
  const composition = composeCode(CALL_GRAPH_SOURCE, review(CALL_GRAPH_SOURCE), "classical");
  const names = composition.sections.map((section) => section.name);

  assert.deepEqual(names, ["inner", "outer", "loopy"], "sections run in source order");
  for (const section of composition.sections) {
    assert.ok(section.endTime > section.startTime, `${section.name} must occupy real time`);
    assert.ok(section.endTime <= composition.duration + 0.001);
    assert.equal(section.motif.length, 4);
  }
  assert.equal(composition.sections.find((section) => section.name === "loopy").recursive, true);
});

test("harmony and bass follow the progression rather than restating one chord", () => {
  const composition = composeCode(CALL_GRAPH_SOURCE, review(CALL_GRAPH_SOURCE), "classical");
  const bassPitches = new Set(composition.events.filter((note) => note.track === "bass").map((note) => note.midi));
  assert.ok(bassPitches.size > 1, "a bass line that never moves is not following a progression");
});

test("the sonified glitch cue is unchanged by the new arrangement", () => {
  const source = SAMPLE_BUGGY;
  const composition = composeCode(source, analyzeLocally(source), "classical");
  const glitch = composition.events.filter((note) => note.track === "dissonance");

  assert.ok(glitch.length >= 10);
  assert.ok(glitch.every((note) => note.midi <= 76), "the cue stays out of the emergency-alarm register");
  assert.deepEqual(new Set(glitch.map((note) => note.effect)), new Set(["glitch", "tape-stop", "scratch"]));
  assert.deepEqual([...new Set(glitch.map((note) => note.line))], [11], "the cue lands on the offending line");
});

test("mute and solo behave the way a mixing desk does", () => {
  assert.equal(isTrackAudible("melody", DEFAULT_MIXER), true);
  assert.equal(isTrackAudible("melody", { master: 1, muted: ["melody"], solo: [] }), false);
  assert.equal(isTrackAudible("melody", { master: 1, muted: [], solo: ["bass"] }), false);
  assert.equal(isTrackAudible("bass", { master: 1, muted: [], solo: ["bass"] }), true);
  assert.equal(
    isTrackAudible("bass", { master: 1, muted: ["bass"], solo: ["bass"] }),
    true,
    "solo overrides mute, as on any desk",
  );
  assert.equal(isTrackAudible("melody", undefined), true);
});

test("exports a structurally valid multi-track MIDI file", () => {
  const composition = composeCode(CALL_GRAPH_SOURCE, review(CALL_GRAPH_SOURCE), "jazz");
  const bytes = createMidiFile(composition);
  const buffer = Buffer.from(bytes);

  assert.equal(buffer.toString("ascii", 0, 4), "MThd");
  assert.equal(buffer.readUInt32BE(4), 6, "the header chunk is six bytes");
  assert.equal(buffer.readUInt16BE(8), 1, "format 1: one tempo track plus parallel music tracks");
  assert.equal(buffer.readUInt16BE(10), composition.tracks.length + 1);
  assert.equal(buffer.readUInt16BE(12), 480, "480 ticks per beat");

  const trackChunks = buffer.toString("binary").split("MTrk").length - 1;
  assert.equal(trackChunks, composition.tracks.length + 1);
});

test("diff mode still separates additions from deletions", () => {
  const composition = composeDiff("function a() {}", "function a() {}\nfunction b() {}", "rock");
  assert.equal(composition.diffStats.added, 1);
  assert.equal(composition.diffStats.deleted, 0);
  assert.ok(composition.events.some((note) => note.track === "addition"));
});

test("composes an empty and a single-line program without failing", () => {
  for (const source of ["", "\n\n", "x", "// only a comment"]) {
    const composition = composeCode(source, analyzeLocally(source), "ambient");
    assert.ok(composition.duration > 0, `“${source}” should still produce a playable duration`);
    assert.ok(Number.isFinite(composition.tempo));
  }
});
