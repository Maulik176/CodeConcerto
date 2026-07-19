# CodeConcerto

**Every line gets a note. Every bug gets a reason.**

CodeConcerto is a multi-track code-sonification and real-time semantic-review studio. Every Sonify request parses arbitrary JavaScript or TypeScript into an AST, resolves lexical bindings, groups unresolved references across every affected line, and merges those deterministic findings with AI semantic review when an OpenAI key is available. It then turns the complete structure into music and layers explainable glitch cues over the exact lines where behavior breaks. Playback can be paused and resumed at the same musical position, keeping the active finding visible while the user inspects or repairs it. Its browser studio performs the score with locally bundled grand-piano and drum samples, genre-specific processing, stereo ambience, dynamics, and deterministic humanization; a synthesized Web Audio path remains available as a resilient fallback.

## Hackathon experience

- Functions become ascending melodic phrases
- Loops generate repeating percussion
- Variables create bass foundations
- Conditionals trigger harmonic chord changes
- Comments and code structure form an ambient bed
- Real-time AST scope analysis detects unresolved reads, assignments, updates, nested-scope mistakes, and syntax errors in arbitrary JavaScript/TypeScript
- Repeated unresolved identifiers are grouped once while every affected source line receives its own glitch cue
- Semantic bugs trigger a localized, playful glitch-hop stumble with detuned synths, bitcrushed texture, microtonal pitch, and a brief tape-stop or scratch gesture
- True pause and resume freezes audio, visualization, source highlighting, and the active error message at the same position
- Classical, electronic, ambient, jazz, and rock arrangements
- Animated piano-roll visualization synchronized with every scheduled note
- Composition statistics and per-instrument track activity
- Programming-language key signatures with complexity-driven tempo
- Git-style Diff Mode where additions rise brightly and deletions descend through a darker voice
- MIDI export for GarageBand, Ableton, Logic, FL Studio, and other DAWs
- OpenAI semantic analysis with a deterministic offline fallback
- One-click patching followed by an automatically performed resolved score
- Five MCP tools for GitHub Copilot, VS Code, and other MCP clients

## Local setup

Copy `.env.example` to `.env.local` and add `OPENAI_API_KEY` to enable the OpenAI semantic reviewer. Music generation, visualization, MIDI export, and the included demo remain fully usable without a key.

```bash
npm install
npm run dev
```

## Git Diff Mode

Switch the studio from **Compose** to **Diff Mode**, paste before/after source, and select **Sonify diff**. CodeConcerto uses a real line-based longest-common-subsequence comparison:

- Added lines become a bright ascending instrument
- Deleted lines become a darker descending instrument and bass voice
- Added loops and branches retain their rhythmic and harmonic identities
- The complete review can be replayed or exported as multi-track MIDI

## GitHub Copilot MCP integration

The workspace includes `.vscode/mcp.json`, so current VS Code versions can discover the local CodeConcerto server automatically. Open the file in VS Code and use its **Start** action, or run the server directly:

```bash
npm run mcp
```

CodeConcerto exposes five tools:

1. `sonify_code` — create a structured musical score from source code
2. `analyze_structure` — explain functions, loops, branches, data, complexity, and semantic risks
3. `compare_code_musically` — compare before/after code as ascending and descending voices
4. `sonify_git_diff` — read working-tree, staged, or base-branch Git changes
5. `export_midi` — write a real multi-track `.mid` file from code or a diff

Verify the complete stdio integration with:

```bash
npm run test:mcp
```

## CodeSonify attribution

CodeConcerto’s code-token taxonomy, style model, multi-track composition approach, and piano-roll interaction were adapted from [jpablortiz96/codesonify](https://github.com/jpablortiz96/codesonify), used under its MIT License.

CodeConcerto extends that foundation with a new React interface, a sampled and dynamically mixed browser audio engine, semantic code review, exact source-line risk localization, fix-to-resolution playback, musical Git diffs, language key signatures, five MCP tools, a responsive accessibility pass, and deployment support. See [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) for the required license notices and audio attributions.
