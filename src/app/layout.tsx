import type { Metadata, Viewport } from "next";
import { Shantell_Sans } from "next/font/google";
import "./globals.css";

const shantell = Shantell_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-main",
  display: "swap",
});


export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
};

export const metadata: Metadata = {
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Kisah Booth",
  },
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
