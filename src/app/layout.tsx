import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

const pixel = localFont({
  src: "./fonts/jersey-10.ttf",
  variable: "--font-jersey",
  display: "swap",
});

export const metadata: Metadata = {
  title: "DropTick",
  icons: { icon: "/droptick.svg" },
  description: "Simulate local deliveries and track riders on the streets of Faridabad.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${pixel.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
