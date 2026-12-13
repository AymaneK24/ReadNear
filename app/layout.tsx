import type { Metadata, Viewport } from "next";
import { Inter, Newsreader } from "next/font/google";
import { ThemeProvider, themeBootScript } from "@/components/shell/ThemeProvider";
import { SessionProvider } from "@/components/auth/Session";
import "maplibre-gl/dist/maplibre-gl.css";
import "@/styles/tokens.css";
import "@/styles/frame.css";
import "@/styles/controls.css";
import "@/styles/tabbar.css";
import "@/styles/explore.css";
import "@/styles/sheets.css";
import "@/styles/articles.css";
import "@/styles/chat.css";
import "@/styles/profile.css";
import "@/styles/onboarding.css";
import "@/styles/voice.css";
import "@/styles/adapt.css";

const inter = Inter({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-inter" });
const newsreader = Newsreader({
  subsets: ["latin"],
  style: ["normal", "italic"],
  axes: ["opsz"],
  variable: "--font-newsreader",
});

export const metadata: Metadata = {
  title: "ReadNear",
  description: "Borrow and exchange books with readers near you.",
  appleWebApp: { capable: true, statusBarStyle: "default", title: "ReadNear" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#F7F3EC",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="system" className={`${inter.variable} ${newsreader.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootScript }} />
      </head>
      <body>
        <ThemeProvider>
          <SessionProvider>{children}</SessionProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
