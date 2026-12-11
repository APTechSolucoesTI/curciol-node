"use client";

import {
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  NoPermissionState,
  type TableQuery,
} from "@curciol/ui";
import { Money } from "@curciol/shared/money";
import { useEstadoListagem } from "@curciol/ui";
import { useEffect, useId, useState, type ReactNode } from "react";
import { ErroApi, requisitar } from "../../lib/api-cliente";
import { usarDados } from "../processos/comum";

export const apiLevantamentos = "/api/levantamentos/";
export type Opcao = { id: string; nome: string };

export function usarLevantamentos<T>(recurso?: string, versao = 0) {
  return usarDados<T>(recurso ? apiLevantamentos + recurso : undefined, versao);
}

export function EstadoLevantamentos<T>({
  consulta,
  tentar,
  children,
}: {
  consulta: ReturnType<typeof usarLevantamentos<T>>;
  tentar: () => void;
  children: (dados: T) => ReactNode;
}) {
  if (
    consulta.erro instanceof ErroApi &&
    [401, 403].includes(consulta.erro.status)
  )
    return <NoPermissionState />;
  if (consulta.erro) return <ErrorState onRetry={tentar} />;
  if (consulta.carregando) return <LoadingState />;
  return consulta.dados ? (
    children(consulta.dados)
  ) : (
    <EmptyState title="Nenhum registro encontrado" />
  );
}

export function enviarLevantamento<T>(
  recurso: string,
  dados: object,
  signal?: AbortSignal,
) {
  return requisitar<T>(apiLevantamentos + recurso, {
    method: "POST",
    body: JSON.stringify(dados),
    signal,
  });
}

export function dinheiro(valor?: string | null) {
  return valor == null ? "—" : Money.of(valor).toFormatoBR();
}

export function CampoLev({
  rotulo,
  ...props
}: React.ComponentProps<typeof Input> & { rotulo: string }) {
  const id = useId();
  return (
    <div className="grid gap-1">
      <label className="text-sm font-medium" htmlFor={id}>
        {rotulo}
      </label>
      <Input id={id} {...props} />
    </div>
  );
}

export function SeletorLev({
  rotulo,
  opcoes,
  ...props
}: React.ComponentProps<"select"> & {
  rotulo: string;
  opcoes: Opcao[];
}) {
  const id = useId();
  return (
    <div className="grid gap-1">
      <label className="text-sm font-medium" htmlFor={id}>
        {rotulo}
      </label>
      <select
        id={id}
        className="min-h-11 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-9"
        {...props}
      >
        <option value="">Selecionar</option>
        {opcoes.map((v) => (
          <option key={v.id} value={v.id}>
            {v.nome}
          </option>
        ))}
      </select>
    </div>
  );
}

export function usarListaLevantamentos<T>(
  recurso: string,
  filtros: Record<string, string>,
  busca: string,
  versao = 0,
  filtrosDaTabela?: (filtros: Record<string, string>) => Record<string, string>,
) {
  const [q, mudarBusca] = useState(busca);
  useEffect(() => {
    const timer = setTimeout(() => mudarBusca(busca), 350);
    return () => clearTimeout(timer);
  }, [busca]);
  const assinatura = JSON.stringify([filtros, q]);
  const [estado, mudar] = useEstadoListagem<{
    assinatura: string;
    query: TableQuery;
  }>("consulta:" + recurso, {
    assinatura,
    query: { page: 1, pageSize: 20 },
  });
  const query =
    estado.assinatura === assinatura
      ? estado.query
      : { ...estado.query, page: 1 };
  const parametros = new URLSearchParams();
  const { filters, ...paginacao } = query;
  for (const [campo, valor] of Object.entries({
    ...filtros,
    ...filtrosDaTabela?.(filters ?? {}),
    ...paginacao,
    q,
  }))
    if (valor) parametros.set(campo, String(valor));
  const consulta = usarDados<{
    itens: T[];
    total: number;
    page: number;
    pageSize: number;
    resumo?: { aPagar: string; pago: string };
    porPessoa?: {
      pessoaId: string;
      nome: string;
      aPagar: string;
      pago: string;
    }[];
  }>(apiLevantamentos + recurso + "?" + parametros.toString(), versao, true);
  return {
    consulta,
    query,
    parametros,
    mudar: (atual: TableQuery) => mudar({ assinatura, query: atual }),
  };
}
