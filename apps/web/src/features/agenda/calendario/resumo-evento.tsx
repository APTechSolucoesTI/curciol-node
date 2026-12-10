"use client";

import { dataISOEmSP, formatarBR, horaEmSP } from "@curciol/shared/datas";
import { Button, Popover, PopoverContent, PopoverTrigger } from "@curciol/ui";
import { LockKeyhole } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import estilos from "./cartoes.module.css";

export function LinhaResumo({
  titulo,
  valor,
}: {
  titulo: string;
  valor?: ReactNode;
}) {
  if (!valor) return null;
  return (
    <div>
      <dt className="font-semibold">{titulo}</dt>
      <dd className="whitespace-pre-wrap break-words">{valor}</dd>
    </div>
  );
}

export function horarioDoResumo(inicio: string, fim: string) {
  const termino =
    dataISOEmSP(inicio) === dataISOEmSP(fim)
      ? horaEmSP(fim)
      : `${formatarBR(fim)} ${horaEmSP(fim)}`;
  return `${formatarBR(inicio)} ${horaEmSP(inicio)} às ${termino}`;
}

export function BloqueiosDoDia({
  bloqueios,
  dia,
  abrir,
}: {
  bloqueios: {
    id: string;
    inicio: string;
    fim: string;
    agenda?: string;
    observacao?: string | null;
  }[];
  dia: string;
  abrir: (id: string) => void;
}) {
  const [modo, setModo] = useState<"hover" | "fixo">();
  const temporizador = useRef<ReturnType<typeof setTimeout>>(undefined);
  const gatilho = useRef<HTMLButtonElement>(null);
  const corpo = useRef<HTMLUListElement>(null);
  const fixo = useRef(false);
  useEffect(() => () => clearTimeout(temporizador.current), []);
  useEffect(() => {
    if (modo === "fixo") corpo.current?.focus();
  }, [modo]);
  function cancelarFechamento() {
    clearTimeout(temporizador.current);
  }
  function programarFechamento() {
    cancelarFechamento();
    temporizador.current = setTimeout(() => {
      setModo((atual) => (atual === "hover" ? undefined : atual));
    }, 160);
  }
  const titulo =
    bloqueios.length === 1 ? "1 bloqueio" : `${bloqueios.length} bloqueios`;
  return (
    <Popover
      open={Boolean(modo)}
      onOpenChange={(aberto) => {
        if (!aberto) setModo(undefined);
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          ref={gatilho}
          variant="ghost"
          size="icon"
          className="size-11 lg:size-7"
          aria-label={`${titulo} em ${formatarBR(dia)}`}
          onPointerEnter={(evento) => {
            cancelarFechamento();
            if (evento.pointerType === "mouse" && !fixo.current)
              setModo("hover");
          }}
          onPointerLeave={programarFechamento}
          onClick={(evento) => {
            evento.preventDefault();
            cancelarFechamento();
            if (modo === "fixo") setModo(undefined);
            else {
              fixo.current = true;
              setModo("fixo");
            }
          }}
        >
          <LockKeyhole className="text-warning-foreground" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        aria-label={titulo}
        className={`w-80 overflow-hidden text-xs ${estilos.painel}`}
        side="right"
        onPointerEnter={cancelarFechamento}
        onPointerLeave={programarFechamento}
        onOpenAutoFocus={(evento) => {
          evento.preventDefault();
          if (fixo.current) corpo.current?.focus();
        }}
        onCloseAutoFocus={(evento) => {
          if (!fixo.current) evento.preventDefault();
          fixo.current = false;
        }}
      >
        <p className="border-b border-border bg-muted px-3 py-2 font-semibold">
          {titulo}
        </p>
        <ul
          ref={corpo}
          className="max-h-[min(60dvh,24rem)] divide-y divide-border overflow-auto px-3"
          tabIndex={0}
          aria-label="Relatório de bloqueios"
        >
          {bloqueios.map((bloqueio) => (
            <li key={bloqueio.id} className="space-y-1 py-2">
              <dl className="space-y-1">
                <LinhaResumo
                  titulo="Horário"
                  valor={horarioDoResumo(bloqueio.inicio, bloqueio.fim)}
                />
                <LinhaResumo titulo="Agenda" valor={bloqueio.agenda} />
                <LinhaResumo titulo="Observação" valor={bloqueio.observacao} />
              </dl>
              <Button
                size="sm"
                variant="ghost"
                className={estilos.abrirBloqueio}
                onClick={() => {
                  gatilho.current?.focus();
                  fixo.current = false;
                  setModo(undefined);
                  abrir(bloqueio.id);
                }}
              >
                Abrir bloqueio
              </Button>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
