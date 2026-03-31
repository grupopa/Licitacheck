import type { Metadata } from "next";
import { Roboto } from "next/font/google";

import "@/app/globals.css";
import { AppShell } from "@/components/layout/app-shell";
import { APP_NAME } from "@/lib/constants";

const roboto = Roboto({
  subsets: ["latin"],
  weight: ["400", "500", "700"],
  variable: "--font-sans",
  display: "swap",
});

export const metadata: Metadata = {
  title: `${APP_NAME} | SaaS para auditoria de licitações`,
  description:
    "SaaS para verificação de competidores por CNPJ, auditoria documental e relatórios de conformidade em licitações públicas."
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR">
      <body className={roboto.variable}>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}