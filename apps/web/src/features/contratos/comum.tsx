"use client";

import { Button, EmptyState, Input, LoadingState } from "@curciol/ui";
import {
  useEffect,
  useState,
  type ReactNode,
  type SelectHTMLAttributes,
} from "react";
import { requisitar } from "../../lib/api-cliente";
import { EstadoConsulta, usarDados, usarVersao } from "../processos/comum";

export const base = "/api/contratos/";
export type Opcao = { id: string; nome: string };
export type OpcaoPagamento = Opcao & {
  recebeValor: boolean;
  recebeData: boolean;
  recebeEvento: boolean;
  recebeIndexador: boolean;
};
export type Opcoes = {
  tipos: Opcao[];
  areas: Opcao[];
  assuntos: (Opcao & { areaId: string })[];
  envolvimentos: (Opcao & { tipoProcessoId: string })[];
  opcoes: OpcaoPagamento[];
  indexadores: Opcao[];
  eventos: Opcao[];
  unidades: Opcao[];
};
export type Pagamento = {
  id?: string;
  contratoOpcaoPagamentoId: string;
  valor?: string | null;
  dataPagamento?: string | null;
  contratoEventoId?: string | null;
  complementoIndexador?: string | null;
  unidadeIndexadorId?: string | null;
  contratoIndexadorId?: string | null;
  numeroParcelas: number;
  descritivo?: string | null;
  saldo?: string | null;
  status?: "aberto" | "gerado_com_saldo" | "gerado" | null;
  regerarDescritivo?: boolean;
};
export type Registro = {
  id: string;
  numero: string;
  objeto: string;
  status: "gerado" | "assinado" | "cancelado" | null;
  statusNome?: string | null;
  statusCor?: string | null;
  criadoEm: string;
  tipoProcessoId?: string | null;
  areaId?: string | null;
  areaNome?: string | null;
  assuntoId?: string | null;
  assuntoNome?: string | null;
  clientesNomes?: string[];
  parceirosNomes?: string[];
  envolvimentoId?: string | null;
};
export type Documento = {
  id: string;
  nome?: string;
  arquivoDocxId: string;
  arquivoPdfId: string | null;
  invalidadoEm: string | null;
  dtPreenchimento: string;
};
export type Detalhe = Registro & {
  clientes: {
    clienteId: string;
    nome: string;
    percentual: string | null;
    representantePrincipal?: string;
    tipo?: string;
  }[];
  repasses: { pessoaId: string; nome: string; percentual: string | null }[];
  representantes: Opcao[];
  pagamentos: Pagamento[];
  processos: { id: string; numero: string | null; descricao: string | null }[];
  documentos: Documento[];
  contaReceberId: string | null;
};
export type Acoes = {
  criar: boolean;
  editar: boolean;
  excluir: boolean;
  status: boolean;
  gerar: boolean;
  financeiro: boolean;
  quitar: boolean;
  invalidar: boolean;
  processos: boolean;
  repasses: boolean;
  exportar: boolean;
};
export const rotulosStatus = {
  gerado: "Gerado",
  assinado: "Assinado",
  cancelado: "Cancelado",
};

export function enviar<T = unknown>(
  rota: string,
  dados: object | FormData = {},
) {
  return requisitar<T>(base + rota, {
    method: "POST",
    body: dados instanceof FormData ? dados : JSON.stringify(dados),
  });
}

export function Campo({
  nome,
  children,
}: {
  nome: string;
  children: ReactNode;
}) {
  return (
    <label className="grid min-w-0 gap-1.5 text-sm font-medium">
      <span>{nome}</span>
      {children}
    </label>
  );
}

export function Cartao({ children }: { children: ReactNode }) {
  return (
    <section className="grid gap-4 rounded-lg border border-border bg-card p-4 text-card-foreground shadow-card">
      {children}
    </section>
  );
}

export function Selecao(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className="min-h-11 min-w-0 rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring lg:min-h-9"
    />
  );
}

export function SelecaoOpcoes({
  nome,
  itens,
  valor,
  mudar,
  requerido,
  disabled,
}: {
  nome: string;
  itens: Opcao[];
  valor?: string | null;
  mudar: (id: string) => void;
  requerido?: boolean;
  disabled?: boolean;
}) {
  return (
    <Campo nome={nome}>
      <Selecao
        value={valor ?? ""}
        onChange={(e) => mudar(e.target.value)}
        required={requerido}
        disabled={disabled}
      >
        <option value="">Selecione</option>
        {itens.map(({ id, nome }) => (
          <option key={id} value={id}>
            {nome}
          </option>
        ))}
      </Selecao>
    </Campo>
  );
}

export function BuscaPessoa({
  recurso = "clientes",
  adicionar,
  excluidos = [],
}: {
  recurso?: "clientes" | "representantes" | "repasses" | "escritorio-pessoas";
  adicionar: (item: Opcao) => void;
  excluidos?: string[];
}) {
  const [busca, setBusca] = useState("");
  const [termo, setTermo] = useState("");
  const [versao, recarregar] = usarVersao();
  const rotulo =
    recurso === "clientes"
      ? "Buscar clientes"
      : recurso === "repasses"
        ? "Buscar profissionais ou parceiros"
        : recurso === "escritorio-pessoas"
          ? "Buscar pessoa do escritório"
          : "Buscar representantes";
  useEffect(() => {
    const handle = setTimeout(() => setTermo(busca.trim()), 300);
    return () => clearTimeout(handle);
  }, [busca]);
  const consulta = usarDados<Opcao[]>(
    base + "opcoes/" + recurso + "?busca=" + encodeURIComponent(termo),
    versao,
  );
  return (
    <div className="grid gap-2">
      <Campo nome={rotulo}>
        <Input value={busca} onChange={(e) => setBusca(e.target.value)} />
      </Campo>
      <EstadoConsulta consulta={consulta} carregar={recarregar}>
        {(items) => {
          const disponiveis = items.filter(({ id }) => !excluidos.includes(id));
          return disponiveis.length ? (
            <ul className="grid max-h-44 gap-1 overflow-y-auto rounded-lg border border-border p-1">
              {disponiveis.map((item) => (
                <li key={item.id}>
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-auto w-full justify-start whitespace-normal text-left"
                    onClick={() => adicionar(item)}
                  >
                    {item.nome}
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="Nenhuma pessoa disponível" />
          );
        }}
      </EstadoConsulta>
    </div>
  );
}

export function Modelos({
  origem,
  selecao,
  selecionar,
}: {
  origem: "modelos" | "modelos-contrato" | "avulsos";
  selecao: string[];
  selecionar: (selecao: string[]) => void;
}) {
  const [tipo, setTipo] = useState("");
  const [versao, recarregar] = usarVersao();
  const consulta = usarDados<(Opcao & { tipo: string })[]>(
    base + "opcoes/" + origem,
    versao,
  );
  if (consulta.carregando) return <LoadingState />;
  return (
    <EstadoConsulta consulta={consulta} carregar={recarregar}>
      {(itens) =>
        itens.length ? (
          <fieldset className="grid gap-2">
            <legend className="mb-2 text-sm font-semibold">
              Modelos de documento
            </legend>
            {origem !== "modelos-contrato" && (
              <Campo nome="Tipo de modelo">
                <Selecao
                  value={tipo}
                  onChange={(e) => {
                    setTipo(e.target.value);
                    selecionar([]);
                  }}
                >
                  <option value="">Selecione o tipo de modelo</option>
                  {[...new Set(itens.map((item) => item.tipo))]
                    .sort((a, b) => a.localeCompare(b, "pt-BR"))
                    .map((nome) => (
                      <option key={nome} value={nome}>
                        {nome}
                      </option>
                    ))}
                </Selecao>
              </Campo>
            )}
            {itens
              .filter(
                (item) => origem === "modelos-contrato" || item.tipo === tipo,
              )
              .map((item) => (
                <label
                  key={item.id}
                  className="flex min-h-11 items-center gap-2 rounded-md border border-border px-3 text-sm"
                >
                  <input
                    type="checkbox"
                    className="size-4 accent-primary"
                    checked={selecao.includes(item.id)}
                    onChange={(e) =>
                      selecionar(
                        e.target.checked
                          ? [...selecao, item.id]
                          : selecao.filter((id) => id !== item.id),
                      )
                    }
                  />
                  <span>
                    {item.nome}
                    <span className="ml-2 text-xs text-muted-foreground">
                      {item.tipo}
                    </span>
                  </span>
                </label>
              ))}
          </fieldset>
        ) : (
          <EmptyState title="Nenhum modelo disponível" />
        )
      }
    </EstadoConsulta>
  );
}
