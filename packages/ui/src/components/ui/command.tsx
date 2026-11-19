"use client";

import {
  createContext,
  useContext,
  useState,
  type ComponentProps,
  type KeyboardEvent,
} from "react";
import { Search } from "lucide-react";
import { cn } from "../../lib/utils";
import { Input } from "./input";

const CommandSearch = createContext({
  query: "",
  setQuery: (_query: string) => {},
});

function normalize(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .trim()
    .toLocaleLowerCase("pt-BR");
}

export function Command({
  className,
  onKeyDown,
  ...props
}: ComponentProps<"div">) {
  const [query, setQuery] = useState("");

  function moveFocus(event: KeyboardEvent<HTMLDivElement>) {
    onKeyDown?.(event);
    if (event.defaultPrevented || !["ArrowDown", "ArrowUp"].includes(event.key))
      return;
    const options = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>(
        "button[data-command-item]:not(:disabled)",
      ),
    );
    if (!options.length) return;
    const current = options.findIndex(
      (option) => option === document.activeElement,
    );
    const offset = event.key === "ArrowDown" ? 1 : -1;
    const next =
      current === -1 && offset === -1
        ? options.length - 1
        : (current + offset + options.length) % options.length;
    event.preventDefault();
    options[next].focus();
  }

  return (
    <CommandSearch.Provider value={{ query, setQuery }}>
      <div
        className={cn(
          "rounded-md border border-border bg-popover text-popover-foreground",
          className,
        )}
        onKeyDown={moveFocus}
        {...props}
      />
    </CommandSearch.Provider>
  );
}

export function CommandInput({
  className,
  ...props
}: Omit<ComponentProps<typeof Input>, "value" | "onChange">) {
  const { query, setQuery } = useContext(CommandSearch);
  return (
    <div className="relative p-1">
      <Search
        className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground"
        size={16}
      />
      <Input
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        className={cn("pl-9", className)}
        {...props}
      />
    </div>
  );
}

export function CommandList({ className, ...props }: ComponentProps<"ul">) {
  return (
    <ul className={cn("max-h-72 overflow-y-auto p-1", className)} {...props} />
  );
}

type CommandItemProps = Omit<ComponentProps<"button">, "value" | "onSelect"> & {
  value: string;
  onSelect?: (value: string) => void;
};

export function CommandItem({
  value,
  onSelect,
  onClick,
  className,
  ...props
}: CommandItemProps) {
  const { query } = useContext(CommandSearch);
  if (!normalize(value).includes(normalize(query))) return null;
  return (
    <li>
      <button
        type="button"
        data-command-item=""
        className={cn(
          "flex min-h-11 w-full items-center rounded-sm px-2 text-left text-sm hover:bg-muted lg:min-h-8",
          className,
        )}
        onClick={(event) => {
          onClick?.(event);
          if (!event.defaultPrevented) onSelect?.(value);
        }}
        {...props}
      />
    </li>
  );
}
