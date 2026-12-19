import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Danna · Cartera de crédito",
    template: "%s · Danna",
  },
  description:
    "Cartera de crédito sencilla para Tienda Danna: ventas a crédito, abonos claros y consulta de saldo para tus clientes.",
  applicationName: "Danna Cartera",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: "/icon.svg",
    apple: "/icon.svg",
  },
  appleWebApp: {
    capable: true,
    title: "Danna",
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  themeColor: "#134a29",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es">
      <body className="min-h-screen bg-cream-50 text-stone-900">{children}</body>
    </html>
  );
}
