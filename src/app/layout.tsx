import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "FINDORA AI — The Lost & Found Detective",
  description:
    "Autonomous AI-powered Lost & Found platform that matches lost and found items using images, descriptions, timestamps, and locations, verifies ownership, and coordinates recovery.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">
        {children}
      </body>
    </html>
  );
}
