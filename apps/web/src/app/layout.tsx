import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { HoverTint } from "@/components/HoverTint";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  axes: ["opsz"],
  display: "swap",
  variable: "--font-inter",
});

export const metadata: Metadata = {
  title: "Statueto | Models for any content materials",
  description:
    "Use real human faces as models for your generated ads and UGC. Every face belongs to a person who opted in, set the terms and approves the final file.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable}>
      <body>
        {children}
        <HoverTint />
      </body>
    </html>
  );
}
