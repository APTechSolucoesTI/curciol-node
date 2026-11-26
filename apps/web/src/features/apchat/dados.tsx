"use client";

import {
  ErrorState,
  LoadingState,
  NoPermissionState,
  type TableQuery,
} from "@curciol/ui";
import { useEffect, useState } from "react";
import { ErroApi, requisitar } from "../../lib/api-cliente";

export function apiApchat(escritorioId: number | string, caminho: string) {
  return "/api/apchat/" + encodeURIComponent(escritorioId) + "/" + caminho;
}

export function enviarApchat<T = void>(
  url: string,
  method: "POST" | "PUT" | "DELETE",
  entrada?: unknown,
  signal?: AbortSignal,
) {
  return requisitar<T>(url, {
    method,
    signal,
    body: entrada === undefined ? undefined : JSON.stringify(entrada),
  });
}

export type ListaApchat<T> = {
  itens: T[];
  total: number;
  page: number;
  pageSize: number;
};
export const consultaInicial = { page: 1, pageSize: 10 };

export function queryApchat(
  consulta: TableQuery,
  filtros: Record<string, string | undefined>,
) {
  const parametros = new URLSearchParams({
    page: String(consulta.page),
    pageSize: String(consulta.pageSize),
  });
  for (const [chave, valor] of Object.entries({
    sort: consulta.sort,
    dir: consulta.dir,
    ...filtros,
  }))
    if (valor?.trim()) parametros.set(chave, valor.trim());
  return "?" + parametros.toString();
}

export function usarApchat<T>(url: string | null) {
  const [dados, setDados] = useState<T>();
  const [erro, setErro] = useState<unknown>();
  const [carregando, setCarregando] = useState(Boolean(url));
  const [versao, setVersao] = useState(0);
  useEffect(() => {
    if (!url) return;
    const controle = new AbortController();
    void Promise.resolve().then(async () => {
      if (controle.signal.aborted) return;
      setCarregando(true);
      setErro(undefined);
      try {
        const resposta = await requisitar<T>(url, { signal: controle.signal });
        if (!controle.signal.aborted) setDados(resposta);
      } catch (falha) {
        if (!controle.signal.aborted) setErro(falha);
      } finally {
        if (!controle.signal.aborted) setCarregando(false);
      }
    });
    return () => controle.abort();
  }, [url, versao]);
  return { dados, erro, carregando, atualizar: () => setVersao((v) => v + 1) };
}

export function erroApchat(erro: unknown) {
  return erro instanceof Error
    ? erro.message
    : "Não foi possível concluir a ação.";
}

export function EstadoApchat({
  erro,
  carregando,
  atualizar,
}: {
  erro: unknown;
  carregando: boolean;
  atualizar?: () => void;
}) {
  if (erro instanceof ErroApi && [401, 403].includes(erro.status))
    return <NoPermissionState />;
  if (erro) return <ErrorState title={erroApchat(erro)} onRetry={atualizar} />;
  return carregando ? (
    <LoadingState label="Carregando dados do APChat" />
  ) : null;
}
