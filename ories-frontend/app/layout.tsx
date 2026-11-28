import type { Metadata } from "next";
import { DM_Mono, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

// Headings and table labels, self-hosted by next/font
const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
});

// Body text (DM Sans) is loaded from Google Fonts in <head> below: next/font's Turbopack loader fails on
// DM Sans's optical-size font files during the Vercel build ("next/font/google queries have exactly one entry").
const DM_SANS_CSS = "https://fonts.googleapis.com/css2?family=DM+Sans:ital,opsz,wght@0,9..40,300;0,9..40,400;0,9..40,500;0,9..40,600&display=swap";

const dmMono = DM_Mono({
  variable: "--font-dm-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
});

export const metadata: Metadata = {
  title: "ORIES-IS",
  description: "Research management information system of the Office of Research, Innovation, and Extension Services, Eastern Visayas State University",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${jakarta.variable} ${dmMono.variable} h-full antialiased`}
    >
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link rel="stylesheet" href={DM_SANS_CSS} />
      </head>
      <body className="workspace-shell flex min-h-full flex-col">{children}</body>
    </html>
  );
}
