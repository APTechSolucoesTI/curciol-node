"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
  type ReactNode,
  type SetStateAction,
} from "react";
import { PreferenciasTabelaProvider } from "./preferencias-tabela";
import type { ColumnSettings } from "./column-settings-dialog";

const prefixo = "curciol:listagens:";
const vazio = () => 0;
const semInscricao = () => () => {};

export function limparSessaoListagens(
  tipo: "equipe" | "portal",
  manter?: string,
) {
  try {
    for (const chave of Object.keys(sessionStorage)) {
      if (chave.startsWith(prefixo + tipo + ":") && chave !== manter)
        sessionStorage.removeItem(chave);
    }
  } catch {
    // O navegador pode bloquear o armazenamento. A sessão continua em memória.
  }
}

function criarSessao(chave: string) {
  let valores: Map<string, unknown> | undefined;
  const ouvintes = new Set<() => void>();
  const filtros = new Map<
    string,
    Map<string, () => { quantidade: number; limpar: () => void }>
  >();
  const avisar = () => ouvintes.forEach((ouvinte) => ouvinte());
  function dados() {
    if (!valores) {
      try {
        const registro: unknown = JSON.parse(
          (chave && sessionStorage.getItem(chave)) || "{}",
        );
        valores = new Map(
          registro && typeof registro === "object" && !Array.isArray(registro)
            ? Object.entries(registro)
            : [],
        );
      } catch {
        valores = new Map();
      }
    }
    return valores;
  }
  function gravar(id: string, valor: unknown) {
    if (valor === undefined) dados().delete(id);
    else dados().set(id, valor);
    try {
      if (chave)
        sessionStorage.setItem(
          chave,
          JSON.stringify(Object.fromEntries(dados())),
        );
    } catch {
      // O estado em memória continua disponível.
    }
    avisar();
  }
  return {
    ler: (id: string) => dados().get(id),
    gravar,
    inscrever(ouvinte: () => void) {
      ouvintes.add(ouvinte);
      return () => {
        ouvintes.delete(ouvinte);
      };
    },
    registrar(
      pagina: string,
      id: string,
      filtro: () => { quantidade: number; limpar: () => void },
    ) {
      const existentes = filtros.get(pagina) ?? new Map();
      filtros.set(pagina, existentes);
      existentes.set(id, filtro);
      avisar();
      return () => {
        existentes.delete(id);
        if (!existentes.size) filtros.delete(pagina);
        avisar();
      };
    },
    ativos: (pagina: string) =>
      [...(filtros.get(pagina)?.values() ?? [])].reduce(
        (total, filtro) => total + filtro().quantidade,
        0,
      ),
    limpar: (pagina: string) =>
      filtros.get(pagina)?.forEach((filtro) => filtro().limpar()),
  };
}

const Contexto = createContext<{
  sessao: ReturnType<typeof criarSessao>;
  pagina: string;
} | null>(null);

export function SessaoListagens({
  escopo,
  pagina,
  tipo = "equipe",
  children,
}: {
  escopo: string;
  pagina: string;
  tipo?: "equipe" | "portal";
  children: ReactNode;
}) {
  const chave = prefixo + tipo + ":" + escopo;
  const sessao = useMemo(() => criarSessao(chave), [chave]);
  const preferencias = useMemo(
    () => ({
      async ler(listKey: string) {
        return (
          (sessao.ler("colunas:" + listKey) as ColumnSettings | undefined) ??
          null
        );
      },
      async salvar(listKey: string, dados: ColumnSettings) {
        sessao.gravar("colunas:" + listKey, dados);
      },
    }),
    [sessao],
  );
  useEffect(() => limparSessaoListagens(tipo, chave), [tipo, chave]);
  return (
    <Contexto.Provider value={{ sessao, pagina }}>
      <PreferenciasTabelaProvider value={preferencias}>
        {children}
      </PreferenciasTabelaProvider>
    </Contexto.Provider>
  );
}

function contar(valor: unknown, padrao: unknown): number {
  if (Object.is(valor, padrao)) return 0;
  if (Array.isArray(valor) || Array.isArray(padrao))
    return Number(JSON.stringify(valor) !== JSON.stringify(padrao));
  if (valor && typeof valor === "object") {
    const anterior = padrao && typeof padrao === "object" ? padrao : {};
    const chaves = new Set([...Object.keys(valor), ...Object.keys(anterior)]);
    return [...chaves].reduce(
      (total, chave) =>
        total +
        contar(
          (valor as Record<string, unknown>)[chave],
          (anterior as Record<string, unknown>)[chave],
        ),
      0,
    );
  }
  return Number(
    (typeof valor === "string" ? valor.trim() : (valor ?? "")) !==
      (typeof padrao === "string" ? padrao.trim() : (padrao ?? "")),
  );
}

export function useEstadoListagem<T>(
  id: string,
  padrao: T,
  filtro = false,
  grupo = "",
) {
  const contexto = useContext(Contexto);
  const sessao = contexto?.sessao;
  const pagina = (contexto?.pagina ?? "") + grupo;
  const chave = pagina + ":" + id;
  const referencia = useRef({ chave, padrao });
  if (referencia.current.chave !== chave)
    referencia.current = { chave, padrao };
  const local = useMemo(() => criarSessao(""), []);
  const fonte = sessao ?? local;
  const valor = useSyncExternalStore(
    fonte.inscrever,
    () => (fonte.ler(chave) as T | undefined) ?? referencia.current.padrao,
    () => referencia.current.padrao,
  );
  useEffect(() => {
    if (!filtro || !sessao) return;
    return sessao.registrar(pagina, chave, () => ({
      quantidade: contar(
        sessao.ler(chave) ?? referencia.current.padrao,
        referencia.current.padrao,
      ),
      limpar: () => sessao.gravar(chave, undefined),
    }));
  }, [filtro, sessao, pagina, chave]);
  const mudar = useCallback(
    (atualizar: SetStateAction<T>) => {
      const atual =
        (fonte.ler(chave) as T | undefined) ?? referencia.current.padrao;
      fonte.gravar(
        chave,
        typeof atualizar === "function"
          ? (atualizar as (anterior: T) => T)(atual)
          : atualizar,
      );
    },
    [fonte, chave],
  );
  return [valor, mudar] as const;
}

export function useFiltrosDaListagem(grupo = "") {
  const contexto = useContext(Contexto);
  const sessao = contexto?.sessao;
  const pagina = (contexto?.pagina ?? "") + grupo;
  const ativos = useSyncExternalStore(
    sessao?.inscrever ?? semInscricao,
    () => sessao?.ativos(pagina) ?? 0,
    vazio,
  );
  return { ativos, limpar: () => sessao?.limpar(pagina) };
}
