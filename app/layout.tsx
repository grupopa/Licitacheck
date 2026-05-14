import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { headers } from "next/headers";

import "@/app/globals.css";
import { AppShell } from "@/components/layout/app-shell";
import { PostHogProvider } from "@/components/providers/posthog-provider";
import { CookieConsentBanner, CookiePreferencesRevoke } from "@/components/public/cookie-consent-banner";
import { Toaster } from "@/components/ui/sonner";
import { APP_NAME } from "@/lib/constants";
import { SITE_DESCRIPTION, SITE_OG_IMAGE_PATH, SITE_URL } from "@/lib/site-metadata";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  applicationName: APP_NAME,
  title: {
    default: APP_NAME,
    template: `%s | ${APP_NAME}`
  },
  description: SITE_DESCRIPTION,
  openGraph: {
    title: APP_NAME,
    description: SITE_DESCRIPTION,
    url: SITE_URL,
    siteName: APP_NAME,
    locale: "pt_BR",
    type: "website",
    images: [
      {
        url: SITE_OG_IMAGE_PATH,
        width: 1200,
        height: 630,
        alt: "LicitaCheck - Inteligência em licitações"
      }
    ]
  },
  twitter: {
    card: "summary_large_image",
    title: APP_NAME,
    description: SITE_DESCRIPTION,
    images: [SITE_OG_IMAGE_PATH]
  }
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  minimumScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;

  return (
    <html lang="pt-BR">
      <body className={inter.variable}>
        <PostHogProvider nonce={nonce}>
          <AppShell>{children}</AppShell>
          <CookieConsentBanner />
          <CookiePreferencesRevoke />
          <Toaster richColors position="bottom-right" />
        </PostHogProvider>
      </body>
    </html>
  );
}
