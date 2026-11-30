import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { Toaster } from "react-hot-toast";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "InternalX — Dropwing Groups Portal",
  description: "Internal management portal for Dropwing Groups and its ventures: Dropwing Design Studio, Fenixa Solutions, PerSyniX, and Grovia.",
  robots: "noindex, nofollow",
};

import { ConfirmProvider } from "@/components/ui";

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={inter.variable} suppressHydrationWarning>
      <head>
        <script
          id="theme-init"
          suppressHydrationWarning
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                try {
                  var storedTheme = localStorage.getItem('internalx_theme');
                  var valid = ['dark', 'light', 'paper', 'fenixa', 'midnight', 'ocean', 'emerald', 'sunset', 'rose', 'nord'];
                  if (storedTheme === 'system') {
                    var prefersLight = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches;
                    document.documentElement.setAttribute('data-theme', prefersLight ? 'light' : 'dark');
                  } else if (storedTheme && valid.indexOf(storedTheme) !== -1) {
                    document.documentElement.setAttribute('data-theme', storedTheme);
                  } else {
                    document.documentElement.setAttribute('data-theme', 'dark');
                  }
                } catch (e) {}
              })();
            `,
          }}
        />
      </head>
      <body className="antialiased" suppressHydrationWarning>
        <Toaster
          position="top-right"
          toastOptions={{
            duration: 4000,
            style: {
              background: "var(--color-bg-card)",
              color: "var(--color-text-primary)",
              border: "1px solid var(--color-border)",
              borderRadius: "12px",
              fontSize: "14px",
            },
            success: {
              iconTheme: { primary: "var(--color-emerald)", secondary: "#fff" },
            },
            error: {
              iconTheme: { primary: "var(--color-rose)", secondary: "#fff" },
            },
          }}
        />
        <ConfirmProvider>
          {children}
        </ConfirmProvider>
      </body>
    </html>
  );
}
