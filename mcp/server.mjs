#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import * as z from "zod/v4";
import { analyzeLocally } from "../app/lib/concerto.ts";
import { augmentReviewWithStaticAnalysis } from "../app/lib/static-analysis.ts";
import { maintainabilityBand } from "../app/lib/maintainability.ts";
import {
  MUSIC_STYLES,
  analyzeCodeProfile,
  composeCode,
  composeDiff,
  createMidiFile,
  getLanguageSignature,
} from "../app/lib/music.ts";

const styles = ["classical", "electronic", "ambient", "jazz", "rock"];
const styleSchema = z.enum(styles).default("classical");

const analyzeCode = (code) => augmentReviewWithStaticAnalysis(analyzeLocally(code), code);

function compositionSummary(composition) {
  return {
    title: composition.title,
    language: composition.language,
    style: MUSIC_STYLES[composition.style].label,
    tempo: composition.tempo,
    key: `${composition.key} ${composition.scale}`,
    progression: composition.progression,
    complexity: composition.complexity,
    durationSeconds: Number(composition.duration.toFixed(2)),
    notes: composition.noteCount,
    tracks: composition.tracks.map((track) => ({
      name: track.name,
      role: track.detail,
      notes: track.notes.length,
    })),
    sections: (composition.sections || []).map((section) => ({
      function: section.name,
      lines: `${section.startLine}-${section.endLine}`,
      startsAtSeconds: Number(section.startTime.toFixed(2)),
      endsAtSeconds: Number(section.endTime.toFixed(2)),
      cyclomatic: section.cyclomatic,
      recursive: section.recursive,
      motifDegrees: section.motif,
    })),
    interpretation: composition.interpretation,
    ...(composition.diffStats ? { diff: composition.diffStats } : {}),
  };
}

function textResult(value) {
  return {
    content: [{ type: "text", text: JSON.stringify(value, null, 2) }],
    structuredContent: value,
  };
}

function analyzeStructure(code) {
  const signature = getLanguageSignature(code);
  const profile = analyzeCodeProfile(code);
  const review = analyzeCode(code);
  const structure = review.structure;

  return {
    language: signature.language,
    languageKey: signature.key,
    lines: profile.lines,
    functions: profile.functions,
    classes: profile.classes,
    loops: profile.loops,
    conditionals: profile.conditionals,
    variables: profile.variables,
    comments: profile.comments,
    nestingDepth: profile.nestingDepth,
    complexity: review.complexity,
    ...(structure
      ? {
        parsed: {
          origin: structure.origin,
          cyclomatic: structure.cyclomatic,
          maxDepth: structure.maxDepth,
          maintainability: structure.maintainability,
          maintainabilityBand: maintainabilityBand(structure.maintainability),
          codeLines: structure.codeLines,
          commentLines: structure.commentLines,
          imports: structure.imports,
          exports: structure.exports,
          entryPoints: structure.entryPoints,
          callGraph: structure.callGraph,
          units: structure.functions.map((unit) => ({
            name: unit.name,
            kind: unit.kind,
            lines: `${unit.startLine}-${unit.endLine}`,
            params: unit.params,
            isAsync: unit.isAsync,
            isExported: unit.isExported,
            cyclomatic: unit.cyclomatic,
            nesting: unit.depth,
            loc: unit.loc,
            recursive: unit.recursive,
            calls: unit.calls,
          })),
        },
      }
      : {}),
    semanticRisks: review.findings.map((finding) => ({
      line: finding.line,
      lines: finding.lines,
      severity: finding.severity,
      category: finding.category,
      function: finding.functionName,
      title: finding.title,
      explanation: finding.explanation,
      suggestion: finding.suggestion,
      musicalCue: finding.musicalCue,
    })),
    codeHealth: (review.advisories || []).map((advisory) => ({
      line: advisory.line,
      severity: advisory.severity,
      category: advisory.category,
      title: advisory.title,
      suggestion: advisory.suggestion,
    })),
  };
}

function parseUnifiedDiff(diff) {
  const before = [];
  const after = [];
  for (const line of diff.split("\n")) {
    if (/^(diff --git|index |@@|--- |\+\+\+ )/.test(line)) continue;
    if (line.startsWith("+")) after.push(line.slice(1));
    else if (line.startsWith("-")) before.push(line.slice(1));
    else if (line.startsWith(" ")) {
      before.push(line.slice(1));
      after.push(line.slice(1));
    }
  }
  return { before: before.join("\n"), after: after.join("\n") };
}

const server = new McpServer({
  name: "codeconcerto",
  version: "0.2.0",
});

server.registerTool("sonify_code", {
  title: "Sonify Code",
  description: "Turn source code into a multi-track musical composition where functions, loops, branches, data, and semantic bugs become distinct musical voices.",
  inputSchema: {
    code: z.string().min(1).describe("Source code to transform into music"),
    style: styleSchema.describe("Musical style for the arrangement"),
  },
}, async ({ code, style }) => {
  const review = analyzeCode(code);
  return textResult(compositionSummary(composeCode(code, review, style)));
});

server.registerTool("analyze_structure", {
  title: "Analyze Structure",
  description: "Explain the structural and semantic features that CodeConcerto will map to melody, rhythm, harmony, bass, ambience, and playful glitch cues.",
  inputSchema: {
    code: z.string().min(1).describe("Source code to analyze"),
  },
}, async ({ code }) => textResult(analyzeStructure(code)));

server.registerTool("compare_code_musically", {
  title: "Compare Code Musically",
  description: "Compare before and after source code as music. Added lines ascend brightly; deleted lines descend through a darker register.",
  inputSchema: {
    before: z.string().describe("Code before the change"),
    after: z.string().describe("Code after the change"),
    style: styleSchema.describe("Musical style for the diff arrangement"),
  },
}, async ({ before, after, style }) => textResult(compositionSummary(composeDiff(before, after, style))));

server.registerTool("sonify_git_diff", {
  title: "Sonify Git Diff",
  description: "Read a Git working-tree, staged, or base-branch diff and turn the real code review into an ascending/descending musical arrangement.",
  inputSchema: {
    repositoryPath: z.string().default(".").describe("Path to the Git repository"),
    staged: z.boolean().default(false).describe("Use staged changes instead of unstaged changes"),
    baseRef: z.string().optional().describe("Optional base ref such as main; compares baseRef...HEAD"),
    style: styleSchema.describe("Musical style for the diff arrangement"),
  },
}, async ({ repositoryPath, staged, baseRef, style }) => {
  const args = ["-C", resolve(repositoryPath), "diff"];
  if (staged) args.push("--cached");
  if (baseRef) args.push(`${baseRef}...HEAD`);
  const result = spawnSync("git", args, { encoding: "utf8", maxBuffer: 2_000_000 });
  if (result.status !== 0) {
    return { isError: true, content: [{ type: "text", text: result.stderr.trim() || "Unable to read the Git diff." }] };
  }
  if (!result.stdout.trim()) return textResult({ message: "No matching Git changes found.", notes: 0, tracks: [] });
  const { before, after } = parseUnifiedDiff(result.stdout);
  return textResult(compositionSummary(composeDiff(before, after, style)));
});

server.registerTool("export_midi", {
  title: "Export MIDI",
  description: "Write a real multi-track MIDI file for source code or a before/after comparison so it can be edited in a DAW.",
  inputSchema: {
    code: z.string().optional().describe("Source code to export"),
    before: z.string().optional().describe("Optional code before a change"),
    after: z.string().optional().describe("Optional code after a change"),
    style: styleSchema.describe("Musical style for the MIDI arrangement"),
    outputPath: z.string().default("codeconcerto.mid").describe("Destination path for the MIDI file"),
  },
}, async ({ code, before, after, style, outputPath }) => {
  const composition = before !== undefined || after !== undefined
    ? composeDiff(before || "", after || "", style)
    : composeCode(code || "// CodeConcerto", analyzeCode(code || "// CodeConcerto"), style);
  const destination = resolve(outputPath);
  writeFileSync(destination, createMidiFile(composition));
  return textResult({
    message: "MIDI exported successfully.",
    outputPath: destination,
    ...compositionSummary(composition),
  });
});

const transport = new StdioServerTransport();
await server.connect(transport);
