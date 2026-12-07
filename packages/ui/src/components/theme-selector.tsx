"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { themeCookie, type Theme } from "../lib/theme";
import { Label } from "./ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./ui/select";
import { Toaster } from "./ui/sonner";

const ThemeContext = createContext<{
  theme: Theme;
  apply: (theme: Theme) => void;
} | null>(null);

const labels = {
  claro: ["Claro", Sun],
  escuro: ["Escuro", Moon],
  sistema: ["Sistema", Monitor],
} as const;

function applyClass(theme: Theme, darkSystem: boolean) {
  const dark = theme === "escuro" || (theme === "sistema" && darkSystem);
  document.documentElement.classList.toggle("dark", dark);
  return dark;
}

export function ThemeProvider({
  initial,
  children,
}: {
  initial: Theme;
  children: ReactNode;
}) {
  const [theme, setTheme] = useState(initial);
  const [dark, setDark] = useState(initial === "escuro");

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const synchronize = () => setDark(applyClass(theme, media.matches));
    synchronize();
    media.addEventListener("change", synchronize);
    return () => media.removeEventListener("change", synchronize);
  }, [theme]);

  return (
    <ThemeContext.Provider
      value={{
        theme,
        apply: (next) => {
          setTheme(next);
          const secure = location.protocol === "https:" ? "; Secure" : "";
          document.cookie = `${themeCookie}=${next}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
        },
      }}
    >
      {children}
      <Toaster theme={dark ? "dark" : "light"} />
    </ThemeContext.Provider>
  );
}

export function ThemeSelector() {
  const context = useContext(ThemeContext);
  if (!context) return null;
  const [label, Icon] = labels[context.theme];

  return (
    <div className="flex items-center gap-2">
      <Label htmlFor="curciol-theme-control" className="sr-only">
        Tema
      </Label>
      <Select
        value={context.theme}
        onValueChange={(value) => context.apply(value as Theme)}
      >
        <SelectTrigger
          id="curciol-theme-control"
          className="w-auto gap-1 px-2 sm:min-w-24 sm:gap-2 sm:px-3"
        >
          <Icon aria-hidden="true" size={16} />
          <span className="hidden sm:inline">
            <SelectValue>{label}</SelectValue>
          </span>
        </SelectTrigger>
        <SelectContent align="end">
          {Object.entries(labels).map(([value, [name]]) => (
            <SelectItem key={value} value={value}>
              {name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
