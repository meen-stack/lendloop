import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import Script from "next/script";
import { ClerkProvider } from "@clerk/nextjs";
import { Providers } from "@/components/Providers";
import "./globals.css";

const sans = Inter({ subsets: ["latin"], variable: "--font-sans" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono", weight: ["400", "500"] });

export const metadata: Metadata = {
  title: "LendLoop · Borrow what you need. Lend what you don't.",
  description: "A neighbourhood board for lending and borrowing tools.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f5f1" },
    { media: "(prefers-color-scheme: dark)", color: "#0f1011" },
  ],
};

// Set the saved day or night mode before paint, so there is no flash.
const modeScript = `try{var m=localStorage.getItem('ll-mode');if(m)document.documentElement.dataset.mode=m}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-mode="day" className={`${sans.variable} ${mono.variable}`} suppressHydrationWarning>
      <body>
        <Script id="mode" strategy="beforeInteractive">
          {modeScript}
        </Script>
        <ClerkProvider
          appearance={{
            variables: {
              colorPrimary: "#141414",
              fontFamily: "var(--font-sans), system-ui, sans-serif",
              borderRadius: "10px",
            },
          }}
        >
          <Providers>{children}</Providers>
        </ClerkProvider>
      </body>
    </html>
  );
}
