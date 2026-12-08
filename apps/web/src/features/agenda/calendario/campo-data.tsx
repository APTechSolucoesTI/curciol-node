"use client";

import { formatarBR } from "@curciol/shared/datas";
import {
  Button,
  Calendar,
  Input,
  Label,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@curciol/ui";
import { CalendarDays } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { converterDataDoFiltro } from "./dias";

export function CampoDataAgenda({
  rotulo,
  valor,
  alterar,
}: {
  rotulo: string;
  valor?: string;
  alterar: (valor: string) => void;
}) {
  const id = useId();
  const [texto, setTexto] = useState(() => (valor ? formatarBR(valor) : ""));
  const [aberto, setAberto] = useState(false);
  const [editado, setEditado] = useState(false);
  const invalido = editado && texto !== "" && !converterDataDoFiltro(texto);
  useEffect(() => {
    setTexto(valor ? formatarBR(valor) : "");
    setEditado(false);
  }, [valor]);

  return (
    <div className="grid min-w-0 gap-1">
      <Label htmlFor={id}>{rotulo}</Label>
      <div className="relative">
        <Input
          id={id}
          value={texto}
          inputMode="numeric"
          placeholder="dd/mm/aaaa"
          className="pr-11"
          aria-invalid={invalido || undefined}
          aria-describedby={invalido ? `${id}-erro` : undefined}
          onBlur={() => setEditado(true)}
          onChange={(evento) => {
            const digitos = evento.target.value.replace(/\D/g, "").slice(0, 8);
            const formatado = [
              digitos.slice(0, 2),
              digitos.slice(2, 4),
              digitos.slice(4),
            ]
              .filter(Boolean)
              .join("/");
            setTexto(formatado);
            const dia = converterDataDoFiltro(formatado);
            if (dia || !formatado) alterar(dia ?? "");
          }}
        />
        <Popover open={aberto} onOpenChange={setAberto}>
          <PopoverTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="absolute right-0 top-0"
              aria-label={`Abrir calendário para ${rotulo.toLowerCase()}`}
            >
              <CalendarDays aria-hidden />
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-60 max-w-[calc(100vw-2rem)]">
            <Label className="grid gap-1">
              Selecionar {rotulo.toLowerCase()}
              <Calendar
                value={valor ?? ""}
                onChange={(evento) => {
                  const dia = evento.target.value;
                  if (dia && !/^\d{4}-\d{2}-\d{2}$/.test(dia)) return;
                  setTexto(dia ? formatarBR(dia) : "");
                  alterar(dia);
                  setAberto(false);
                }}
              />
            </Label>
          </PopoverContent>
        </Popover>
      </div>
      {invalido && (
        <p id={`${id}-erro`} role="status" className="text-xs text-destructive">
          Informe uma data válida no formato dd/mm/aaaa.
        </p>
      )}
    </div>
  );
}
