import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { headers } from "next/headers";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export async function generateMetadata(): Promise<Metadata> {
  const requestHeaders = await headers();
  const host = requestHeaders.get("x-forwarded-host") || requestHeaders.get("host") || "localhost:3000";
  const protocol = requestHeaders.get("x-forwarded-proto") || (host.startsWith("localhost") ? "http" : "https");
  const metadataBase = new URL(`${protocol}://${host}`);
  const socialImage = new URL("/og-v2.png", metadataBase).toString();

  return {
    metadataBase,
    title: {
      default: "CodeConcerto — Turn code into music",
      template: "%s · CodeConcerto",
    },
    description:
      "Turn source code and Git diffs into multi-track music with five styles, live visualization, MIDI export, semantic review, and five MCP tools.",
    openGraph: {
      title: "CodeConcerto",
      description: "Every line has a melody. Hear your code, its bugs, and its evolution.",
      type: "website",
      images: [{ url: socialImage, width: 1672, height: 941, alt: "CodeConcerto — Every line gets a note. Every bug gets a reason." }],
    },
    twitter: {
      card: "summary_large_image",
      title: "CodeConcerto",
      description: "Every line has a melody. Hear your code, its bugs, and its evolution.",
      images: [socialImage],
    },
  };
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={`${geistSans.variable} ${geistMono.variable}`}>
        {children}
      </body>
    </html>
  );
}
