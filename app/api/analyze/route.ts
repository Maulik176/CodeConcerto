import { analyzeLocally, type ReviewResult } from "../../lib/concerto";
import { augmentReviewWithStaticAnalysis } from "../../lib/static-analysis";

export const runtime = "edge";

const OPENAI_REVIEW_TIMEOUT_MS = 12_000;

const reviewSchema = {
  type: "object",
  additionalProperties: false,
  required: [
    "summary",
    "riskScore",
    "complexity",
    "key",
    "tempo",
    "findings",
    "patchedCode",
    "musicalNarrative",
  ],
  properties: {
    summary: { type: "string" },
    riskScore: { type: "integer", minimum: 0, maximum: 100 },
    complexity: { type: "integer", minimum: 0, maximum: 100 },
    key: { type: "string" },
    tempo: { type: "integer", minimum: 60, maximum: 180 },
    findings: {
      type: "array",
      maxItems: 12,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "title", "severity", "line", "explanation", "suggestion", "musicalCue"],
        properties: {
          id: { type: "string" },
          title: { type: "string" },
          severity: { type: "string", enum: ["critical", "high", "medium", "low"] },
          line: { type: "integer", minimum: 1 },
          explanation: { type: "string" },
          suggestion: { type: "string" },
          musicalCue: { type: "string" },
        },
      },
    },
    patchedCode: { type: "string" },
    musicalNarrative: { type: "string" },
  },
} as const;

function outputText(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const output = (payload as { output?: Array<{ content?: Array<{ type?: string; text?: string }> }> }).output;
  for (const item of output || []) {
    for (const content of item.content || []) {
      if (content.type === "output_text" && content.text) return content.text;
    }
  }
  return null;
}

function sameRootCause(deterministic: ReviewResult["findings"][number], candidate: ReviewResult["findings"][number]) {
  if (deterministic.line === candidate.line) return true;
  const text = `${candidate.title} ${candidate.explanation} ${candidate.suggestion}`.toLowerCase();
  if (deterministic.id === "async-payment-race") return /payment|receipt|promise|await/.test(text);
  if (deterministic.id === "unsafe-eval") return /\beval\b|dynamic code/.test(text);
  if (deterministic.id === "silent-catch") return /catch|discarded error|swallowed error/.test(text);
  if (deterministic.id === "coercive-equality") return /loose equality|coercive equality|type coercion/.test(text);
  if (deterministic.id.startsWith("syntax-error-")) return /syntax|parse/.test(text);
  if (deterministic.id.startsWith("unresolved-reference-")) {
    const name = deterministic.title.replace(/^Unresolved identifier:\s*/i, "").toLowerCase();
    return text.includes(name) && /unresolved|undeclared|not defined|referenceerror/.test(text);
  }
  return false;
}

function reconcileFindings(aiFindings: ReviewResult["findings"], deterministicFindings: ReviewResult["findings"]) {
  const consumedAiFindings = new Set<number>();
  const verified = deterministicFindings.map((deterministic) => {
    const matches = aiFindings
      .map((candidate, index) => ({ candidate, index }))
      .filter(({ candidate }) => sameRootCause(deterministic, candidate));
    for (const { index } of matches) consumedAiFindings.add(index);
    const primary = matches.find(({ candidate }) => candidate.line === deterministic.line)?.candidate || matches[0]?.candidate;
    return primary
      ? {
          ...deterministic,
          explanation: primary.explanation,
          suggestion: primary.suggestion,
          musicalCue: primary.musicalCue,
        }
      : deterministic;
  });
  const contextual = aiFindings.filter((_, index) => !consumedAiFindings.has(index));
  return [...verified, ...contextual].slice(0, 12);
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { code?: unknown } | null;
  const code = typeof body?.code === "string" ? body.code.slice(0, 14_000) : "";
  if (!code.trim()) {
    return Response.json({ error: "Paste some JavaScript or TypeScript first." }, { status: 400 });
  }

  const fallback = augmentReviewWithStaticAnalysis(analyzeLocally(code), code);
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return Response.json(fallback);

  try {
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      signal: AbortSignal.timeout(OPENAI_REVIEW_TIMEOUT_MS),
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-5.6-terra",
        reasoning: { effort: "low" },
        input: [
          {
            role: "developer",
            content:
              "You are CodeConcerto's semantic code reviewer and musical dramaturg. Review JavaScript or TypeScript for correctness, unresolved identifiers, async control-flow, data integrity, and security. An identifier read without a declaration, import, parameter, or standard runtime-global binding is a high-severity finding because it can throw ReferenceError. Return precise line numbers. Keep the patch minimal and behavior-preserving. Musical cues should describe a playful, low-stress glitch-hop transition at each affected line: the steady beat collapses into a syncopated stumble with detuned digital synths, bitcrushed texture, microtonal pitch, and a brief tape-stop or scratch gesture so the user can pause, inspect the highlighted finding, repair it, and sonify again.",
          },
          {
            role: "user",
            content: `Review this source and return the structured score.\n\n${code}`,
          },
        ],
        text: {
          format: {
            type: "json_schema",
            name: "code_concerto_review",
            strict: true,
            schema: reviewSchema,
          },
        },
      }),
    });

    if (!response.ok) return Response.json(fallback);
    const payload = await response.json();
    const text = outputText(payload);
    if (!text) return Response.json(fallback);
    const review = JSON.parse(text) as Omit<ReviewResult, "source">;
    const findings = reconcileFindings(review.findings, fallback.findings);
    const deterministicCorrection = review.patchedCode === code && fallback.patchedCode !== code;
    const summary = findings.length === 0
      ? "The program’s control flow and references resolve cleanly."
      : `${findings.length} semantic ${findings.length === 1 ? "break disturbs" : "breaks disturb"} the intended control flow.`;
    return Response.json({
      ...review,
      summary,
      riskScore: Math.max(review.riskScore, fallback.riskScore),
      // Structure and code-health notes are proved locally, so they are never taken
      // from the model — the deterministic pass owns them in both branches.
      complexity: fallback.complexity,
      structure: fallback.structure,
      advisories: fallback.advisories,
      key: findings.length > 0 ? fallback.key : review.key,
      findings,
      patchedCode: deterministicCorrection ? fallback.patchedCode : review.patchedCode,
      musicalNarrative: findings.length > 0 ? review.musicalNarrative : fallback.musicalNarrative,
      source: "openai" satisfies ReviewResult["source"],
    });
  } catch {
    return Response.json(fallback);
  }
}
