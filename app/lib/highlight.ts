/**
 * A small, dependency-free syntax highlighter.
 *
 * The studio's editor is a plain textarea with a highlighted layer rendered behind it —
 * the arrangement of the page depends on the caret, selection, and scroll behaviour a real
 * textarea gives for free. That rules out an editor component, and pulling in Prism or
 * Shiki to colour a few dozen lines would cost more than the rest of the client combined.
 *
 * Everything emitted here is escaped at the point of construction, so the result is safe to
 * inject even though the input is whatever the user pasted.
 */

const KEYWORDS = new Set([
  "abstract", "as", "async", "await", "break", "case", "catch", "class", "const", "continue",
  "declare", "def", "default", "delete", "do", "elif", "else", "enum", "export", "extends",
  "finally", "fn", "for", "from", "func", "function", "get", "if", "impl", "implements",
  "import", "in", "instanceof", "interface", "is", "let", "match", "mut", "new", "of", "package",
  "private", "protected", "public", "pub", "raise", "readonly", "return", "satisfies", "set",
  "static", "struct", "super", "switch", "this", "throw", "try", "type", "typeof", "use", "var",
  "void", "where", "while", "with", "yield",
]);

const LITERALS = new Set([
  "true", "false", "null", "undefined", "None", "True", "False", "NaN", "Infinity", "self",
]);

const TYPES = new Set([
  "Array", "Boolean", "Date", "Error", "Map", "Number", "Object", "Promise", "Record", "RegExp",
  "Set", "String", "Symbol", "WeakMap", "any", "bigint", "boolean", "never", "number", "string",
  "unknown", "int", "float", "str", "bool", "usize", "i32", "i64", "f64",
]);

const TOKEN_PATTERN = new RegExp(
  [
    "(/\\*[\\s\\S]*?\\*/|//[^\\n]*|#[^\\n]*)", // 1 comment
    "(\"(?:[^\"\\\\\\n]|\\\\.)*\"?|'(?:[^'\\\\\\n]|\\\\.)*'?|`(?:[^`\\\\]|\\\\.)*`?)", // 2 string
    "(\\b\\d[\\w.]*\\b)", // 3 number
    "([A-Za-z_$][\\w$]*)", // 4 word
  ].join("|"),
  "g",
);

const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ESCAPES[character]);
}

/** Highlighted HTML for a source string. Every emitted character is escaped. */
export function highlightCode(code: string): string {
  let result = "";
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  TOKEN_PATTERN.lastIndex = 0;

  while ((match = TOKEN_PATTERN.exec(code))) {
    const [text, comment, string, numeric, word] = match;
    result += escapeHtml(code.slice(lastIndex, match.index));
    lastIndex = match.index + text.length;

    if (comment) {
      result += `<span class="tok-comment">${escapeHtml(comment)}</span>`;
    } else if (string) {
      result += `<span class="tok-string">${escapeHtml(string)}</span>`;
    } else if (numeric) {
      result += `<span class="tok-number">${escapeHtml(numeric)}</span>`;
    } else if (word) {
      const nextCharacter = code.slice(lastIndex).match(/^\s*(.)/)?.[1];
      let className = "";
      if (KEYWORDS.has(word)) className = "tok-keyword";
      else if (LITERALS.has(word)) className = "tok-literal";
      else if (TYPES.has(word) || /^[A-Z][A-Za-z0-9]*$/.test(word)) className = "tok-type";
      else if (nextCharacter === "(") className = "tok-fn";
      result += className ? `<span class="${className}">${escapeHtml(word)}</span>` : escapeHtml(word);
    }
  }

  result += escapeHtml(code.slice(lastIndex));
  return result;
}

/**
 * Highlighted HTML split per line, so the editor can decorate individual lines
 * (active playback line, findings) without re-tokenising the file for each one.
 *
 * Multi-line tokens are closed at the end of each line and reopened on the next, which
 * keeps every line independently valid markup.
 */
export function highlightLines(code: string): string[] {
  const html = highlightCode(code);
  const lines: string[] = [];
  let open: string | null = null;

  for (const line of html.split("\n")) {
    const prefix = open ? `<span class="${open}">` : "";
    let depth: number = open ? 1 : 0;
    let current: string | null = open;
    const openPattern = /<span class="([\w-]+)">|<\/span>/g;
    let openMatch: RegExpExecArray | null;
    while ((openMatch = openPattern.exec(line))) {
      if (openMatch[1]) {
        depth += 1;
        current = openMatch[1];
      } else {
        depth -= 1;
        if (depth <= 0) current = null;
      }
    }
    const suffix = depth > 0 ? "</span>" : "";
    lines.push(`${prefix}${line}${suffix}` || "&nbsp;");
    open = depth > 0 ? current : null;
  }

  return lines;
}
