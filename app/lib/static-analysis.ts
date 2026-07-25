import { parse } from "@babel/parser";
import traverseModule from "@babel/traverse";
import * as t from "@babel/types";
import type { NodePath } from "@babel/traverse";
import { isAdvisory, type Finding, type ReviewResult, type Severity } from "./concerto.ts";
import { detectLanguage } from "./music.ts";
import { analyzeProgramStructure, detectSemanticIssues } from "./analysis.ts";

const traverseAst = (typeof traverseModule === "function"
  ? traverseModule
  : (traverseModule as unknown as { default: typeof traverseModule }).default) as typeof traverseModule;

const RUNTIME_GLOBALS = new Set([
  "Array", "ArrayBuffer", "Atomics", "BigInt", "BigInt64Array", "BigUint64Array", "Boolean", "Buffer", "DataView", "Date",
  "Error", "EvalError", "FinalizationRegistry", "Float32Array", "Float64Array", "FormData", "Function", "Infinity", "Int8Array",
  "Int16Array", "Int32Array", "Intl", "JSON", "Map", "Math", "NaN", "Number", "Object", "Promise", "Proxy", "RangeError",
  "ReferenceError", "Reflect", "RegExp", "Request", "Response", "Set", "SharedArrayBuffer", "String", "Symbol", "SyntaxError",
  "TextDecoder", "TextEncoder", "TypeError", "URIError", "URL", "URLSearchParams", "Uint8Array", "Uint8ClampedArray", "Uint16Array",
  "Uint32Array", "WeakMap", "WeakRef", "WeakSet", "WebAssembly", "WebSocket", "atob", "btoa", "caches", "clearImmediate",
  "clearInterval", "clearTimeout", "console", "crypto", "document", "exports", "fetch", "global", "globalThis", "module",
  "navigator", "performance", "process", "queueMicrotask", "require", "setImmediate", "setInterval", "setTimeout", "structuredClone",
  "undefined", "window",
]);

type UnresolvedReference = {
  name: string;
  lines: Set<number>;
};

function identifiersInAssignmentTarget(node: t.Node | null | undefined): t.Identifier[] {
  if (!node) return [];
  if (t.isIdentifier(node)) return [node];
  if (t.isAssignmentPattern(node)) return identifiersInAssignmentTarget(node.left);
  if (t.isRestElement(node)) return identifiersInAssignmentTarget(node.argument);
  if (t.isArrayPattern(node)) return node.elements.flatMap((element) => identifiersInAssignmentTarget(element));
  if (t.isObjectPattern(node)) {
    return node.properties.flatMap((property) => {
      if (t.isRestElement(property)) return identifiersInAssignmentTarget(property.argument);
      return identifiersInAssignmentTarget(property.value);
    });
  }
  return [];
}

function parserFinding(error: unknown): Finding {
  const parsed = error as { message?: string; loc?: { line?: number } };
  const line = Math.max(1, parsed.loc?.line || 1);
  return {
    id: `syntax-error-${line}`,
    title: "Syntax error",
    severity: "high",
    line,
    lines: [line],
    explanation: parsed.message?.replace(/\s*\(\d+:\d+\)\s*$/, "") || "The source could not be parsed as JavaScript or TypeScript.",
    suggestion: "Correct the syntax at this line, then sonify the program again.",
    musicalCue: "A bitcrushed, off-beat stumble marks the parser failure.",
  };
}

function isTypeOnlyReference(path: NodePath<t.Identifier>) {
  const parent = path.parentPath;
  if (!parent) return false;
  const parentType = parent.node.type;
  if (["TSAsExpression", "TSSatisfiesExpression", "TSNonNullExpression", "TSTypeAssertion"].includes(parentType) && path.key === "expression") {
    return false;
  }
  return parentType.startsWith("TS");
}

export function analyzeJavaScriptScopes(code: string): Finding[] {
  const language = detectLanguage(code);
  if (language !== "JavaScript" && language !== "TypeScript") return [];

  let ast: ReturnType<typeof parse>;
  try {
    ast = parse(code, {
      sourceType: "unambiguous",
      errorRecovery: true,
      allowAwaitOutsideFunction: true,
      allowReturnOutsideFunction: true,
      plugins: ["typescript", "jsx", "decorators-legacy", "classProperties", "classPrivateProperties", "classPrivateMethods", "importAttributes"],
    });
  } catch (error) {
    return [parserFinding(error)];
  }

  const ambientFunctionNames = new Set(
    ast.program.body.flatMap((node) =>
      t.isTSDeclareFunction(node) && node.id ? [node.id.name] : [],
    ),
  );
  const unresolved = new Map<string, UnresolvedReference>();
  const record = (path: NodePath<t.Identifier>) => {
    const name = path.node.name;
    if (RUNTIME_GLOBALS.has(name) || ambientFunctionNames.has(name) || path.scope.hasBinding(name)) return;
    const line = Math.max(1, path.node.loc?.start.line || 1);
    const existing = unresolved.get(name) || { name, lines: new Set<number>() };
    existing.lines.add(line);
    unresolved.set(name, existing);
  };

  traverseAst(ast, {
    ReferencedIdentifier(path) {
      if (!path.isIdentifier()) return;
      if (isTypeOnlyReference(path)) return;
      record(path);
    },
    AssignmentExpression(path) {
      for (const identifier of identifiersInAssignmentTarget(path.node.left)) {
        const targetPath = path.get("left");
        if (targetPath.isIdentifier()) record(targetPath);
        else {
          const line = Math.max(1, identifier.loc?.start.line || 1);
          if (!RUNTIME_GLOBALS.has(identifier.name) && !path.scope.hasBinding(identifier.name)) {
            const existing = unresolved.get(identifier.name) || { name: identifier.name, lines: new Set<number>() };
            existing.lines.add(line);
            unresolved.set(identifier.name, existing);
          }
        }
      }
    },
    UpdateExpression(path) {
      const argument = path.get("argument");
      if (argument.isIdentifier()) record(argument);
    },
    ForInStatement(path) {
      const left = path.get("left");
      if (left.isIdentifier()) record(left);
    },
    ForOfStatement(path) {
      const left = path.get("left");
      if (left.isIdentifier()) record(left);
    },
  });

  const syntaxFindings = (ast.errors || []).map(parserFinding);
  const unresolvedFindings = [...unresolved.values()].slice(0, 12).map<Finding>(({ name, lines }) => {
    const affectedLines = [...lines].sort((left, right) => left - right);
    const lineCopy = affectedLines.length === 1 ? `line ${affectedLines[0]}` : `lines ${affectedLines.join(", ")}`;
    return {
      id: `unresolved-reference-${name}-${affectedLines[0]}`,
      title: `Unresolved identifier: ${name}`,
      severity: "high",
      line: affectedLines[0],
      lines: affectedLines,
      explanation: `“${name}” is read or assigned on ${lineCopy}, but no matching declaration, import, parameter, or standard runtime global exists in its lexical scope. JavaScript will throw a ReferenceError when that path executes.`,
      suggestion: `Declare “${name}” in the correct scope or replace it with the intended in-scope binding.`,
      musicalCue: `A detuned glitch-hop stumble marks every unresolved “${name}” reference.`,
    };
  });
  return [...syntaxFindings, ...unresolvedFindings].slice(0, 12);
}

const severityWeight: Record<Severity, number> = { critical: 42, high: 31, medium: 19, low: 9 };

const linesOf = (finding: Finding) => (finding.lines?.length ? finding.lines : [finding.line]);

/** The already-anchored finding this candidate duplicates, if any. */
function collidesWith(candidate: Finding, existing: Finding[]) {
  const candidateLines = new Set(linesOf(candidate));
  return existing.find((finding) =>
    finding.id === candidate.id || linesOf(finding).some((line) => candidateLines.has(line)));
}

export function augmentReviewWithStaticAnalysis(review: ReviewResult, code: string): ReviewResult {
  const scopeFindings = analyzeJavaScriptScopes(code);
  const nonScopeFindings = review.findings.filter((finding) =>
    !finding.id.startsWith("unresolved-reference-") && !finding.id.startsWith("syntax-error-"));

  // Scope and pattern findings are the most specific and often carry a concrete patch,
  // so they win any collision with the broader semantic pass.
  const anchored = [...nonScopeFindings, ...scopeFindings].map((finding) => ({ ...finding }));
  const structure = analyzeProgramStructure(code);
  const semantic = detectSemanticIssues(code, structure);

  const findings = [...anchored];
  const advisories: Finding[] = [];
  for (const candidate of semantic) {
    if (isAdvisory(candidate)) {
      if (!advisories.some((finding) => finding.id === candidate.id)) advisories.push(candidate);
      continue;
    }
    const collision = collidesWith(candidate, findings);
    if (collision) {
      // Keep the specific finding, but inherit the classification the AST pass worked out.
      collision.category = collision.category || candidate.category;
      collision.functionName = collision.functionName || candidate.functionName;
      continue;
    }
    findings.push(candidate);
  }

  const sonified = findings.slice(0, 12);
  const riskScore = Math.min(100, 4 + sonified.reduce((total, finding) => total + severityWeight[finding.severity], 0));
  const isClean = sonified.length === 0;

  return {
    ...review,
    summary: isClean
      ? "The program’s control flow and references resolve cleanly."
      : `${sonified.length} semantic ${sonified.length === 1 ? "break disturbs" : "breaks disturb"} the intended control flow.`,
    riskScore,
    complexity: structure
      ? Math.max(8, Math.min(100, Math.round(structure.cyclomatic * 4.2 + structure.maxDepth * 5 + structure.codeLines * 0.55)))
      : review.complexity,
    key: isClean ? review.key : "D minor",
    findings: sonified,
    advisories: advisories.slice(0, 12),
    structure: structure || undefined,
    musicalNarrative: isClean
      ? "The program’s musical phrases resolve without a semantic warning track."
      : "The composition follows the program while a playful, syncopated glitch marks each statically verified break at its source line.",
  };
}
