import type { Metadata, Viewport } from "next";
import { Inter, Sora } from "next/font/google";
import { headers } from "next/headers";

import "@/app/globals.css";
import { AppShell } from "@/components/layout/app-shell";
import { ServiceWorkerRegister } from "@/components/layout/service-worker-register";
import { PWAInstallPrompt, ServiceWorkerUpdatePrompt } from "@/components/pwa/pwa-install-prompt";
import { PostHogProvider } from "@/components/providers/posthog-provider";
import { CookieConsentBanner } from "@/components/public/cookie-consent-banner";
import { WhatsAppFloatingButton } from "@/components/public/whatsapp-floating-button";
import { Toaster } from "@/components/ui/sonner";
import { APP_NAME } from "@/lib/constants";
import { SITE_DESCRIPTION, SITE_OG_IMAGE_PATH, SITE_URL } from "@/lib/site-metadata";

const inter = Inter({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-sans",
  display: "swap",
});

const sora = Sora({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-display",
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
  },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "32x32", type: "image/x-icon" },
      { url: "/icons/icon-32x32.png", sizes: "32x32", type: "image/png" },
      { url: "/icons/icon-192x192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512x512.png", sizes: "512x512", type: "image/png" }
    ],
    apple: { url: "/apple-icon.png", sizes: "180x180", type: "image/png" }
  },
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    title: APP_NAME,
    statusBarStyle: "black-translucent"
  },
  other: {
    "mobile-web-app-capable": "yes",
    "apple-mobile-web-app-capable": "yes"
  }
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  minimumScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#FFFFFF" }
  ]
};

export default async function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const analyticsNonce = process.env.NODE_ENV === "production" ? nonce : undefined;

  return (
    <html lang="pt-BR" data-density="compact">
      <head>
        <script
          suppressHydrationWarning
          nonce={analyticsNonce}
          dangerouslySetInnerHTML={{
            __html: `
              window.dataLayer = window.dataLayer || [];
              function gtag(){dataLayer.push(arguments);}
              gtag('js', new Date());
              gtag('config', 'G-BE8Q575TZ1');
            `
          }}
        />
      </head>
      <body className={`${inter.variable} ${sora.variable} bg-neutral-50 text-neutral-900 antialiased`}>
          <PostHogProvider nonce={nonce}>
            <AppShell>{children}</AppShell>
            <ServiceWorkerRegister />
            <PWAInstallPrompt />
            <ServiceWorkerUpdatePrompt />
            <CookieConsentBanner />
            <WhatsAppFloatingButton />
            <Toaster richColors position="bottom-right" />
          </PostHogProvider>
      </body>
    </html>
  );
}
