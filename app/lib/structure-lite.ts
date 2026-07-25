/**
 * A dependency-free structural pass over source code.
 *
 * The AST analyzer in ./analysis.ts is the source of truth, but it carries Babel with it —
 * far too much to ship to the browser just to draw a piano roll. This module produces the
 * same `ProgramStructure` shape from a single scan, so the studio can arrange a score the
 * instant you paste code, before the server has said anything. When the review comes back
 * with a real parse, the composer swaps this out for the AST version.
 *
 * It also covers languages Babel cannot parse at all — Python, Go, Rust, Java — which is
 * why the heuristic is written to handle both brace-delimited and indentation-delimited
 * bodies rather than being a rough approximation of JavaScript alone.
 */

import type { ClassUnit, FunctionUnit, ProgramStructure } from "./concerto.ts";
import { detectLanguage } from "./language.ts";
import { maintainabilityScore } from "./maintainability.ts";

const INDENT_LANGUAGES = new Set(["Python"]);

const BRANCH_PATTERN = /\b(if|elif|else\s+if|for|while|case|catch|except|&&|\|\||\?\?)\b|\?\?|&&|\|\|/g;

const FUNCTION_PATTERNS: Array<{ pattern: RegExp; kind: FunctionUnit["kind"]; nameIndex: number }> = [
  // export? async? function name(...)
  { pattern: /^\s*(?:export\s+(?:default\s+)?)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)\s*\(/, kind: "function", nameIndex: 1 },
  // const name = async? (...) => / function(...)
  { pattern: /^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*(?::[^=]+)?=>/, kind: "arrow", nameIndex: 1 },
  { pattern: /^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(?:async\s+)?function\b/, kind: "function", nameIndex: 1 },
  // def name(...)  /  fn name(...)  /  func name(...)
  { pattern: /^\s*(?:async\s+)?(?:def|fn|func)\s+([A-Za-z_$][\w$]*)\s*[(<]/, kind: "function", nameIndex: 1 },
  // public static void name(...)  — Java/C#-style members
  { pattern: /^\s*(?:public|private|protected|internal)\s+(?:static\s+)?(?:[\w<>[\],.\s]+\s+)?([A-Za-z_$][\w$]*)\s*\([^)]*\)\s*\{/, kind: "method", nameIndex: 1 },
  // async? name(...) {   — class or object method shorthand
  { pattern: /^\s{1,}(?:static\s+)?(?:async\s+)?(?:get\s+|set\s+)?([A-Za-z_$#][\w$]*)\s*\([^)]*\)\s*(?::[^{]+)?\{/, kind: "method", nameIndex: 1 },
];

const CLASS_PATTERN = /^\s*(?:export\s+(?:default\s+)?)?(?:abstract\s+)?(?:class|struct|interface|impl)\s+([A-Za-z_$][\w$]*)/;
const IMPORT_PATTERN = /^\s*(?:import\s+.*?from\s+["']([^"']+)["']|import\s+["']([^"']+)["']|from\s+([\w.]+)\s+import\b|use\s+([\w:]+))/;
const CALL_PATTERN = /\b([A-Za-z_$][\w$]*)\s*\(/g;

const RESERVED_CALLS = new Set([
  "if", "for", "while", "switch", "catch", "return", "function", "typeof", "await", "super",
  "print", "def", "fn", "func", "class", "elif", "except", "with", "and", "or", "not", "in", "of",
]);

const isCommentLine = (line: string) => /^\s*(\/\/|#|\/\*|\*|--)/.test(line);

/** Strip strings and trailing comments so braces and operators inside literals do not count. */
function decode(line: string) {
  return line
    .replace(/\\./g, "")
    .replace(/"[^"]*"|'[^']*'|`[^`]*`/g, '""')
    .replace(/\/\/.*$/, "")
    .replace(/#.*$/, "");
}

const indentOf = (line: string) => line.replace(/\t/g, "  ").match(/^ */)?.[0].length || 0;

function countBranches(body: string) {
  const matches = decode(body).match(BRANCH_PATTERN);
  return matches ? matches.length : 0;
}

function extractCalls(body: string, selfName: string) {
  const calls: string[] = [];
  const decoded = decode(body);
  let match: RegExpExecArray | null;
  CALL_PATTERN.lastIndex = 0;
  while ((match = CALL_PATTERN.exec(decoded))) {
    const name = match[1];
    if (RESERVED_CALLS.has(name)) continue;
    if (name === selfName || !calls.includes(name)) calls.push(name);
  }
  return calls;
}

/** Where a body that opened on `startIndex` ends, using braces or indentation. */
function findBodyEnd(lines: string[], startIndex: number, indentBased: boolean) {
  if (indentBased) {
    const baseIndent = indentOf(lines[startIndex]);
    // Trailing blank lines belong to the file, not to the body that happens to precede them.
    let lastMeaningful = startIndex;
    for (let index = startIndex + 1; index < lines.length; index += 1) {
      const line = lines[index];
      if (!line.trim()) continue;
      if (indentOf(line) <= baseIndent) return lastMeaningful;
      lastMeaningful = index;
    }
    return lastMeaningful;
  }

  let depth = 0;
  let opened = false;
  for (let index = startIndex; index < lines.length; index += 1) {
    for (const character of decode(lines[index])) {
      if (character === "{") {
        depth += 1;
        opened = true;
      } else if (character === "}") {
        depth -= 1;
        if (opened && depth <= 0) return index;
      }
    }
    // A single-expression arrow body never opens a block; it ends with its own line.
    if (!opened && index > startIndex && /^\s*$/.test(lines[index])) return index - 1;
  }
  return lines.length - 1;
}

function maxDepthWithin(lines: string[], startIndex: number, endIndex: number, indentBased: boolean) {
  if (indentBased) {
    const base = indentOf(lines[startIndex]);
    let deepest = 0;
    for (let index = startIndex + 1; index <= endIndex; index += 1) {
      if (!lines[index].trim()) continue;
      deepest = Math.max(deepest, Math.floor((indentOf(lines[index]) - base) / 4));
    }
    return deepest;
  }
  let depth = 0;
  let deepest = 0;
  for (let index = startIndex; index <= endIndex; index += 1) {
    for (const character of decode(lines[index])) {
      if (character === "{") {
        depth += 1;
        deepest = Math.max(deepest, depth);
      } else if (character === "}") {
        depth = Math.max(0, depth - 1);
      }
    }
  }
  return deepest;
}

/**
 * Best-effort program structure with no parser and no dependencies.
 * Always returns a usable result, even for languages and fragments Babel would reject.
 */
export function deriveLightStructure(code: string): ProgramStructure {
  const language = detectLanguage(code);
  const indentBased = INDENT_LANGUAGES.has(language);
  const lines = code.split("\n");
  const commentLines = lines.filter(isCommentLine).length;
  const codeLines = lines.filter((line) => line.trim()).length - commentLines;

  const functions: FunctionUnit[] = [];
  const classes: ClassUnit[] = [];
  const imports: string[] = [];
  const exports: string[] = [];
  const claimed = new Set<number>();

  lines.forEach((rawLine, index) => {
    const importMatch = rawLine.match(IMPORT_PATTERN);
    if (importMatch) {
      const source = importMatch[1] || importMatch[2] || importMatch[3] || importMatch[4];
      if (source) imports.push(source);
    }

    const classMatch = rawLine.match(CLASS_PATTERN);
    if (classMatch) {
      const endIndex = findBodyEnd(lines, index, indentBased);
      const body = lines.slice(index, endIndex + 1);
      classes.push({
        name: classMatch[1],
        startLine: index + 1,
        endLine: endIndex + 1,
        methods: body.filter((line, offset) =>
          offset > 0 && FUNCTION_PATTERNS.some(({ pattern }) => pattern.test(line))).length,
      });
      if (/^\s*export\b/.test(rawLine)) exports.push(classMatch[1]);
      return;
    }

    if (claimed.has(index)) return;
    for (const { pattern, kind, nameIndex } of FUNCTION_PATTERNS) {
      const match = rawLine.match(pattern);
      if (!match) continue;
      const name = match[nameIndex];
      if (!name || RESERVED_CALLS.has(name)) continue;

      const endIndex = Math.max(index, findBodyEnd(lines, index, indentBased));
      const body = lines.slice(index, endIndex + 1).join("\n");
      const bodyLines = lines.slice(index, endIndex + 1).filter((line) => line.trim()).length;
      const calls = extractCalls(lines.slice(index + 1, endIndex + 1).join("\n"), name);
      // Qualify members with their owner so motif names match the AST pass exactly.
      const owner = classes.find((unit) => index + 1 > unit.startLine && index + 1 <= unit.endLine);
      const qualified = owner && kind === "method" ? `${owner.name}.${name}` : name;

      functions.push({
        id: `lite-${index + 1}-${qualified}`,
        name: qualified,
        kind,
        startLine: index + 1,
        endLine: endIndex + 1,
        params: (rawLine.match(/\(([^)]*)\)/)?.[1].trim() ? rawLine.match(/\(([^)]*)\)/)![1].split(",").length : 0),
        isAsync: /\basync\b/.test(rawLine),
        isExported: /^\s*export\b/.test(rawLine),
        cyclomatic: 1 + countBranches(body),
        depth: maxDepthWithin(lines, index, endIndex, indentBased),
        loc: bodyLines,
        calls,
        recursive: calls.includes(name),
      });
      if (/^\s*export\b/.test(rawLine)) exports.push(qualified);
      claimed.add(index);
      break;
    }
  });

  functions.sort((left, right) => left.startLine - right.startLine);

  const declaredNames = new Set(functions.map((unit) => unit.name.split(".").pop() as string));
  const callGraph: Record<string, string[]> = {};
  for (const unit of functions) {
    callGraph[unit.name] = [...new Set(unit.calls.filter((call) => declaredNames.has(call) && call !== unit.name))];
  }
  const calledNames = new Set(Object.values(callGraph).flat().map((name) => name.split(".").pop() as string));
  const cyclomatic = 1 + countBranches(code);
  const maxDepth = maxDepthWithin(lines, 0, lines.length - 1, indentBased);

  return {
    language,
    totalLines: lines.length,
    codeLines: Math.max(0, codeLines),
    commentLines,
    functions,
    classes,
    imports,
    exports,
    cyclomatic,
    maxDepth,
    maintainability: maintainabilityScore({
      codeLines: Math.max(1, codeLines),
      commentLines,
      cyclomatic,
      maxDepth,
    }),
    callGraph,
    entryPoints: functions
      .filter((unit) => unit.isExported || !calledNames.has(unit.name.split(".").pop() as string))
      .map((unit) => unit.name),
    origin: "heuristic",
  };
}
