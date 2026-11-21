"use client";

import { Money } from "@curciol/shared/money";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@curciol/ui";
import { useEffect, useState } from "react";
import { postAgenda } from "./dados";

type Linha = {
  pessoaId: string;
  nome: string;
  percentual: string;
  valor: string;
};
export function DivisaoParceria({
  agendaId,
  parceriaId,
  valor,
}: {
  agendaId?: string;
  parceriaId?: string | null;
  valor: string;
}) {
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(false);
  useEffect(() => {
    if (!agendaId || !parceriaId || !/^\d+(?:\.\d{1,2})?$/.test(valor)) return;
    const ctrl = new AbortController();
    setCarregando(true);
    setErro("");
    const t = setTimeout(() => {
      postAgenda<Linha[]>(
        "opcoes/parcerias/previa",
        { agendaId, parceriaId, valor },
        ctrl.signal,
      )
        .then((resultado) => {
          if (!ctrl.signal.aborted) setLinhas(resultado);
        })
        .catch((falha: unknown) => {
          if (!ctrl.signal.aborted)
            setErro(
              falha instanceof Error ? falha.message : "Prévia indisponível.",
            );
        })
        .finally(() => {
          if (!ctrl.signal.aborted) setCarregando(false);
        });
    }, 700);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [agendaId, parceriaId, valor]);
  if (!agendaId) return null;
  if (!parceriaId)
    return (
      <p className="text-sm text-muted-foreground">
        Escolha a parceria de repasse para ver quanto fica com cada colaborador.
      </p>
    );
  if (!/^\d+(?:\.\d{1,2})?$/.test(valor)) return null;
  if (carregando)
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Calculando divisão…
      </p>
    );
  if (erro)
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {erro}
      </p>
    );
  if (!linhas.length) return null;
  return (
    <section aria-label="Divisão por colaborador" className="space-y-2">
      <h3 className="text-sm font-semibold">Divisão por colaborador</h3>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Colaborador</TableHead>
            <TableHead className="text-right">Porcentagem</TableHead>
            <TableHead className="text-right">Valor</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {linhas.map((item) => (
            <TableRow key={item.pessoaId}>
              <TableCell>{item.nome}</TableCell>
              <TableCell className="text-right tabular-nums">
                {Money.of(item.percentual).toString().replace(".", ",")}%
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {Money.of(item.valor).toFormatoBR()}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <p className="text-right text-sm">
        Total {Money.of(valor).toFormatoBR()}
      </p>
    </section>
  );
}
