"use client";

import { Search, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { cn } from "../lib/utils";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";

export function SearchInput({
  label = "Buscar",
  placeholder = "Buscar…",
  defaultValue = "",
  onSearch,
  loading = false,
  delay = 400,
  className,
}: {
  label?: string;
  placeholder?: string;
  defaultValue?: string;
  onSearch: (value: string) => void;
  loading?: boolean;
  delay?: number;
  className?: string;
}) {
  const id = useId();
  const [value, setValue] = useState(defaultValue);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const onSearchRef = useRef(onSearch);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    onSearchRef.current = onSearch;
  }, [onSearch]);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    setValue(defaultValue);
    clearTimeout(timer.current);
  }, [defaultValue]);

  function update(next: string) {
    setValue(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => onSearchRef.current(next), delay);
  }

  return (
    <div className={cn("relative w-full max-w-80 sm:w-64", className)}>
      <Label htmlFor={id} className="sr-only">
        {label}
      </Label>
      <Search
        aria-hidden="true"
        size={16}
        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        id={id}
        ref={input}
        type="search"
        value={value}
        placeholder={placeholder}
        className={cn(
          "pl-9 [&::-webkit-search-cancel-button]:hidden",
          value && "pr-12",
        )}
        onChange={(event) => update(event.target.value)}
      />
      {value && (
        <Button
          variant="ghost"
          size="icon"
          className="absolute right-0 top-1/2 -translate-y-1/2"
          aria-label="Limpar busca"
          onClick={() => {
            update("");
            input.current?.focus();
          }}
        >
          <X aria-hidden="true" />
        </Button>
      )}
      {loading && (
        <span role="status" className="sr-only">
          Atualizando resultados
        </span>
      )}
    </div>
  );
}
