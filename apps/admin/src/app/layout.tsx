import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import { ClerkProvider } from '@clerk/nextjs';
import { Toaster } from 'sonner';
import { ThemeProvider } from '@tempo/ui/theme-provider';
import './globals.css';

const inter = Inter({ subsets: ['latin'], display: 'swap', variable: '--font-inter' });

export const metadata: Metadata = {
  title: { default: 'Tempo Admin', template: '%s · Tempo Admin' },
  description: 'Tempo Books internal admin console.',
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
  icons: { icon: '/icon.svg' },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#F6F7F9' }, // style-check-ignore: browser chrome needs a literal (= --background)
    { media: '(prefers-color-scheme: dark)', color: '#0B1220' }, // style-check-ignore: browser chrome needs a literal (= dark --background)
  ],
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <ClerkProvider>
      <html lang="en" suppressHydrationWarning className={inter.variable}>
        <body>
          <script
            dangerouslySetInnerHTML={{
              __html: `try{var t=localStorage.getItem('tempo-theme');if(t==='dark'||(!t&&window.matchMedia('(max-width: 767px)').matches)){document.documentElement.classList.add('dark')}}catch(e){}`,
            }}
          />
          <ThemeProvider>
            {children}
            <Toaster
              position="bottom-right"
              closeButton
              toastOptions={{
                style: { fontFamily: 'inherit' },
                classNames: {
                  toast: 'rounded-lg border border-border bg-card text-foreground shadow-raised',
                  description: 'text-muted-foreground',
                  success: '[&_[data-icon]]:text-success',
                  error: '[&_[data-icon]]:text-danger',
                },
              }}
            />
          </ThemeProvider>
        </body>
      </html>
    </ClerkProvider>
  );
}
