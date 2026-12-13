import type { Metadata } from "next";
import { DM_Mono } from "next/font/google";
import "./globals.css";
import { BRAND } from "@/lib/brand";

// Body text (DM Sans) and headings (Plus Jakarta Sans) are loaded from Google Fonts in <head> below: next/font's
// Turbopack loader fails on these families during the build ("next/font/google queries have exactly one entry").
const GOOGLE_FONTS_CSS =
  "https://fonts.googleapis.com/css2?family=DM+Sans:ital,opsz,wght@0,9..40,300;0,9..40,400;0,9..40,500;0,9..40,600&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap";

const dmMono = DM_Mono({
  variable: "--font-dm-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
});

export const metadata: Metadata = {
  title: BRAND.short,
  description: `${BRAND.long}: research monitoring, verification, and reporting for Eastern Visayas State University`,
};

// Applies the saved light or dark appearance before the first paint, so the page does not flash
const THEME_SCRIPT = `try{var t=localStorage.getItem('theme');if(t==='dark'||t==='light')document.documentElement.dataset.theme=t;}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${dmMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link rel="stylesheet" href={GOOGLE_FONTS_CSS} />
      </head>
      <body className="workspace-shell flex min-h-full flex-col">{children}</body>
    </html>
  );
}
