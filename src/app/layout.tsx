import type { Metadata } from "next";
import { Shantell_Sans } from "next/font/google";
import "./globals.css";

const shantell = Shantell_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-main",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Kisah Booth — Memory Wall & Audio Guestbook",
  description: "Abadikan potret dan pesan suara abadi bersama kedua mempelai.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="id" className={shantell.variable}>
      <body className="bg-[#FAF8F4] text-[#1E1C1A] antialiased selection:bg-[#1E1C1A] selection:text-[#FAF8F4]">
        {children}
      </body>
    </html>
  );
}
