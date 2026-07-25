import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import test from "node:test";
import { MUSIC_STYLES, activeSourceLineAt, analyzeCodeProfile, composeCode } from "../app/lib/music.ts";
import { SAMPLE_BUGGY, analyzeLocally } from "../app/lib/concerto.ts";
import { humanizeNote } from "../app/lib/realistic-audio.ts";
import { analyzeJavaScriptScopes, augmentReviewWithStaticAnalysis } from "../app/lib/static-analysis.ts";

const workerUrl = new URL("../dist/server/index.js", import.meta.url);
workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
const { default: worker } = await import(workerUrl.href);

const illustrationAssets = [
  { path: "/assets/illustrations/system-structure-score.webp", width: 1600, height: 1000 },
  { path: "/assets/illustrations/system-audible-problems.webp", width: 1600, height: 1000 },
  { path: "/assets/illustrations/system-diff-direction.webp", width: 1600, height: 1000 },
  { path: "/assets/illustrations/voice-functions.webp", width: 1200, height: 900 },
  { path: "/assets/illustrations/voice-loops.webp", width: 1200, height: 900 },
  { path: "/assets/illustrations/voice-branches.webp", width: 1200, height: 900 },
  { path: "/assets/illustrations/voice-bugs.webp", width: 1200, height: 900 },
];

const runtime = {
  ASSETS: {
    fetch: async () => new Response("Not found", { status: 404 }),
  },
};

const executionContext = {
  waitUntil() {},
  passThroughOnException() {},
};

test("server-renders the CodeConcerto studio", async () => {
  const response = await worker.fetch(
    new Request("http://localhost/", {
      headers: { accept: "text/html" },
    }),
    runtime,
    executionContext,
  );

  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  assert.match(html, /<title>CodeConcerto/);
  assert.match(html, /Music style/);
  assert.match(html, /Diff Mode/);
  assert.match(html, /Every line of code/);
  assert.match(html, /Sonify code/);
  assert.match(html, /Export MIDI/);
  assert.match(html, /Live score/);
  assert.match(html, /Studio samples load on first play/);
  assert.match(html, /Playful off-beat glitch-hop stumble/);
  assert.match(html, /Pause when the groove breaks/);
  assert.match(html, /Code Review and Fix/);
  assert.match(html, /Payment promise used before resolution/);
  assert.match(html, /five MCP tools/i);
  for (const asset of illustrationAssets) {
    assert.ok(html.includes(asset.path), `rendered HTML should reference ${asset.path}`);
  }
  assert.doesNotMatch(html, /Your site is taking shape/);
});

test("uses the original emoji music-style labels", () => {
  assert.deepEqual(
    Object.values(MUSIC_STYLES).map(({ icon, label }) => `${icon} ${label}`),
    ["🎻 Classical", "🎹 Electronic", "🌊 Ambient", "🎷 Jazz", "🎸 Rock"],
  );
});

test("keeps the full detected-bug message visible", async () => {
  const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
  const bugMessageRule = css.match(/\.bug-cue-banner div small\s*\{([^}]*)\}/)?.[1] ?? "";

  assert.match(bugMessageRule, /overflow-wrap:\s*anywhere/);
  assert.match(bugMessageRule, /white-space:\s*normal/);
  assert.doesNotMatch(bugMessageRule, /overflow:\s*hidden|text-overflow:\s*ellipsis|white-space:\s*nowrap/);
});

test("keeps the editor gutter, highlight layer and textarea on identical metrics", async () => {
  const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
  const rule = (selector) => css.match(new RegExp(`${selector.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\$&")}\\s*\\{([^}]*)\\}`))?.[1] ?? "";

  const gutter = rule(".editor-line-numbers span");
  const layers = rule(".code-highlight, .code-editor-surface textarea");
  const codeLine = rule(".code-highlight code");

  // A one-pixel disagreement here drifts the caret away from the glyphs under it.
  for (const [name, declarations] of [["gutter", gutter], ["layers", layers], ["code line", codeLine]]) {
    assert.match(declarations, /line-height:\s*21px/, `${name} must sit on the 21px grid`);
  }
  assert.match(gutter, /height:\s*21px/);
  assert.match(codeLine, /height:\s*21px/);
  assert.match(layers, /font-size:\s*11\.5px/);
  assert.match(layers, /font-family:\s*var\(--font-mono\)/);

  /*
   * The `font:` shorthand must not be used on these rules. --font-mono expands to a list
   * containing var(--font-geist-mono); a nested var() inside the shorthand makes the whole
   * declaration invalid at computed-value time, silently dropping font-size and
   * line-height back to inherited/normal and desynchronising the gutter from the code.
   */
  for (const [name, declarations] of [["gutter", gutter], ["layers", layers]]) {
    assert.doesNotMatch(declarations, /(^|;)\s*font:/, `${name} must declare font longhands, not the shorthand`);
  }
});

test("keeps the canonical bug cue actionable and focused on the async race", () => {
  const review = augmentReviewWithStaticAnalysis(analyzeLocally(SAMPLE_BUGGY), SAMPLE_BUGGY);

  assert.equal(review.findings.length, 1);
  assert.equal(review.findings[0].id, "async-payment-race");
  assert.match(SAMPLE_BUGGY, /declare function chargeCard/);
  assert.match(SAMPLE_BUGGY, /declare function saveReceipt/);
});

test("ships generated non-hero illustrations as optimized local WebP assets", async () => {
  const studioSource = await readFile(new URL("../app/CodeConcertoStudio.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(studioSource, /picsum\.photos/i);

  for (const asset of illustrationAssets) {
    assert.ok(studioSource.includes(asset.path), `studio source should reference ${asset.path}`);

    const fileUrl = new URL(`../public${asset.path}`, import.meta.url);
    const [file, metadata] = await Promise.all([readFile(fileUrl), stat(fileUrl)]);
    assert.equal(file.toString("ascii", 0, 4), "RIFF");
    assert.equal(file.toString("ascii", 8, 12), "WEBP");
    assert.equal(file.toString("ascii", 12, 16), "VP8 ");
    assert.deepEqual([...file.subarray(23, 26)], [0x9d, 0x01, 0x2a]);
    assert.equal(file.readUInt16LE(26) & 0x3fff, asset.width);
    assert.equal(file.readUInt16LE(28) & 0x3fff, asset.height);
    assert.ok(metadata.size > 0 && metadata.size <= 450 * 1024, `${asset.path} should stay within 450 KB`);
  }
});

test("returns a usable semantic score without an API key", async () => {
  const response = await worker.fetch(
    new Request("http://localhost/api/analyze", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        code: "async function checkout() { const payment = chargeCard(42); return payment.id; }",
      }),
    }),
    runtime,
    executionContext,
  );

  assert.equal(response.status, 200);
  const review = await response.json();
  assert.equal(review.source, "local");
  assert.ok(review.findings.length > 0);
  assert.equal(review.findings[0].severity, "high");
  assert.match(review.findings[0].title, /Payment promise/);
});

test("detects and sonifies the unresolved Fibonacci identifier", async () => {
  const source = `function fibonacci(n) {
  if (n <= 1) return n;
  let a = 0, b = 1;

  for (let i = 2; i <= n; i++) {
    const next = a + b;
    a = b;
    b = slow;
  }

  return b;
}

const sequence = Array.from({ length: 10 }, (_, i) => fibonacci(i));`;
  const response = await worker.fetch(
    new Request("http://localhost/api/analyze", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code: source }),
    }),
    runtime,
    executionContext,
  );

  assert.equal(response.status, 200);
  const review = await response.json();
  assert.equal(review.findings.length, 1);
  assert.equal(review.findings[0].line, 8);
  assert.equal(review.findings[0].severity, "high");
  assert.match(review.findings[0].title, /Unresolved identifier: slow/);
  assert.equal(review.patchedCode, source, "static analysis must not invent a template-specific repair");

  const composition = composeCode(source, review, "classical");
  const glitch = composition.events.filter((note) => note.track === "dissonance" && note.line === 8);
  const glitchOffsets = glitch
    .filter((note) => note.effect === "glitch")
    .sort((left, right) => left.time - right.time)
    .slice(1)
    .map((note, index, notes) => note.time - (index === 0 ? glitch[0].time : notes[index - 1].time));
  assert.ok(glitch.length >= 10);
  assert.ok(glitch.every((note) => note.midi <= 76), "the bug cue stays out of the emergency-alarm register");
  assert.ok(glitch.some((note) => note.detuneCents && note.detuneCents % 100 !== 0), "the bug cue uses microtonal pitch offsets");
  assert.deepEqual(new Set(glitch.map((note) => note.effect)), new Set(["glitch", "tape-stop", "scratch"]));
  assert.ok(new Set(glitchOffsets.map((offset) => offset.toFixed(3))).size >= 4, "the bug cue uses uneven, syncopated timing");

  const fixedSource = source.replace("b = slow;", "b = next;");
  const cleanReview = augmentReviewWithStaticAnalysis(analyzeLocally(fixedSource), fixedSource);
  assert.equal(cleanReview.findings.length, 0);
});

test("reports every unresolved identifier in arbitrary user code", () => {
  const source = `function fibonacci(n) {
  if (n <= 1) return n;
  let a = 0, b = 1;
c=d;
d=e;
c=d;
d=e;

  for (let i = 2; i <= n; i++) {
    const next = a + b;
    a = b;
    b = slow;
fight++;
  }

  return b;
}

const sequence = Array.from({ length: 10 }, (_, i) => fibonacci(i));`;
  const findings = analyzeJavaScriptScopes(source);
  assert.deepEqual(findings.map((finding) => finding.title), [
    "Unresolved identifier: c",
    "Unresolved identifier: d",
    "Unresolved identifier: e",
    "Unresolved identifier: slow",
    "Unresolved identifier: fight",
  ]);
  assert.deepEqual(findings[0].lines, [4, 6]);
  assert.deepEqual(findings[1].lines, [4, 5, 6, 7]);
  assert.deepEqual(findings[4].lines, [13]);

  const review = augmentReviewWithStaticAnalysis(analyzeLocally(source), source);
  const composition = composeCode(source, review, "electronic");
  const glitchLines = new Set(composition.events.filter((note) => note.track === "dissonance").map((note) => note.line));
  assert.deepEqual([...glitchLines].sort((left, right) => left - right), [4, 5, 6, 7, 12, 13]);
});

test("respects lexical scope and TypeScript type positions", () => {
  const source = `type Item = { price: number };
const outside = 1;
export function total(items: Item[]): number {
  const local = items.reduce((sum, item) => sum + item.price, outside);
  return local + missing;
}`;
  const findings = analyzeJavaScriptScopes(source);
  assert.deepEqual(findings.map((finding) => finding.title), ["Unresolved identifier: missing"]);
  assert.deepEqual(findings[0].lines, [5]);
});

test("builds the playback analysis code profile", () => {
  const profile = analyzeCodeProfile(`function fibonacci(n) {
  if (n <= 1) return n;
  let a = 0, b = 1;
  for (let i = 2; i <= n; i++) {
    const next = a + b;
    a = b;
    b = next;
  }
  return b;
}`);

  assert.equal(profile.language, "JavaScript");
  assert.equal(profile.functions, 1);
  assert.equal(profile.loops, 1);
  assert.equal(profile.conditionals, 1);
  assert.ok(profile.nestingDepth >= 2);
});

test("advances source-line follow mode past the long ambient key bed", () => {
  const events = [
    { line: 1, time: 0, duration: 40, track: "ambient", label: "Key bed" },
    { line: 18, time: 12, duration: 0.4, track: "melody", label: "Control phrase" },
    { line: 19, time: 13.2, duration: 0.2, track: "percussion", label: "Iteration pulse" },
  ];

  assert.equal(activeSourceLineAt(events, 12.2), 18);
  assert.equal(activeSourceLineAt(events, 14), 19);
});

test("humanizes sampled performances deterministically", () => {
  const note = {
    id: "loop-4-1",
    line: 4,
    track: "percussion",
    midi: 42,
    frequency: 92.5,
    time: 0.25,
    duration: 0.2,
    velocity: 0.8,
    label: "loop pulse",
  };

  const first = humanizeNote(note, "jazz", 120);
  const second = humanizeNote(note, "jazz", 120);
  assert.deepEqual(first, second);
  assert.ok(first.time > 0.28, "the offbeat receives the jazz swing delay");
  assert.ok(first.velocity >= 0.16 && first.velocity <= 1);
  assert.ok(first.duration >= 0.075);
});

test("turns semantic findings into a low-stress glitch-hop stumble", () => {
  const review = analyzeLocally(SAMPLE_BUGGY);
  const composition = composeCode(SAMPLE_BUGGY, review, "classical");
  const glitchPulses = composition.events.filter((note) => note.track === "dissonance" && note.label.startsWith("BUG GLITCH ·"));
  const glitchTrack = composition.tracks.find((track) => track.kind === "dissonance");

  assert.ok(glitchPulses.length >= review.findings.length * 8);
  assert.ok(glitchPulses.every((note) => note.midi <= 76));
  assert.equal(glitchTrack?.name, "Bug glitch");
  assert.match(composition.interpretation, /glitch-hop stumble/i);
  assert.match(composition.interpretation, /Pause when it sounds/i);
});
