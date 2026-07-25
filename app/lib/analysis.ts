/**
 * Deep static analysis for CodeConcerto.
 *
 * `analyzeJavaScriptScopes` (in ./static-analysis.ts) answers "does every name resolve?".
 * This module answers the two questions the composer actually needs:
 *
 *   1. What is the *shape* of this program? — functions, their complexity, and who calls whom.
 *      The composer turns that shape into motifs, sections, and dynamics.
 *   2. What is *wrong* with it beyond unresolved names? — floating promises, sequential awaits,
 *      unreachable statements, assignment-in-condition, and maintainability smells.
 *
 * Babel lives here and in static-analysis.ts only, so it never reaches the browser bundle;
 * the client uses the heuristic parser in ./structure-lite.ts instead.
 */

import { parse } from "@babel/parser";
import traverseModule from "@babel/traverse";
import * as t from "@babel/types";
import type { NodePath } from "@babel/traverse";
import type {
  ClassUnit,
  Finding,
  FunctionUnit,
  ProgramStructure,
  Severity,
} from "./concerto.ts";
import { detectLanguage } from "./language.ts";
import { maintainabilityScore } from "./maintainability.ts";

export { maintainabilityBand, maintainabilityScore } from "./maintainability.ts";

const traverseAst = (typeof traverseModule === "function"
  ? traverseModule
  : (traverseModule as unknown as { default: typeof traverseModule }).default) as typeof traverseModule;

const PARSER_OPTIONS: Parameters<typeof parse>[1] = {
  sourceType: "unambiguous",
  errorRecovery: true,
  allowAwaitOutsideFunction: true,
  allowReturnOutsideFunction: true,
  plugins: [
    "typescript",
    "jsx",
    "decorators-legacy",
    "classProperties",
    "classPrivateProperties",
    "classPrivateMethods",
    "importAttributes",
  ],
};

type Ast = ReturnType<typeof parse>;

export function parseSource(code: string): Ast | null {
  try {
    return parse(code, PARSER_OPTIONS);
  } catch {
    return null;
  }
}

export function isParseableLanguage(code: string) {
  const language = detectLanguage(code);
  return language === "JavaScript" || language === "TypeScript";
}

const lineOf = (node: t.Node | null | undefined) => Math.max(1, node?.loc?.start.line || 1);
const endLineOf = (node: t.Node | null | undefined) => Math.max(1, node?.loc?.end.line || 1);

type FunctionNode =
  | t.FunctionDeclaration
  | t.FunctionExpression
  | t.ArrowFunctionExpression
  | t.ClassMethod
  | t.ClassPrivateMethod
  | t.ObjectMethod;

function isFunctionNode(node: t.Node): node is FunctionNode {
  return (
    t.isFunctionDeclaration(node)
    || t.isFunctionExpression(node)
    || t.isArrowFunctionExpression(node)
    || t.isClassMethod(node)
    || t.isClassPrivateMethod(node)
    || t.isObjectMethod(node)
  );
}

function keyName(node: t.Node | null | undefined): string | null {
  if (!node) return null;
  if (t.isIdentifier(node)) return node.name;
  if (t.isPrivateName(node)) return `#${node.id.name}`;
  if (t.isStringLiteral(node)) return node.value;
  if (t.isNumericLiteral(node)) return String(node.value);
  return null;
}

/** Resolve a readable, stable name for any callable, walking up to the binding that holds it. */
function functionName(path: NodePath<FunctionNode>): { name: string; kind: FunctionUnit["kind"] } {
  const node = path.node;

  if (t.isClassMethod(node) || t.isClassPrivateMethod(node)) {
    const owner = path.findParent((parent) => parent.isClassDeclaration() || parent.isClassExpression());
    const ownerName = owner && (owner.isClassDeclaration() || owner.isClassExpression()) ? owner.node.id?.name : null;
    const method = t.isClassPrivateMethod(node) ? `#${node.key.id.name}` : keyName(node.key) || "method";
    return {
      name: ownerName ? `${ownerName}.${method}` : method,
      kind: node.kind === "constructor" ? "constructor" : "method",
    };
  }

  if (t.isObjectMethod(node)) return { name: keyName(node.key) || "method", kind: "method" };
  if (t.isFunctionDeclaration(node) && node.id) return { name: node.id.name, kind: "function" };

  const parent = path.parentPath;
  if (parent?.isVariableDeclarator() && t.isIdentifier(parent.node.id)) {
    return { name: parent.node.id.name, kind: t.isArrowFunctionExpression(node) ? "arrow" : "function" };
  }
  if (parent?.isObjectProperty() && keyName(parent.node.key)) {
    return { name: keyName(parent.node.key) as string, kind: "method" };
  }
  if (parent?.isClassProperty() && keyName(parent.node.key)) {
    const owner = path.findParent((candidate) => candidate.isClassDeclaration() || candidate.isClassExpression());
    const ownerName = owner && (owner.isClassDeclaration() || owner.isClassExpression()) ? owner.node.id?.name : null;
    const property = keyName(parent.node.key) as string;
    return { name: ownerName ? `${ownerName}.${property}` : property, kind: "method" };
  }
  if (parent?.isExportDefaultDeclaration()) return { name: "default", kind: "function" };

  return { name: `anonymous@${lineOf(node)}`, kind: t.isArrowFunctionExpression(node) ? "arrow" : "function" };
}

function calleeName(node: t.CallExpression | t.NewExpression | t.OptionalCallExpression): string | null {
  const callee = node.callee;
  if (t.isIdentifier(callee)) return callee.name;
  if ((t.isMemberExpression(callee) || t.isOptionalMemberExpression(callee)) && !callee.computed) {
    return keyName(callee.property);
  }
  return null;
}

/** McCabe cyclomatic complexity contributed by a single node. */
function branchWeight(node: t.Node): number {
  if (t.isIfStatement(node) || t.isConditionalExpression(node)) return 1;
  if (t.isForStatement(node) || t.isForInStatement(node) || t.isForOfStatement(node)) return 1;
  if (t.isWhileStatement(node) || t.isDoWhileStatement(node)) return 1;
  if (t.isCatchClause(node)) return 1;
  if (t.isSwitchCase(node) && node.test) return 1;
  if (t.isLogicalExpression(node) && (node.operator === "&&" || node.operator === "||" || node.operator === "??")) return 1;
  return 0;
}

function isExportedFunction(path: NodePath<FunctionNode>) {
  return Boolean(
    path.findParent((parent) => parent.isExportNamedDeclaration() || parent.isExportDefaultDeclaration()),
  );
}

function countCommentLines(code: string) {
  let inBlock = false;
  let count = 0;
  for (const rawLine of code.split("\n")) {
    const line = rawLine.trim();
    if (inBlock) {
      count += 1;
      if (line.includes("*/")) inBlock = false;
      continue;
    }
    if (line.startsWith("//") || line.startsWith("#")) {
      count += 1;
    } else if (line.startsWith("/*")) {
      count += 1;
      if (!line.includes("*/")) inBlock = true;
    }
  }
  return count;
}

/**
 * Single-line arrows like `(sum, item) => sum + item.price` are expressions, not sections.
 * They still count toward program complexity, but giving each one its own motif would
 * shred the arrangement, so they stay out of the structure's function list.
 */
function isInlineExpressionArrow(node: FunctionNode) {
  return t.isArrowFunctionExpression(node)
    && !t.isBlockStatement(node.body)
    && lineOf(node) === endLineOf(node);
}

export function analyzeProgramStructure(code: string): ProgramStructure | null {
  if (!isParseableLanguage(code)) return null;
  const ast = parseSource(code);
  if (!ast) return null;

  const lines = code.split("\n");
  const commentLines = countCommentLines(code);
  const codeLines = lines.filter((line) => line.trim()).length - commentLines;

  const functions: FunctionUnit[] = [];
  const classes: ClassUnit[] = [];
  const imports: string[] = [];
  const exports: string[] = [];
  let programCyclomatic = 1;
  let programMaxDepth = 0;

  traverseAst(ast, {
    ImportDeclaration(path) {
      imports.push(path.node.source.value);
    },
    ExportNamedDeclaration(path) {
      const declaration = path.node.declaration;
      if (t.isFunctionDeclaration(declaration) && declaration.id) exports.push(declaration.id.name);
      else if (t.isClassDeclaration(declaration) && declaration.id) exports.push(declaration.id.name);
      else if (t.isVariableDeclaration(declaration)) {
        for (const declarator of declaration.declarations) {
          if (t.isIdentifier(declarator.id)) exports.push(declarator.id.name);
        }
      }
      for (const specifier of path.node.specifiers) {
        if (t.isExportSpecifier(specifier)) exports.push(keyName(specifier.exported) || "");
      }
    },
    ClassDeclaration(path) {
      classes.push({
        name: path.node.id?.name || `AnonymousClass@${lineOf(path.node)}`,
        startLine: lineOf(path.node),
        endLine: endLineOf(path.node),
        methods: path.node.body.body.filter((member) => t.isClassMethod(member) || t.isClassPrivateMethod(member)).length,
      });
    },
    enter(path) {
      programCyclomatic += branchWeight(path.node);
      if (t.isBlockStatement(path.node)) {
        const depth = path.getAncestry().filter((ancestor) => ancestor.isBlockStatement()).length;
        programMaxDepth = Math.max(programMaxDepth, depth);
      }
      if (!isFunctionNode(path.node) || isInlineExpressionArrow(path.node)) return;

      const functionPath = path as NodePath<FunctionNode>;
      const { name, kind } = functionName(functionPath);
      const startLine = lineOf(path.node);
      const endLine = endLineOf(path.node);
      const calls: string[] = [];
      let cyclomatic = 1;
      let depth = 0;

      functionPath.traverse({
        enter(inner) {
          // Nested callables own their own complexity; do not double-count them here.
          if (inner.getFunctionParent()?.node !== functionPath.node) return;
          cyclomatic += branchWeight(inner.node);
          if (t.isBlockStatement(inner.node)) {
            const innerDepth = inner
              .getAncestry()
              .slice(0, inner.getAncestry().indexOf(functionPath))
              .filter((ancestor) => ancestor.isBlockStatement()).length;
            depth = Math.max(depth, innerDepth);
          }
        },
        CallExpression(inner) {
          const callee = calleeName(inner.node);
          if (callee) calls.push(callee);
        },
        OptionalCallExpression(inner) {
          const callee = calleeName(inner.node);
          if (callee) calls.push(callee);
        },
        NewExpression(inner) {
          const callee = calleeName(inner.node);
          if (callee) calls.push(callee);
        },
      });

      const bodyLines = lines.slice(startLine - 1, endLine).filter((line) => line.trim()).length;

      functions.push({
        id: `fn-${startLine}-${name}`,
        name,
        kind,
        startLine,
        endLine,
        params: path.node.params.length,
        isAsync: Boolean((path.node as { async?: boolean }).async),
        isExported: isExportedFunction(functionPath),
        cyclomatic,
        depth,
        loc: bodyLines,
        calls,
        recursive: calls.includes(name) || calls.includes(name.split(".").pop() || name),
      });
    },
  });

  functions.sort((left, right) => left.startLine - right.startLine);

  const callGraph: Record<string, string[]> = {};
  const declaredNames = new Set(functions.map((unit) => unit.name.split(".").pop() as string));
  for (const unit of functions) {
    callGraph[unit.name] = [...new Set(unit.calls.filter((call) => declaredNames.has(call)))];
  }
  const calledNames = new Set(Object.values(callGraph).flat());
  const entryPoints = functions
    .filter((unit) => unit.isExported || !calledNames.has(unit.name.split(".").pop() as string))
    .map((unit) => unit.name);

  return {
    language: detectLanguage(code),
    totalLines: lines.length,
    codeLines: Math.max(0, codeLines),
    commentLines,
    functions,
    classes,
    imports,
    exports: exports.filter(Boolean),
    cyclomatic: programCyclomatic,
    maxDepth: programMaxDepth,
    maintainability: maintainabilityScore({
      codeLines: Math.max(1, codeLines),
      commentLines,
      cyclomatic: programCyclomatic,
      maxDepth: programMaxDepth,
    }),
    callGraph,
    entryPoints,
    origin: "ast",
  };
}

/* ------------------------------------------------------------------ *
 * Semantic detectors
 * ------------------------------------------------------------------ */

const CATEGORY_CUE: Record<NonNullable<Finding["category"]>, string> = {
  correctness: "The steady groove collapses into a syncopated, detuned stumble at the affected line.",
  security: "A bitcrushed, off-grid hit knocks the main theme sideways before a short tape-stop.",
  performance: "The rhythm drags and doubles back on itself, so repeated waiting becomes audible.",
  maintainability: "The phrase overstays its bar and the harmony thickens until the section resolves.",
  style: "A microtonal pulse nudges the line slightly off-beat.",
};

function finding(input: Omit<Finding, "musicalCue"> & { musicalCue?: string }): Finding {
  return {
    ...input,
    musicalCue: input.musicalCue || CATEGORY_CUE[input.category || "correctness"],
  };
}

/** Names in this file that are known to hand back a promise. */
function promiseReturningNames(ast: Ast): Set<string> {
  const names = new Set<string>();
  const returnsPromise = (annotation: t.Node | null | undefined) => {
    if (!annotation) return false;
    if (t.isTSTypeAnnotation(annotation)) return returnsPromise(annotation.typeAnnotation);
    return t.isTSTypeReference(annotation) && t.isIdentifier(annotation.typeName) && annotation.typeName.name === "Promise";
  };

  traverseAst(ast, {
    enter(path) {
      const node = path.node;
      if (t.isTSDeclareFunction(node) && node.id && returnsPromise(node.returnType)) {
        names.add(node.id.name);
        return;
      }
      if (t.isTSDeclareMethod(node) && returnsPromise(node.returnType)) {
        const name = keyName(node.key);
        if (name) names.add(name);
        return;
      }
      if (!isFunctionNode(node)) return;
      const isAsync = Boolean((node as { async?: boolean }).async);
      if (!isAsync && !returnsPromise((node as { returnType?: t.Node | null }).returnType)) return;
      const { name } = functionName(path as NodePath<FunctionNode>);
      names.add(name);
      const short = name.split(".").pop();
      if (short) names.add(short);
    },
  });

  return names;
}

/** True when the promise produced here is awaited, returned, chained, or explicitly discarded. */
function promiseIsHandled(path: NodePath<t.CallExpression>) {
  let current: NodePath | null = path.parentPath;
  let hops = 0;
  while (current && hops < 6) {
    const node = current.node;
    if (t.isAwaitExpression(node) || t.isReturnStatement(node) || t.isYieldExpression(node)) return true;
    if (t.isUnaryExpression(node) && node.operator === "void") return true;
    if (t.isArrowFunctionExpression(node) && node.body === path.node) return true;
    if (t.isMemberExpression(node) || t.isOptionalMemberExpression(node)) {
      const property = keyName(node.property);
      if (property === "then" || property === "catch" || property === "finally") return true;
      // `payment.id` on an unresolved promise is exactly the bug we want to keep reporting.
      return false;
    }
    if (t.isCallExpression(node)) {
      const callee = calleeName(node);
      if (callee === "all" || callee === "allSettled" || callee === "race" || callee === "any") return true;
    }
    if (t.isArrayExpression(node) || t.isConditionalExpression(node) || t.isLogicalExpression(node)) {
      current = current.parentPath;
      hops += 1;
      continue;
    }
    if (t.isVariableDeclarator(node) || t.isExpressionStatement(node) || t.isAssignmentExpression(node)) return false;
    current = current.parentPath;
    hops += 1;
  }
  return false;
}

function enclosingFunctionName(path: NodePath): string | undefined {
  const parent = path.getFunctionParent();
  if (!parent) return undefined;
  return functionName(parent as NodePath<FunctionNode>).name;
}

const MAX_COMPLEXITY = 10;
const MAX_FUNCTION_LOC = 60;
const MAX_NESTING = 4;

/**
 * Everything static analysis can prove about the program beyond name resolution.
 * Findings are returned in severity-relevant order; the caller dedupes and truncates.
 */
export function detectSemanticIssues(code: string, structure?: ProgramStructure | null): Finding[] {
  if (!isParseableLanguage(code)) return [];
  const ast = parseSource(code);
  if (!ast) return [];

  const findings: Finding[] = [];
  const asyncNames = promiseReturningNames(ast);
  const floatingByFunction = new Map<string, { lines: Set<number>; callees: Set<string> }>();
  const varLines = new Set<number>();

  traverseAst(ast, {
    CallExpression(path) {
      const callee = calleeName(path.node);
      if (!callee) return;

      if (callee === "eval" && t.isIdentifier(path.node.callee)) {
        findings.push(finding({
          id: "unsafe-eval",
          title: "Dynamic code execution",
          severity: "critical",
          category: "security",
          line: lineOf(path.node),
          lines: [lineOf(path.node)],
          functionName: enclosingFunctionName(path),
          explanation: "eval executes a runtime string as code, so any value that reaches it becomes executable program text.",
          suggestion: "Replace eval with explicit parsing and a narrow allowlist of permitted operations.",
        }));
        return;
      }

      if (!asyncNames.has(callee)) return;
      if (promiseIsHandled(path)) return;
      const owner = enclosingFunctionName(path) || "module scope";
      const entry = floatingByFunction.get(owner) || { lines: new Set<number>(), callees: new Set<string>() };
      entry.lines.add(lineOf(path.node));
      entry.callees.add(callee);
      floatingByFunction.set(owner, entry);
    },

    NewExpression(path) {
      if (t.isIdentifier(path.node.callee) && path.node.callee.name === "Function") {
        findings.push(finding({
          id: `unsafe-function-constructor-${lineOf(path.node)}`,
          title: "Code built from a string at runtime",
          severity: "critical",
          category: "security",
          line: lineOf(path.node),
          lines: [lineOf(path.node)],
          functionName: enclosingFunctionName(path),
          explanation: "new Function compiles a string into executable code with the same risk profile as eval.",
          suggestion: "Build the behaviour with real functions or a data-driven lookup instead of generated source.",
        }));
      }
    },

    AwaitExpression(path) {
      const loop = path.findParent((parent) =>
        parent.isForStatement() || parent.isForOfStatement() || parent.isForInStatement()
        || parent.isWhileStatement() || parent.isDoWhileStatement());
      if (!loop) return;
      // An await inside a nested callable belongs to that callable, not to this loop.
      if (path.getFunctionParent()?.node !== loop.getFunctionParent()?.node) return;
      findings.push(finding({
        id: `await-in-loop-${lineOf(path.node)}`,
        title: "Sequential await inside a loop",
        severity: "medium",
        category: "performance",
        line: lineOf(path.node),
        lines: [lineOf(path.node)],
        functionName: enclosingFunctionName(path),
        explanation: "Each iteration waits for the previous one, so the loop runs in serial and total latency scales with the collection size.",
        suggestion: "Collect the promises and await them together with Promise.all, unless the iterations genuinely depend on each other.",
      }));
    },

    VariableDeclaration(path) {
      if (path.node.kind === "var") varLines.add(lineOf(path.node));
    },

    BinaryExpression(path) {
      const { operator, left, right } = path.node;
      if (operator !== "==" && operator !== "!=") return;
      // `x == null` is the deliberate, idiomatic nullish check; leave it alone.
      if (t.isNullLiteral(left) || t.isNullLiteral(right)) return;
      findings.push(finding({
        id: `coercive-equality-${lineOf(path.node)}`,
        title: "Coercive equality changes the comparison",
        severity: "low",
        category: "correctness",
        line: lineOf(path.node),
        lines: [lineOf(path.node)],
        functionName: enclosingFunctionName(path),
        explanation: `“${operator}” coerces both operands before comparing, so control flow can disagree with the apparent types.`,
        suggestion: `Use “${operator === "==" ? "===" : "!=="}” unless the coercion is deliberate and documented.`,
      }));
    },

    CatchClause(path) {
      if (path.node.body.body.length > 0) return;
      if (path.node.body.leadingComments?.length || path.node.body.innerComments?.length) return;
      findings.push(finding({
        id: `silent-catch-${lineOf(path.node)}`,
        title: "Failure is silently discarded",
        severity: "medium",
        category: "correctness",
        line: lineOf(path.node),
        lines: [lineOf(path.node)],
        functionName: enclosingFunctionName(path),
        explanation: "The empty catch block hides operational failures, so the success path reports success even when the work did not happen.",
        suggestion: "Return a typed failure, log the error, or rethrow after recovery.",
      }));
    },

    BlockStatement(path) {
      const body = path.node.body;
      const terminatorIndex = body.findIndex((statement) =>
        t.isReturnStatement(statement) || t.isThrowStatement(statement)
        || t.isBreakStatement(statement) || t.isContinueStatement(statement));
      if (terminatorIndex === -1 || terminatorIndex === body.length - 1) return;
      const dead = body.slice(terminatorIndex + 1).filter((statement) =>
        !t.isFunctionDeclaration(statement) && !t.isVariableDeclaration(statement));
      if (!dead.length) return;
      const deadLines = dead.map(lineOf);
      findings.push(finding({
        id: `unreachable-code-${deadLines[0]}`,
        title: "Unreachable statements",
        severity: "medium",
        category: "correctness",
        line: deadLines[0],
        lines: deadLines,
        functionName: enclosingFunctionName(path),
        explanation: "Control flow always leaves the block before these statements, so they can never run.",
        suggestion: "Delete the dead statements or move them above the return, throw, break, or continue.",
      }));
    },
  });

  const conditionAssignments = (node: t.Node | null | undefined, host: NodePath) => {
    if (!t.isAssignmentExpression(node) || node.operator !== "=") return;
    findings.push(finding({
      id: `assignment-in-condition-${lineOf(node)}`,
      title: "Assignment used as a condition",
      severity: "high",
      category: "correctness",
      line: lineOf(node),
      lines: [lineOf(node)],
      functionName: enclosingFunctionName(host),
      explanation: "The test assigns instead of comparing, so the branch is decided by the assigned value rather than by an equality check.",
      suggestion: "Use === for the comparison, or hoist the assignment above the condition if it is intentional.",
    }));
  };

  traverseAst(ast, {
    IfStatement(path) { conditionAssignments(path.node.test, path); },
    WhileStatement(path) { conditionAssignments(path.node.test, path); },
    DoWhileStatement(path) { conditionAssignments(path.node.test, path); },
    ConditionalExpression(path) { conditionAssignments(path.node.test, path); },
  });

  // Unused locals — function scope only. Unused module-level bindings are usually
  // the file's public surface or a REPL-style demo, and flagging them is noise.
  traverseAst(ast, {
    VariableDeclarator(path) {
      if (!t.isIdentifier(path.node.id)) return;
      if (!path.getFunctionParent()) return;
      // Only this declaration's own export matters. Walking further up would find the
      // enclosing exported function and silently disable the check inside it.
      if (path.parentPath.parentPath?.isExportNamedDeclaration()) return;
      const name = path.node.id.name;
      if (name.startsWith("_")) return;
      const binding = path.scope.getBinding(name);
      if (!binding || binding.referenced) return;
      findings.push(finding({
        id: `unused-binding-${name}-${lineOf(path.node)}`,
        title: `Unused local: ${name}`,
        severity: "low",
        category: "maintainability",
        line: lineOf(path.node),
        lines: [lineOf(path.node)],
        functionName: enclosingFunctionName(path),
        explanation: `“${name}” is declared but never read, so the work that produces it is either dead or the wrong binding is being used downstream.`,
        suggestion: `Remove “${name}” or wire it into the code that was meant to consume it.`,
      }));
    },
  });

  for (const [owner, entry] of floatingByFunction) {
    const lines = [...entry.lines].sort((left, right) => left - right);
    const callees = [...entry.callees];
    const calleeCopy = callees.length === 1 ? `“${callees[0]}”` : callees.map((name) => `“${name}”`).join(", ");
    findings.push(finding({
      id: `floating-promise-${owner}-${lines[0]}`,
      title: lines.length === 1 ? "Promise used before it resolves" : "Promises used before they resolve",
      severity: "high",
      category: "correctness",
      line: lines[0],
      lines,
      functionName: owner === "module scope" ? undefined : owner,
      explanation: `${calleeCopy} returns a promise that is never awaited on ${lines.length === 1 ? `line ${lines[0]}` : `lines ${lines.join(", ")}`}, so the value read here is the promise itself and any failure it produces is unhandled.`,
      suggestion: "Await the call (or chain .then/.catch) before using the result, so the value and its errors are real.",
    }));
  }

  if (varLines.size) {
    const lines = [...varLines].sort((left, right) => left - right).slice(0, 8);
    findings.push(finding({
      id: `legacy-var-${lines[0]}`,
      title: "Function-scoped var declarations",
      severity: "low",
      category: "style",
      line: lines[0],
      lines,
      explanation: "var hoists to the enclosing function and can be redeclared, which makes the binding's lifetime wider than the block it appears in.",
      suggestion: "Use const by default and let where reassignment is required.",
    }));
  }

  const units = structure?.functions?.length ? structure.functions : analyzeProgramStructure(code)?.functions || [];
  for (const unit of units) {
    if (unit.cyclomatic > MAX_COMPLEXITY) {
      findings.push(finding({
        id: `high-complexity-${unit.id}`,
        title: `${unit.name} has ${unit.cyclomatic} independent paths`,
        severity: unit.cyclomatic > 18 ? "medium" : "low",
        category: "maintainability",
        line: unit.startLine,
        lines: [unit.startLine],
        functionName: unit.name,
        explanation: `Cyclomatic complexity of ${unit.cyclomatic} means at least ${unit.cyclomatic} distinct paths need coverage before this function is understood or safely changed.`,
        suggestion: "Extract the independent branches into named helpers so each one can be read and tested on its own.",
      }));
    }
    if (unit.depth > MAX_NESTING) {
      findings.push(finding({
        id: `deep-nesting-${unit.id}`,
        title: `${unit.name} nests ${unit.depth} levels deep`,
        severity: "low",
        category: "maintainability",
        line: unit.startLine,
        lines: [unit.startLine],
        functionName: unit.name,
        explanation: "Deep nesting hides the happy path underneath its guards, so the intended behaviour is the hardest part of the function to find.",
        suggestion: "Invert the guards and return early to flatten the body.",
      }));
    }
    if (unit.loc > MAX_FUNCTION_LOC) {
      findings.push(finding({
        id: `long-function-${unit.id}`,
        title: `${unit.name} spans ${unit.loc} lines`,
        severity: "low",
        category: "maintainability",
        line: unit.startLine,
        lines: [unit.startLine],
        functionName: unit.name,
        explanation: "A function this long usually holds several responsibilities that change for different reasons and at different times.",
        suggestion: "Split the distinct responsibilities into separate functions with names that describe each one.",
      }));
    }
  }

  const severityRank: Record<Severity, number> = { critical: 0, high: 1, medium: 2, low: 3 };
  return findings.sort((left, right) =>
    severityRank[left.severity] - severityRank[right.severity] || left.line - right.line);
}
