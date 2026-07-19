import type { Metadata } from "next";
import CodeConcertoStudio from "./CodeConcertoStudio";

export const metadata: Metadata = {
  title: "CodeConcerto — Turn code into music",
  description:
    "Turn source code and Git diffs into multi-track music with five styles, MIDI export, semantic review, and MCP tools.",
};

export default function Home() {
  return <CodeConcertoStudio />;
}
