import type { Metadata } from "next";
import { DM_Mono, DM_Sans, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

// Headings, body text, and table labels; self-hosted by next/font, so no request goes to Google
const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
});

const dmSans = DM_Sans({
  variable: "--font-dm-sans",
  subsets: ["latin"],
  weight: ["300", "400", "500", "600"],
});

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
      className={`${jakarta.variable} ${dmSans.variable} ${dmMono.variable} h-full antialiased`}
    >
      <body className="workspace-shell flex min-h-full flex-col">{children}</body>
    </html>
  );
}
