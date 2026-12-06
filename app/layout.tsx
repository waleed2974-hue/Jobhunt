import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "JobBot",
  description: "Personal job-application agent",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
