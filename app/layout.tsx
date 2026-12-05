import './globals.css';
import type { Metadata, Viewport } from 'next';
import { Albert_Sans, JetBrains_Mono } from 'next/font/google';
import { ThemeProvider } from './contexts/ThemeContext';

// Fonte única do produto: Albert Sans (variável; nítida em telas comuns e de alta densidade).
const manrope = Albert_Sans({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Kaxxa Finanças',
  description:
    'Plataforma inteligente de gestão financeira, consolidação de investimentos, blindagem de terceiros e liquidação estratégica de dívidas.',
  icons: {
    icon: [
      { url: '/icon.svg?v=2026', type: 'image/svg+xml' },
      { url: '/favicon.svg?v=2026', type: 'image/svg+xml' },
    ],
    shortcut: '/icon.svg?v=2026',
    apple: '/icon.svg?v=2026',
  },
  other: {
    'color-scheme': 'light dark',
    'supported-color-schemes': 'light dark',
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#EFF1EE' },
    { media: '(prefers-color-scheme: dark)', color: '#080D0A' },
  ],
  colorScheme: 'light dark',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={`${manrope.variable} ${jetbrainsMono.variable}`}>
      <head>
        <meta name="color-scheme" content="light dark" />
        <meta name="supported-color-schemes" content="light dark" />
        <link rel="icon" href="/icon.svg?v=2026" type="image/svg+xml" />
        <link rel="shortcut icon" href="/icon.svg?v=2026" type="image/svg+xml" />
        <link rel="apple-touch-icon" href="/icon.svg?v=2026" />
      </head>
      <body className="bg-[var(--kaxxa-canvas)] text-[var(--kaxxa-ink)] font-sans antialiased selection:bg-[#0F6E4A] selection:text-white">
        <ThemeProvider>{children}</ThemeProvider>
        <div id="kaxxa-portal-root" className="relative z-[999999]" />
      </body>
    </html>
  );
}
