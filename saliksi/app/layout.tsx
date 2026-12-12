import type { Metadata } from "next";
import { Geist, Geist_Mono, Newsreader } from "next/font/google";
import { preload } from "react-dom";
import "./globals.css";

// Neue Montreal (globals.css) is the main face; Geist only fills in if it fails, so it isn't preloaded.
const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
  preload: false,
});

// Serif for headings. Before this, headings fell back to whatever serif the device had (Georgia on Windows).
const newsreader = Newsreader({
  variable: "--font-newsreader",
  // Only Latin is preloaded; the latin-ext files still load on pages whose text needs them.
  subsets: ["latin"],
  style: ["normal", "italic"],
});

// Used on a few pages only, so it loads when needed instead of being preloaded everywhere.
const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  preload: false,
});

// The three Neue Montreal weights every page uses, requested with the HTML instead of after the CSS.
const MAIN_FONT_FILES = ["/NeueMontreal-Regular.woff2", "/NeueMontreal-Medium.woff2", "/NeueMontreal-Bold.woff2"];

export const metadata: Metadata = {
  title: "saLiksi",
  description: "Ang maliksing pananaliksik for the Iskolar",
  icons: {
    icon: "/logo.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  for (const href of MAIN_FONT_FILES) preload(href, { as: "font", type: "font/woff2", crossOrigin: "anonymous" });
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${newsreader.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
