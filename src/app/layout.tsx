import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Hopline",
  icons: { icon: "/hopline.svg" },
  description: "Simulate local deliveries and track riders on the streets of Faridabad.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
