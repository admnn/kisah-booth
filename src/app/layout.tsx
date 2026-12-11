import type { Metadata, Viewport } from "next";
import { Changa_One } from "next/font/google";
import "./globals.css";

const changaOne = Changa_One({
  subsets: ["latin"],
  weight: ["400"],
  style: ["normal", "italic"],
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
    statusBarStyle: "default",
    title: "Kisah Booth",
  },
  title: "Kisah Booth — Photobooth & Memory Wall",
  description: "Abadikan momen seru dan tinggalkan pesan suara untuk kedua mempelai.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="id" className={changaOne.variable}>
      <body className="bg-[#B8F83B] text-[#141414] antialiased selection:bg-[#3B49DF] selection:text-[#B8F83B]">
        {children}
      </body>
    </html>
  );
}
