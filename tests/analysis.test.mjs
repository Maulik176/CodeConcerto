/**
 * Static-analysis tests.
 *
 * These import the library directly and never touch `dist/`, so they run without a build.
 * `npm run test:unit` executes this file; `npm test` builds first and adds the SSR suite.
 */

import assert from "node:assert/strict";
import test from "node:test";
import { analyzeProgramStructure, detectSemanticIssues, maintainabilityBand } from "../app/lib/analysis.ts";
import { augmentReviewWithStaticAnalysis } from "../app/lib/static-analysis.ts";
import { deriveLightStructure } from "../app/lib/structure-lite.ts";
import { SAMPLE_BUGGY, SAMPLE_FIXED, analyzeLocally, isAdvisory } from "../app/lib/concerto.ts";
import { highlightCode, highlightLines } from "../app/lib/highlight.ts";

const CLASS_SOURCE = `export class Calculator {
  add(a, b) {
    return a + b;
  }

  divide(a, b) {
    if (b === 0) throw new Error("Cannot divide by zero");
    return a / b;
  }
}

function fibonacci(n) {
  if (n <= 1) return n;
  return fibonacci(n - 1) + fibonacci(n - 2);
}`;

test("resolves functions, methods, complexity and recursion from the syntax tree", () => {
  const structure = analyzeProgramStructure(CLASS_SOURCE);
  const byName = Object.fromEntries(structure.functions.map((unit) => [unit.name, unit]));

  assert.deepEqual(Object.keys(byName).sort(), ["Calculator.add", "Calculator.divide", "fibonacci"]);
  assert.equal(byName["Calculator.add"].cyclomatic, 1);
  assert.equal(byName["Calculator.divide"].cyclomatic, 2, "the guard clause adds one independent path");
  assert.equal(byName.fibonacci.cyclomatic, 2);
  assert.equal(byName.fibonacci.recursive, true);
  assert.equal(byName["Calculator.add"].recursive, false);
  assert.equal(byName["Calculator.add"].isExported, true, "members of an exported class are part of the public surface");
  assert.deepEqual(structure.classes.map((unit) => unit.name), ["Calculator"]);
  assert.equal(structure.classes[0].methods, 2);
  assert.equal(structure.origin, "ast");
});

test("keeps single-line inline arrows out of the section list", () => {
  const structure = analyzeProgramStructure(SAMPLE_BUGGY);
  assert.deepEqual(structure.functions.map((unit) => unit.name), ["checkout"]);
  assert.equal(structure.functions[0].isAsync, true);
  assert.deepEqual(structure.functions[0].calls, ["reduce", "chargeCard", "saveReceipt"]);
});

test("the dependency-free parser agrees with the syntax tree on shared ground", () => {
  const ast = analyzeProgramStructure(CLASS_SOURCE);
  const lite = deriveLightStructure(CLASS_SOURCE);
  const shape = (structure) => structure.functions.map((unit) =>
    [unit.name, unit.startLine, unit.endLine, unit.cyclomatic, unit.depth, unit.recursive].join(":"));

  assert.deepEqual(shape(lite), shape(ast), "the browser-side scan must not disagree with the server parse");
  assert.equal(lite.cyclomatic, ast.cyclomatic);
  assert.equal(lite.maintainability, ast.maintainability);
  assert.equal(lite.origin, "heuristic");
});

test("parses indentation-delimited languages the syntax tree cannot read", () => {
  const python = `def normalize(scores):
    top = max(scores)
    out = []

    for score in scores:
        if score > 0:
            out.append(score / top)

    return out

def report(values):
    return normalize(values)`;

  const structure = deriveLightStructure(python);
  assert.equal(structure.language, "Python");
  assert.deepEqual(structure.functions.map((unit) => unit.name), ["normalize", "report"]);
  assert.equal(structure.functions[0].endLine, 9, "the body ends where the indentation returns to column zero");
  assert.equal(structure.functions[0].cyclomatic, 3, "one for-loop and one if-statement branch off the entry path");
  assert.deepEqual(structure.callGraph.report, ["normalize"]);
  assert.deepEqual(structure.entryPoints, ["report"], "normalize is called, so it is not an entry point");
});

test("reports floating promises once per function, with every affected line", () => {
  const source = `declare function write(row: string): Promise<void>;

export async function flush(rows: string[]) {
  write(rows[0]);
  write(rows[1]);
  return true;
}`;
  const findings = detectSemanticIssues(source);
  const floating = findings.filter((finding) => finding.id.startsWith("floating-promise-"));

  assert.equal(floating.length, 1, "one root cause produces one finding, not one per call");
  assert.deepEqual(floating[0].lines, [4, 5]);
  assert.equal(floating[0].severity, "high");
  assert.equal(floating[0].category, "correctness");
  assert.equal(floating[0].functionName, "flush");
});

test("accepts every legitimate way of handling a promise", () => {
  const source = `async function load() { return 1; }

export async function main() {
  await load();
  const all = await Promise.all([load(), load()]);
  load().then(() => all).catch(() => null);
  void load();
  return load();
}`;
  const floating = detectSemanticIssues(source).filter((finding) => finding.id.startsWith("floating-promise-"));
  assert.deepEqual(floating, [], "awaited, chained, collected, voided and returned promises are all handled");
});

test("distinguishes coercive equality from the deliberate nullish check", () => {
  const source = `function pick(row) {
  if (row.id == null) return null;
  if (row.kind == "a") return 1;
  return 0;
}`;
  const coercive = detectSemanticIssues(source).filter((finding) => finding.id.startsWith("coercive-equality"));
  assert.equal(coercive.length, 1);
  assert.equal(coercive[0].line, 3, "only the string comparison is a real coercion");
});

test("the parser-free fallback also leaves `== null` alone, and patches only what it flags", () => {
  const source = `function pick(row) {
  if (row.id == null) return null;
  if (row.kind == "a") return 1;
  return 0;
}`;
  const review = analyzeLocally(source);
  const coercive = review.findings.find((finding) => finding.id === "coercive-equality");

  assert.deepEqual(coercive.lines, [3]);
  assert.match(review.patchedCode, /row\.id == null/, "the nullish check must survive the patch");
  assert.match(review.patchedCode, /row\.kind === "a"/);
});

test("finds sequential awaits, unreachable code and assignment-in-condition", () => {
  const source = `export async function run(items, flag) {
  for (const item of items) {
    await item.save();
  }
  if (flag = 1) {
    return "yes";
    console.log("never");
  }
  return "no";
}`;
  const byId = detectSemanticIssues(source);
  const ids = byId.map((finding) => finding.id.replace(/-\d+$/, ""));

  assert.ok(ids.includes("await-in-loop"), "a serial await inside a loop is a performance finding");
  assert.ok(ids.includes("assignment-in-condition"));
  assert.ok(ids.includes("unreachable-code"));
  assert.equal(byId.find((finding) => finding.id.startsWith("await-in-loop")).category, "performance");
  assert.equal(byId.find((finding) => finding.id.startsWith("assignment-in-condition")).severity, "high");
});

test("keeps maintainability and style notes out of the sonified findings", () => {
  const source = `export function handle(input) {
  var legacy = 1;
  const unused = compute(input);
  return legacy;
}

function compute(value) { return value; }`;
  const review = augmentReviewWithStaticAnalysis(analyzeLocally(source), source);

  assert.deepEqual(review.findings, [], "nothing here changes behaviour, so nothing bends the music");
  const advisoryIds = review.advisories.map((advisory) => advisory.id.replace(/-\d+$/, ""));
  assert.ok(advisoryIds.some((id) => id.startsWith("legacy-var")));
  assert.ok(advisoryIds.some((id) => id.startsWith("unused-binding")));
  assert.ok(review.advisories.every(isAdvisory));
});

test("does not flag unused bindings at module scope", () => {
  const source = `function fibonacci(n) { return n; }
const sequence = fibonacci(10);`;
  const review = augmentReviewWithStaticAnalysis(analyzeLocally(source), source);
  assert.deepEqual(review.advisories, [], "a module-level binding is usually the file's output, not dead code");
});

test("collapses the broad semantic pass into the specific, patchable finding", () => {
  const review = augmentReviewWithStaticAnalysis(analyzeLocally(SAMPLE_BUGGY), SAMPLE_BUGGY);

  assert.equal(review.findings.length, 1, "the floating-promise pass must not double-report the async race");
  assert.equal(review.findings[0].id, "async-payment-race");
  assert.equal(review.findings[0].category, "correctness", "the classification is inherited from the AST pass");
  assert.ok(review.structure, "a successful parse is attached for the composer to arrange");

  const fixed = augmentReviewWithStaticAnalysis(analyzeLocally(SAMPLE_FIXED), SAMPLE_FIXED);
  assert.deepEqual(fixed.findings, []);
});

test("scores maintainability on the conventional scale", () => {
  const tight = analyzeProgramStructure("export const add = (a, b) => a + b;");
  const sprawling = analyzeProgramStructure(
    Array.from({ length: 90 }, (_, index) => `if (x === ${index}) { y = deep(${index}); }`).join("\n"),
  );

  assert.ok(tight.maintainability > sprawling.maintainability);
  assert.ok(tight.maintainability >= 0 && tight.maintainability <= 100);
  assert.equal(maintainabilityBand(88), "healthy");
  assert.equal(maintainabilityBand(45), "watch");
  assert.equal(maintainabilityBand(25), "risky");
  assert.equal(maintainabilityBand(4), "critical");
});

test("survives source that cannot be parsed at all", () => {
  const broken = "function ( { { {";
  assert.doesNotThrow(() => detectSemanticIssues(broken));
  assert.doesNotThrow(() => deriveLightStructure(broken));
  assert.doesNotThrow(() => augmentReviewWithStaticAnalysis(analyzeLocally(broken), broken));
});

test("escapes everything it highlights", () => {
  const injected = highlightCode('const a = "<img src=x onerror=alert(1)>";');
  assert.doesNotMatch(injected, /<img/);
  assert.match(injected, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(injected, /<span class="tok-keyword">const<\/span>/);
});

test("closes and reopens multi-line tokens so every line is valid markup", () => {
  const lines = highlightLines('/* one\n   two */\nconst x = 1;');
  const balanced = (line) => (line.match(/<span/g) || []).length === (line.match(/<\/span>/g) || []).length;

  assert.equal(lines.length, 3);
  assert.ok(lines.every(balanced), "an unclosed span would leak styling into the rest of the editor");
  assert.match(lines[0], /tok-comment/);
  assert.match(lines[1], /tok-comment/);
  assert.match(lines[2], /tok-keyword/);
});
