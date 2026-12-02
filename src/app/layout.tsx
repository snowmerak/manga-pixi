import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";

import { JobOverlay } from "@/components/jobs/job-overlay";
import { JobsProvider } from "@/components/jobs/jobs-provider";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Manga Pixi Studio",
  description:
    "PixAI API v2 + 다중 LLM 프로바이더 기반 만화 및 일러스트 제작 스튜디오",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="ko"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <JobsProvider>
          {children}
          <JobOverlay />
        </JobsProvider>
      </body>
    </html>
  );
}
