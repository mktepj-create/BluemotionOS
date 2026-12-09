import type { Metadata, Viewport } from "next";
import "@fontsource-variable/sora";
import "@fontsource-variable/manrope";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "BLUEMOTION OS", template: "%s · BLUEMOTION OS" },
  description: "Sistema operacional da Bluemotion",
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { themeColor: "#0E1A3B", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
