"use client";

import { ChevronDown } from "lucide-react";
import { useId } from "react";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Checkbox } from "./ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";

export function FilterPopover({
  label,
  options,
  selected,
  onChange,
}: {
  label: string;
  options: { value: string; label: string }[];
  selected: string[];
  onChange: (values: string[]) => void;
}) {
  const id = useId();
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm">
          {label}:{" "}
          {selected.length ? (
            <Badge variant="active">{selected.length}</Badge>
          ) : (
            "todos"
          )}
          <ChevronDown aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-64" aria-label={label}>
        <div className="grid max-h-64 gap-1 overflow-y-auto">
          {options.map((option, index) => {
            const optionId = id + "-" + index;
            return (
              <label
                key={option.value}
                htmlFor={optionId}
                className="flex min-h-11 cursor-pointer items-center gap-2 rounded-sm px-2 text-sm hover:bg-muted lg:min-h-8"
              >
                <Checkbox
                  id={optionId}
                  checked={selected.includes(option.value)}
                  onCheckedChange={(checked) => {
                    onChange(
                      checked
                        ? [...selected, option.value]
                        : selected.filter((value) => value !== option.value),
                    );
                  }}
                />
                {option.label}
              </label>
            );
          })}
        </div>
        <div className="mt-2 flex justify-between border-t border-border pt-2">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => onChange(options.map(({ value }) => value))}
          >
            Todos
          </Button>
          <Button size="sm" variant="ghost" onClick={() => onChange([])}>
            Limpar
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
