/**
 * Language detection and the tonal signature each language is given.
 *
 * Kept separate from ./music.ts so the structural parsers can identify a language
 * without importing the composer, and the composer can import the parsers without
 * either side forming a cycle.
 */

/** Every language gets its own tonal centre, so a file announces what it is written in. */
const LANGUAGE_SIGNATURES: Record<string, { key: string; rootMidi: number }> = {
  JavaScript: { key: "C", rootMidi: 60 },
  TypeScript: { key: "D", rootMidi: 62 },
  Python: { key: "F", rootMidi: 65 },
  Rust: { key: "E", rootMidi: 64 },
  Go: { key: "G", rootMidi: 67 },
  Java: { key: "A", rootMidi: 69 },
};

export function detectLanguage(code: string) {
  if (/interface\s+\w+|:\s*(string|number|boolean)|import\s+type/.test(code)) return "TypeScript";
  if (/\bdef\s+\w+|\bprint\(|:\s*$/.test(code)) return "Python";
  if (/\bfn\s+\w+|\blet\s+mut\b|\bimpl\s+/.test(code)) return "Rust";
  if (/\bfunc\s+\w+|\bpackage\s+main\b|:=/.test(code)) return "Go";
  if (/public\s+(static\s+)?class|System\.out/.test(code)) return "Java";
  return "JavaScript";
}

export function getLanguageSignature(code: string) {
  const language = detectLanguage(code);
  return { language, ...(LANGUAGE_SIGNATURES[language] || LANGUAGE_SIGNATURES.JavaScript) };
}
