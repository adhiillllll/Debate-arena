import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const brandTitle = "Opposay — Every side has a voice.";

export const metadata: Metadata = {
  metadataBase: new URL("https://opposay.vercel.app"),
  title: brandTitle,
  description: brandTitle,
  openGraph: { type: "website", siteName: "Opposay", title: brandTitle, description: brandTitle },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `try {
              const theme = localStorage.getItem("debate-arena-theme");
              if (theme === "night" || theme === "light") {
                document.documentElement.classList.toggle("dark", theme === "night");
              }
            } catch {}`,
          }}
        />
      </head>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
