import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Onest, Prata } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";

const sans = Onest({ subsets: ["latin", "cyrillic"], variable: "--font-sans" });
const serif = Prata({ subsets: ["latin", "cyrillic"], weight: "400", variable: "--font-serif" });
const mono = JetBrains_Mono({ subsets: ["latin", "cyrillic"], variable: "--font-mono" });

export const metadata: Metadata = { title: { default: "RDK LAB", template: "%s · RDK LAB" }, description: "Рабочая панель команды с общим Claude", icons: { icon: "/icon.svg" }, robots: { index: false, follow: false } };
export const viewport: Viewport = { themeColor: "#03050e", colorScheme: "dark" };

export default function Root({ children }: { children: ReactNode }) {
  return <html lang="ru" className={`${sans.variable} ${serif.variable} ${mono.variable}`}><body>{children}</body></html>;
}
