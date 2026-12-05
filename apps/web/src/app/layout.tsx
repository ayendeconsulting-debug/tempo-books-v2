import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import { ClerkProvider } from '@clerk/nextjs';
import { Toaster } from 'sonner';
import { ThemeProvider } from '@/components/theme-provider';
import { BrandingProvider } from '@/components/branding-provider';
import { PwaRegister } from '@/components/pwa-register';
import './globals.css';

// Phase 27.1.a – load Inter properly via next/font/google.
// Exposes --font-inter for use in globals.css --font-sans stack.
const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-inter',
});

export const metadata: Metadata = {
  title: 'Tempo Books: bookkeeping for Canadians',
  description: 'Bank sync, automatic sorting, HST/GST tracking and ledger-based reports for personal, self-employed and incorporated Canadians.',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Tempo Books',
  },
  icons: {
    apple: '/icons/apple-touch-icon.png',
    icon: '/icons/icon-192.png',
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#F6F7F9' },
    { media: '(prefers-color-scheme: dark)', color: '#0B1220' },
  ],
  width: 'device-width',
  initialScale: 1,
  minimumScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <ClerkProvider>
      <html lang="en" suppressHydrationWarning className={inter.variable}>
        <body>
          <script
            dangerouslySetInnerHTML={{
              __html: `
                try {
                  var p = window.location.pathname;
                  var marketingRoutes = ['/', '/pricing', '/features', '/who-its-for', '/about', '/faq', '/cookies', '/privacy', '/terms', '/terms-of-use', '/account-deletion'];
                  var isMarketing = marketingRoutes.indexOf(p) !== -1;
                  if (isMarketing) {
                    document.documentElement.dataset.forceLight = 'true';
                    document.documentElement.classList.remove('dark');
                  } else {
                    var t = localStorage.getItem('tempo-theme');
                    if (t === 'dark' || (!t && window.matchMedia('(max-width: 767px)').matches)) {
                      document.documentElement.classList.add('dark');
                    }
                  }
                } catch(e) {}
              `,
            }}
          />
          <BrandingProvider>
            <ThemeProvider>
              {children}
              <Toaster
                position="top-right"
                toastOptions={{
                  style: { fontFamily: 'inherit' },
                  classNames: {
                    toast: 'rounded-lg border border-border bg-card text-foreground shadow-raised',
                    description: 'text-muted-foreground',
                    success: '[&_[data-icon]]:text-success',
                    error: '[&_[data-icon]]:text-danger',
                    warning: '[&_[data-icon]]:text-warning',
                    info: '[&_[data-icon]]:text-info',
                  },
                }}
                closeButton
              />
            </ThemeProvider>
          </BrandingProvider>
          <PwaRegister />
        </body>
      </html>
    </ClerkProvider>
  );
}
