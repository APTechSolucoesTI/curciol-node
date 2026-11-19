import {
  parseTheme,
  themeCookie,
  ThemeProvider,
  TooltipProvider,
} from "@curciol/ui";
import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  weight: "variable",
  variable: "--font-inter",
});
const mono = JetBrains_Mono({
  subsets: ["latin"],
  display: "swap",
  weight: "variable",
  variable: "--font-jetbrains-mono",
});

export const metadata: Metadata = {
  title: { default: "Curciol", template: "%s | Curciol" },
  description: "Sistema de gestão para escritórios de advocacia",
};

export default async function RootLayout({
  children,
}: {
  children: ReactNode;
}) {
  const theme = parseTheme((await cookies()).get(themeCookie)?.value);

  return (
    <html
      lang="pt-BR"
      className={`${inter.variable} ${mono.variable}${theme === "escuro" ? " dark" : ""}`}
    >
      <body>
        <ThemeProvider initial={theme}>
          <TooltipProvider>{children}</TooltipProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
