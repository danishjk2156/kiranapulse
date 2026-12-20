import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "KiranaPulse — The Chennai Kirana Mesh",
  description:
    "Editorial hyperlocal grocery storefront and 1 km virtual dark store for neighbourhood kiranas.",
  manifest: "/manifest.json",
};

export const viewport: Viewport = {
  themeColor: "#0F5C4D",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#F7F5F0] font-sans text-[#111613] antialiased">
        {children}
      </body>
    </html>
  );
}
