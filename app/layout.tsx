import type { Metadata } from "next";
import "@fontsource-variable/inter";
import "./globals.css";
import "./studio.css";


export const metadata: Metadata = {
  title: "Digital Product Studio",
  description:
    "Plataforma para crear y gestionar productos digitales con ayuda de IA: investigación de mercado, ebooks, contenido, embudos, ventas y analítica.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
