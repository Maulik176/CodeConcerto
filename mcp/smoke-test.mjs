import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const client = new Client({ name: "codeconcerto-smoke-test", version: "1.0.0" });
const transport = new StdioClientTransport({
  command: process.execPath,
  args: ["mcp/server.mjs"],
  cwd: process.cwd(),
});
const midiDirectory = mkdtempSync(join(tmpdir(), "codeconcerto-mcp-"));
const midiPath = join(midiDirectory, "smoke-test.mid");

try {
  await client.connect(transport);
  const available = await client.listTools();
  assert.deepEqual(
    available.tools.map((tool) => tool.name).sort(),
    ["analyze_structure", "compare_code_musically", "export_midi", "sonify_code", "sonify_git_diff"],
  );

  const result = await client.callTool({
    name: "compare_code_musically",
    arguments: {
      before: "function add(a, b) { return a + b; }",
      after: "class Calculator { add(a, b) { return a + b; } }",
      style: "electronic",
    },
  });
  assert.equal(result.isError, undefined);
  assert.ok(result.structuredContent.diff.added > 0);
  assert.ok(result.structuredContent.diff.deleted > 0);
  assert.equal(result.structuredContent.style, "Electronic");

  const unresolvedResult = await client.callTool({
    name: "analyze_structure",
    arguments: {
      code: `function fibonacci(n) {
  if (n <= 1) return n;
  let a = 0, b = 1;
  for (let i = 2; i <= n; i++) {
    const next = a + b;
    a = b;
    b = slow;
  }
  return b;
}`,
    },
  });
  assert.equal(unresolvedResult.structuredContent.semanticRisks.length, 1);
  assert.equal(unresolvedResult.structuredContent.semanticRisks[0].line, 7);
  assert.match(unresolvedResult.structuredContent.semanticRisks[0].title, /Unresolved identifier: slow/);

  const midiResult = await client.callTool({
    name: "export_midi",
    arguments: {
      code: "function fibonacci(n) { if (n < 2) return n; return fibonacci(n - 1) + fibonacci(n - 2); }",
      style: "jazz",
      outputPath: midiPath,
    },
  });
  assert.equal(midiResult.isError, undefined);
  assert.ok(existsSync(midiPath));
  assert.ok(statSync(midiPath).size > 32);
  console.log("CodeConcerto MCP: 5 tools discovered, unresolved-reference analysis passed, diff sonification passed, and MIDI export is valid.");
} finally {
  await client.close();
  rmSync(midiDirectory, { recursive: true, force: true });
}
