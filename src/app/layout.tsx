import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Grok Bot · Mesa Solana",
  description: "Mesa multiagente de memecoins en Solana con paper trading y ejecución live no custodial.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
