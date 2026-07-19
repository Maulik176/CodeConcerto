export type Severity = "critical" | "high" | "medium" | "low";

export type Finding = {
  id: string;
  title: string;
  severity: Severity;
  line: number;
  lines?: number[];
  explanation: string;
  suggestion: string;
  musicalCue: string;
};

export type ReviewResult = {
  summary: string;
  riskScore: number;
  complexity: number;
  key: string;
  tempo: number;
  findings: Finding[];
  patchedCode: string;
  musicalNarrative: string;
  source: "openai" | "local";
};

export const SAMPLE_BUGGY = `type Order = {
  id: string;
  items: Array<{ price: number }>;
};

declare function chargeCard(total: number): Promise<{ id: string }>;
declare function saveReceipt(orderId: string, paymentId: string): Promise<void>;

export async function checkout(order: Order) {
  const total = order.items.reduce((sum, item) => sum + item.price, 0);
  const payment = chargeCard(total);
  saveReceipt(order.id, payment.id);

  return { status: "paid", receipt: payment.id };
}`;

export const SAMPLE_FIXED = `type Order = {
  id: string;
  items: Array<{ price: number }>;
};

declare function chargeCard(total: number): Promise<{ id: string }>;
declare function saveReceipt(orderId: string, paymentId: string): Promise<void>;

export async function checkout(order: Order) {
  const total = order.items.reduce((sum, item) => sum + item.price, 0);
  const payment = await chargeCard(total);
  await saveReceipt(order.id, payment.id);

  return { status: "paid", receipt: payment.id };
}`;

const lineOf = (code: string, needle: string) => {
  const line = code.split("\n").findIndex((candidate) => candidate.includes(needle));
  return Math.max(1, line + 1);
};

const replaceFirst = (value: string, search: string, replacement: string) =>
  value.includes(search) ? value.replace(search, replacement) : value;

export function analyzeLocally(code: string): ReviewResult {
  const findings: Finding[] = [];
  const lines = code.split("\n");
  const branchCount = (code.match(/\b(if|else|switch|case|for|while|catch)\b/g) || []).length;
  const maxIndent = lines.reduce((max, line) => {
    const spaces = line.match(/^\s*/)?.[0].length || 0;
    return Math.max(max, Math.floor(spaces / 2));
  }, 0);
  const complexity = Math.min(96, 14 + branchCount * 8 + maxIndent * 6 + Math.floor(lines.length / 2));
  let patchedCode = code;

  const unawaitedPayment = /const\s+payment\s*=\s*(?!await\s+)chargeCard\s*\(/.test(code);
  if (unawaitedPayment) {
    const paymentLine = lineOf(code, "const payment");
    findings.push({
      id: "async-payment-race",
      title: "Payment promise used before resolution",
      severity: "high",
      line: paymentLine,
      explanation:
        "chargeCard returns before the payment has resolved, so payment.id is read from a Promise and the receipt can be saved with an undefined identifier.",
      suggestion: "Await the payment before reading its id, then await the receipt write.",
      musicalCue: "A bitcrushed, off-beat stumble bends the checkout motif before a brief tape-stop.",
    });
    patchedCode = replaceFirst(patchedCode, "const payment = chargeCard(", "const payment = await chargeCard(");
    patchedCode = replaceFirst(patchedCode, "  saveReceipt(", "  await saveReceipt(");
  }

  if (/\beval\s*\(/.test(code)) {
    findings.push({
      id: "unsafe-eval",
      title: "Dynamic code execution",
      severity: "critical",
      line: lineOf(code, "eval("),
      explanation: "eval executes untrusted strings as code and can turn input handling into arbitrary execution.",
      suggestion: "Replace eval with explicit parsing and a narrow allowlist of operations.",
      musicalCue: "Detuned digital hits knock the main theme off-grid before a brief scratch gesture.",
    });
  }

  if (/catch\s*(\([^)]*\))?\s*{\s*}/s.test(code)) {
    findings.push({
      id: "silent-catch",
      title: "Failure is silently discarded",
      severity: "medium",
      line: lineOf(code, "catch"),
      explanation: "The empty catch block hides operational failures and makes the success path unreliable.",
      suggestion: "Return a typed failure or record the error before recovery.",
      musicalCue: "A broken, syncopated loop stutters where the phrase should resolve.",
    });
  }

  if (/[^=]==[^=]/.test(code)) {
    findings.push({
      id: "coercive-equality",
      title: "Coercive equality changes the comparison",
      severity: "low",
      line: lineOf(code, "=="),
      explanation: "Loose equality can coerce values and make control flow disagree with the apparent types.",
      suggestion: "Use strict equality unless coercion is deliberate and documented.",
      musicalCue: "A microtonal glitch pulse nudges the uncertain branch off-beat.",
    });
    patchedCode = patchedCode.replace(/([^=])==([^=])/g, "$1===$2");
  }

  const riskScore = Math.min(
    100,
    findings.reduce((total, finding) => {
      const weight = { critical: 42, high: 31, medium: 19, low: 9 }[finding.severity];
      return total + weight;
    }, 4),
  );

  const isClean = findings.length === 0;
  return {
    summary: isClean
      ? "The program’s control flow and references resolve cleanly."
      : `${findings.length} semantic ${findings.length === 1 ? "break disturbs" : "breaks disturb"} the intended control flow.`,
    riskScore,
    complexity,
    key: isClean ? "D major" : "D minor",
    tempo: Math.min(156, 84 + complexity),
    findings,
    patchedCode,
    musicalNarrative: isClean
      ? "The program’s musical phrases resolve without a semantic warning track."
      : "The composition follows the program until a playful glitch-hop stumble marks each semantic break at its source line.",
    source: "local",
  };
}
