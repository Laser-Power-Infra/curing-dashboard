import type { Metadata, Viewport } from "next";
import { Inter, Noto_Sans_Devanagari } from "next/font/google";
import "./globals.css";
import { getLang } from "@/lib/i18n";
import { LangProvider } from "@/components/i18n";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const hindi = Noto_Sans_Devanagari({ variable: "--font-hindi", subsets: ["devanagari"], weight: ["400", "500", "600", "700"] });
// Runs before paint, so a dark-theme user never sees a white flash. The saved choice wins, else the device setting.
// The alert reply page (/a/…) and the Curing Control Tower (/timeline, the MD's approved light design) are always light.
// The light / dark button ([data-theme-toggle]) is handled here too, not by React: it works the moment the page shows,
// without waiting for the JavaScript bundle to load and hydrate.
const THEME = `try{document.documentElement.dataset.theme=/^\\/(a\\/|timeline)/.test(location.pathname)?"light":localStorage.theme||(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light")}catch(e){}
document.addEventListener("click",function(e){var b=e.target.closest&&e.target.closest("[data-theme-toggle]");if(!b)return;var d=document.documentElement,n=d.dataset.theme==="dark"?"light":"dark";d.dataset.theme=n;try{localStorage.theme=n}catch(e){}});`;

export const metadata: Metadata = {
  title: "Curing Dashboard",
  description: "Sioplas 3 & 4 curing – Laser Power & Infra, Kharagpur",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const lang = await getLang();
  return (
    <html lang={lang} className={`${inter.variable} ${hindi.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME }} />
      </head>
      <body className="flex min-h-full flex-col">
        <LangProvider lang={lang}>{children}</LangProvider>
      </body>
    </html>
  );
}
