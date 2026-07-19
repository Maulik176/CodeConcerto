<div align="center">

<img src="./public/og-v2.png" alt="CodeConcerto turns source code into a multi-track musical score" width="100%" />

# CodeConcerto

### Hear the bug. Fix the song.

CodeConcerto is an AI-assisted code-review studio that turns program structure into music, makes verified bugs audible at their exact source lines, and lets developers hear the composition resolve after a fix.

[![Next.js 16](https://img.shields.io/badge/Next.js-16-080907?style=flat-square&logo=next.js)](https://nextjs.org/)
[![React 19](https://img.shields.io/badge/React-19-080907?style=flat-square&logo=react)](https://react.dev/)
[![OpenAI Responses API](https://img.shields.io/badge/OpenAI-Responses_API-080907?style=flat-square&logo=openai)](https://platform.openai.com/docs/api-reference/responses)
[![Model Context Protocol](https://img.shields.io/badge/MCP-5_tools-080907?style=flat-square)](https://modelcontextprotocol.io/)
[![Tone.js](https://img.shields.io/badge/Tone.js-Sampled_audio-080907?style=flat-square)](https://tonejs.github.io/)

[Product tour](#product-tour) · [90-second judge walkthrough](#90-second-judge-walkthrough) · [Presenter clickstream](./docs/demo/DEMO_CLICKSTREAM.md) · [How it works](#how-it-works) · [Run locally](#quick-start) · [MCP tools](#mcp-integration)

</div>

> **The short version:** CodeConcerto transforms source code into a deterministic, multi-track score. Functions lead the melody, loops drive percussion, variables form the bass, and branches move the harmony. OpenAI adds contextual semantic review; verified failures bend the groove into a localized glitch-hop cue. Fix the code and the dissonant layer disappears.

## Hackathon pitch deck

**[Open the 12-slide pitch deck (PDF)](./docs/pitch/CodeConcerto-Pitch-Deck.pdf)** · [Download the editable PowerPoint / Google Slides source](./docs/pitch/CodeConcerto-Pitch-Deck.pptx)

The deck presents the product tension, code-to-score insight, working review loop, musical Git diff, hybrid OpenAI architecture, MCP surface, product readiness, and roadmap as a concise launch-style story for judges.

## Why CodeConcerto?

Code review is visually dense. A developer must scan syntax, control flow, scope, findings, and diffs through the same channel: the screen.

CodeConcerto adds a second channel—sound—without replacing conventional review. Repetition becomes rhythm, architecture becomes phrasing, and a semantic break becomes an unmistakable change in the arrangement at the same moment its source line is highlighted.

This creates a closed feedback loop:

1. **Understand** the program through a structural score.
2. **Notice** the exact moment the logic stops resolving.
3. **Inspect** the synchronized source line and explanation.
4. **Fix** the issue with a minimal AI-assisted patch.
5. **Replay** the program and hear the stable version.

## 90-second judge walkthrough

After starting the app, use this path to see the complete product story:

For the timed narration, proof points, preflight checklist, and 30-second fallback, use the **[presenter clickstream](./docs/demo/DEMO_CLICKSTREAM.md)**.

1. Keep the default **Async checkout bug** example selected.
2. Choose a musical style and click **Sonify code**.
3. Watch the piano roll and source-line highlight move together.
4. When the groove collapses into the playful glitch-hop stumble, click **Pause & inspect**.
5. Read the line-specific explanation under **Code Review and Fix**.
6. Click **Resolve with Codex & hear the fix**.
7. Compare the repaired score—the glitch track disappears and the music resolves.
8. Switch to **Diff Mode** to hear additions rise and deletions descend.
9. Export the result as a real multi-track MIDI file.

No API key is required for the included demonstration, structural composition, visualization, Diff Mode, MIDI export, or deterministic JavaScript/TypeScript findings.

## Product tour

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="./public/assets/readme/studio-overview.webp" alt="CodeConcerto composition studio with source input and a synchronized piano-roll score" width="100%" />
      <br />
      <strong>Compose and inspect</strong><br />
      Paste real source, choose a musical style, and watch every generated voice move through the synchronized score.
    </td>
    <td width="50%" valign="top">
      <img src="./public/assets/readme/diff-mode.webp" alt="CodeConcerto Diff Mode comparing before and after code with musical added and deleted tracks" width="100%" />
      <br />
      <strong>Hear a code review</strong><br />
      Diff Mode gives additions a bright ascending voice while deletions fall into a darker register.
    </td>
  </tr>
</table>

<p align="center">
  <img src="./public/assets/readme/code-review-and-fix.webp" alt="CodeConcerto Code Review and Fix panel showing a line-specific async bug, its musical meaning, and a suggested resolution" width="100%" />
  <br />
  <strong>Hear the bug. Read the cause. Apply the fix. Replay the resolution.</strong>
</p>

## What makes it different

| Capability | What CodeConcerto does |
| --- | --- |
| **Multimodal code review** | Adds an audible representation of architecture, repetition, control flow, and failure while preserving the source and written findings. |
| **Hybrid correctness layer** | Merges deterministic AST and lexical-scope analysis with OpenAI semantic review instead of trusting either layer alone. |
| **Exact source synchronization** | Keeps playback, piano roll, source highlighting, the active finding, pause, and resume on the same timeline. |
| **Explainable bug sound** | Uses a low-stress glitch-hop transition—syncopation, microtonal detuning, bitcrushing, and a tape-stop/scratch gesture—rather than an arbitrary alert sound. |
| **Fix-to-resolution loop** | Applies a minimal patch, recomposes the source, and lets the developer hear the warning layer disappear. |
| **Musical code review** | Turns a real before/after diff into opposing voices: additions ascend while removals descend. |
| **Open tool surface** | Exposes the composition and analysis engine through five MCP tools and exports editable MIDI. |
| **Graceful fallback** | Remains useful without an OpenAI key and falls back to synthesized Web Audio if sampled playback cannot initialize. |

## Code-to-score mapping

<p align="center">
  <img src="./public/assets/readme/code-to-score.svg" alt="Diagram mapping functions, loops, variables, branches, comments, and verified semantic breaks to musical tracks" width="100%" />
</p>

| Program signal | Musical voice | Meaning |
| --- | --- | --- |
| Functions and calls | Melody | Declarations climb, calls answer, and returns resolve. |
| Loops and operators | Rhythm | Repeated work becomes pulse and percussion. |
| Variables and data | Bass | State and data flow establish the foundation. |
| Branches and conditionals | Harmony | Decisions change the chord beneath the melody. |
| Comments and structure | Ambient layer | Context and program shape create the musical bed. |
| Verified semantic breaks | Glitch track | The beat stumbles at the affected source line using detuned, bitcrushed cues. |
| Added diff lines | Ascending voice | New code moves upward and brightens. |
| Deleted diff lines | Descending voice | Removed code falls into a darker register. |

## How it works

<p align="center">
  <img src="./public/assets/readme/architecture.svg" alt="CodeConcerto architecture from source analysis and OpenAI review through deterministic composition, browser audio, synchronized visualization, MIDI, MCP tools, and the fix-and-replay loop" width="100%" />
</p>

### 1. Deterministic structural analysis

`@babel/parser` and `@babel/traverse` build an AST for JavaScript and TypeScript, resolve lexical bindings, identify unresolved reads and assignments, respect nested scope, and report syntax failures. Repeated unresolved identifiers are grouped as one finding while every affected source line receives its own musical cue.

### 2. OpenAI semantic review

When `OPENAI_API_KEY` is available, the server calls the **OpenAI Responses API** with strict JSON Schema output. The model reviews async control flow, data integrity, correctness, and security, returning line-specific explanations, minimal suggestions, and musical descriptions.

AI findings are merged with deterministic findings. The deterministic layer remains authoritative for scope errors the model may omit, and the entire experience falls back locally when the API is unavailable.

### 3. Deterministic composition

The composition engine maps language, source structure, nesting, complexity, and findings into notes, tracks, key, scale, tempo, velocity, and duration. The same input and style produce the same score, making demonstrations and tests reproducible.

### 4. Production-minded browser audio

Tone.js performs locally bundled grand-piano and drum samples through genre-specific dynamics, filters, ambience, humanization, and effects. The bug transition deliberately drops expected drum hits and introduces off-grid microtonal synth notes, bitcrushed texture, a tape-stop, and a scratch gesture. A Web Audio synthesis path provides a resilient fallback.

### 5. Fix, compare, and export

The repaired source is recomposed immediately so the listener hears the semantic warning layer disappear. Diff Mode uses a line-based longest-common-subsequence comparison, and the MIDI writer exports each musical role as an editable track for GarageBand, Ableton, Logic, FL Studio, and other DAWs.

## Feature set

- Real-time code-to-music composition with five musical styles: 🎻 Classical, 🎹 Electronic, 🌊 Ambient, 🎷 Jazz, and 🎸 Rock
- AST-based JavaScript and TypeScript scope analysis
- OpenAI semantic review with strict structured output
- Exact line-level glitch cues for verified findings
- Sampled piano and drum playback with genre-aware processing
- True pause and resume across audio, visualization, source highlighting, and findings
- One-click fix and automatic resolved playback
- Git-style Diff Mode with distinct addition and deletion voices
- Multi-track MIDI export
- Five stdio MCP tools for editor and agent workflows
- Responsive UI, keyboard focus states, reduced-motion support, and local project-owned illustrations
- Deterministic offline behavior for the core demo

## Quick start

### Requirements

- Node.js **22.13 or newer**
- npm
- A modern browser with Web Audio support

### Install and run

```bash
git clone https://github.com/Maulik176/CodeConcerto.git
cd CodeConcerto
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Enable OpenAI review

The app works without an API key. To enable the contextual OpenAI reviewer:

```bash
cp .env.example .env.local
```

Then set the following locally:

```dotenv
OPENAI_API_KEY=your_api_key_here
```

Never commit `.env.local`; it is already excluded by `.gitignore`.

## Diff Mode

Switch the studio from **Compose** to **Diff Mode**, paste the before and after source, and select **Sonify diff**.

- Added lines become a bright ascending instrument.
- Deleted lines become a darker descending instrument and bass voice.
- Added loops and branches retain their rhythmic and harmonic identities.
- The complete review can be replayed or exported as multi-track MIDI.

## MCP integration

Start the stdio MCP server with:

```bash
npm run mcp
```

CodeConcerto exposes five tools:

| Tool | Purpose |
| --- | --- |
| `sonify_code` | Create a structured musical score from source code. |
| `analyze_structure` | Explain functions, loops, branches, data, complexity, and semantic risks. |
| `compare_code_musically` | Compare before and after source as ascending and descending voices. |
| `sonify_git_diff` | Read working-tree, staged, or base-branch Git changes and compose the real diff. |
| `export_midi` | Write a multi-track `.mid` file from code or a diff. |

A typical stdio client configuration points to npm in this repository:

```json
{
  "command": "npm",
  "args": ["run", "mcp"],
  "cwd": "/absolute/path/to/CodeConcerto"
}
```

Verify tool discovery, unresolved-reference analysis, diff sonification, and MIDI output with:

```bash
npm run test:mcp
```

## Technology

| Layer | Technology |
| --- | --- |
| Interface | Next.js 16, React 19, TypeScript, GSAP, Phosphor Icons |
| Deterministic analysis | Babel parser and traversal with lexical-scope resolution |
| AI review | OpenAI Responses API with strict JSON Schema output |
| Composition | Custom deterministic score and MIDI engines |
| Audio | Tone.js sampled playback with Web Audio fallback |
| Tool protocol | Model Context Protocol SDK with stdio transport |
| Build and deployment | Vinext, Vite, and Cloudflare-compatible workers |

## Repository map

| Path | Responsibility |
| --- | --- |
| [`app/CodeConcertoStudio.tsx`](./app/CodeConcertoStudio.tsx) | Interactive studio, transport controls, synchronized visualization, and fallback audio. |
| [`app/api/analyze/route.ts`](./app/api/analyze/route.ts) | OpenAI Responses API integration and deterministic fallback. |
| [`app/lib/static-analysis.ts`](./app/lib/static-analysis.ts) | AST parsing, lexical-scope resolution, and deterministic findings. |
| [`app/lib/music.ts`](./app/lib/music.ts) | Structural composition, diff composition, glitch events, and MIDI generation. |
| [`app/lib/realistic-audio.ts`](./app/lib/realistic-audio.ts) | Sampled Tone.js performance, humanization, and effect routing. |
| [`mcp/server.mjs`](./mcp/server.mjs) | Five MCP tools exposed over stdio. |
| [`tests/rendered-html.test.mjs`](./tests/rendered-html.test.mjs) | Render, analysis, composition, asset, and regression tests. |

## Validation

```bash
npm run lint
npm test
npm run test:mcp
```

The test suite covers server rendering, optimized local illustration assets, deterministic fallback review, lexical scope, repeated unresolved identifiers, synchronized glitch composition, humanization, Diff Mode behavior, MIDI validity, and MCP tool discovery.

## Current boundaries

- JavaScript and TypeScript receive the deepest AST and lexical-scope analysis. Other recognized languages can still be composed through structural token mapping.
- OpenAI semantic review requires an API key; deterministic analysis and the complete included demo do not.
- CodeConcerto performs static review—it does not execute pasted source code.
- Browser playback requires a user gesture because of standard Web Audio autoplay protections.

## What comes next

- Language-native parsers for Python, Rust, Go, and Java
- Pull-request annotations with shareable musical review links
- Collaborative playback sessions for pair and accessibility-focused review
- MPE-aware MIDI export for preserving microtonal glitch gestures
- Custom mapping profiles for teams, codebases, and learning environments

## Attribution

CodeConcerto’s original code-token taxonomy, style model, multi-track composition approach, and piano-roll interaction were adapted from [jpablortiz96/codesonify](https://github.com/jpablortiz96/codesonify), used under its MIT License.

CodeConcerto extends that foundation with a new React interface, sampled and dynamically mixed browser audio, hybrid deterministic and OpenAI semantic review, exact source-line risk localization, fix-to-resolution playback, musical Git diffs, language key signatures, five MCP tools, responsive accessibility work, and deployment support.

See [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md) for required license notices and audio attributions.
