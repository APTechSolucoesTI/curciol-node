"use client";

import { ArrowDown, ArrowUp, Settings2 } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "../ui/dialog";
import { fieldStyle } from "../ui/input";
import { Label } from "../ui/label";

export const pageSizes = [10, 20, 30, 50, 100] as const;

export type ColumnSettings = {
  order: string[];
  visibility: Record<string, boolean>;
  pageSize: number;
};

type ColumnOption = { id: string; label: string; required: boolean };
type ColumnSettingsDialogProps = {
  columns: ColumnOption[];
  settings: ColumnSettings;
  onApply: (settings: ColumnSettings) => void;
};

export function ColumnSettingsDialog({
  columns,
  settings,
  onApply,
}: ColumnSettingsDialogProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(settings);

  function move(from: number, offset: number) {
    const to = from + offset;
    setDraft(({ order, ...current }) => {
      const next = [...order];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return { ...current, order: next };
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) setDraft(settings);
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Settings2 aria-hidden="true" />
          Colunas
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Configurar colunas</DialogTitle>
          <DialogDescription>
            Escolha as colunas visíveis e a ordem da listagem.
          </DialogDescription>
        </DialogHeader>
        <ul className="grid max-h-72 gap-1 overflow-y-auto">
          {draft.order.map((columnId, index) => {
            const column = columns.find((option) => option.id === columnId);
            if (!column) return null;
            const optionId = id + "-" + index;
            return (
              <li
                key={columnId}
                className="flex items-center gap-1 rounded-md border border-border px-2"
              >
                <label
                  htmlFor={optionId}
                  className="flex min-h-11 flex-1 items-center gap-2 text-sm lg:min-h-8"
                >
                  <Checkbox
                    id={optionId}
                    disabled={column.required}
                    checked={
                      column.required || draft.visibility[columnId] !== false
                    }
                    onCheckedChange={(checked) => {
                      setDraft((current) => ({
                        ...current,
                        visibility: {
                          ...current.visibility,
                          [columnId]: checked === true,
                        },
                      }));
                    }}
                  />
                  {column.label}
                </label>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={"Mover " + column.label + " para cima"}
                  disabled={index === 0}
                  onClick={() => move(index, -1)}
                >
                  <ArrowUp aria-hidden="true" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={"Mover " + column.label + " para baixo"}
                  disabled={index === draft.order.length - 1}
                  onClick={() => move(index, 1)}
                >
                  <ArrowDown aria-hidden="true" />
                </Button>
              </li>
            );
          })}
        </ul>
        <div className="mt-4 grid gap-1.5">
          <Label htmlFor={id}>Registros por página</Label>
          <select
            id={id}
            className={fieldStyle + " h-11 lg:h-9"}
            value={draft.pageSize}
            onChange={(event) => {
              const pageSize = Number(event.target.value);
              setDraft((current) => ({ ...current, pageSize }));
            }}
          >
            {pageSizes.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </div>
        <DialogFooter>
          <Button
            variant="ghost"
            onClick={() =>
              setDraft({
                order: columns.map(({ id }) => id),
                visibility: {},
                pageSize: 10,
              })
            }
          >
            Restaurar padrão
          </Button>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancelar
          </Button>
          <Button
            onClick={() => {
              onApply(draft);
              setOpen(false);
            }}
          >
            Aplicar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
