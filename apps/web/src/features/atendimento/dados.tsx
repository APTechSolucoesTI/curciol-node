"use client";

import { dataISOEmSP, formatarBR, horaEmSP } from "@curciol/shared/datas";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  NoPermissionState,
  StatusBadge,
} from "@curciol/ui";
import { useEffect, useState, type ReactNode } from "react";
import type { ProcedimentoHistorico } from "../../components/procedimentos-historicos";
import { ErroApi, requisitar } from "../../lib/api-cliente";

export const apiAtendimento = "/api/atendimento/";
export const classeSelect =
  "h-9 min-w-0 rounded-md border border-input bg-background px-2 text-sm focus-visible:outline-2 focus-visible:outline-ring";
export type Opcao = { id: string; nome: string; cor?: string | null };
export type Opcoes = {
  agendas: Opcao[];
  clientes: Opcao[];
  profissionais: Opcao[];
  procedimentos: Opcao[];
  estados: Opcao[];
  especialidades: Opcao[];
  profissionalPadraoId: string | null;
};
export type Modo = "todos" | "proximos";
export type Situacao = "aguardando_inicio" | "em_andamento" | "finalizado";
export type Acoes = {
  criar: boolean;
  editar: boolean;
  excluir: boolean;
  reabrir: boolean;
  exportar: boolean;
  verCliente: boolean;
  invalidarDocumento: boolean;
};
export type EventoHistorico = {
  id: string;
  data: string;
  historico: string;
  criadoEm: string;
  atualizadoEm: string | null;
};
export type Ficha = {
  registro: {
    id: string;
    clienteId: string;
    profissionalId: string;
    dtInicio: string | null;
    dtFinal: string | null;
    criadoEm: string;
    atualizadoEm: string | null;
    valorTotal: string;
  };
  tipo: "AGENDADO" | "AVULSO";
  cliente: string;
  profissional: string;
  agenda: string | null;
  observacao: string | null;
  situacao: Situacao;
  historicos: EventoHistorico[];
  fichasLegadas: {
    id: string;
    reservaHistoricaId: string | null;
    inicio: string | null;
    fim: string | null;
    informacoes: string | null;
    notas: { id: string; data: string | null; texto: string }[];
    procedimentos: {
      id: string;
      nome: string;
      quantidade: string;
      valor: string | null;
    }[];
  }[];
  procedimentos: {
    item: {
      id: string;
      procedimentoId: string;
      quantidade: string;
      valor: string;
      valorTotal: string;
    };
    nome: string;
  }[];
  procedimentosHistoricos: ProcedimentoHistorico[];
  anexos: { item: { id: string; observacao: string | null }; nome: string }[];
  padroes: Opcao[];
  contratos: { id: string; contratoId: string }[];
};
export type ItemLista = {
  cor?: string | null;
  registro: { id: string; dtInicial: string; dtFinal: string };
  atendimentoId: string | null;
  atendimentoIniciado: boolean;
  podeManipularAtendimento: boolean;
  cliente: string;
  especialidade: string | null;
  agenda: string;
  corAgenda: string | null;
  estado: string;
  situacao: string;
};
export type Lista = {
  itens: ItemLista[];
  total: number;
  page: number;
  pageSize: number;
};
export type ItemCliente = {
  id: string;
  tipo: Ficha["tipo"] | "APMAIL";
  assunto?: string | null;
  emails?: number | null;
  inicio: string | null;
  fim: string | null;
  profissional: string;
  agenda: string | null;
  especialidade: string | null;
  estado: string | null;
  podeAbrir: boolean;
  primeiroHistorico: string | null;
};

export function dataHora(data?: string | null) {
  return data ? formatarBR(data) + " " + horaEmSP(data) : "—";
}
export function dataEntrada(data?: string | null) {
  return data ? dataISOEmSP(data) : "";
}
export function mensagem(erro: unknown) {
  return erro instanceof Error
    ? erro.message
    : "Não foi possível concluir a ação.";
}

export function usarAtendimento<T>(caminho?: string, versao = 0) {
  const [resultado, setResultado] = useState<{ caminho: string; dados: T }>();
  const [falha, setFalha] = useState<{ caminho: string; erro: unknown }>();
  const [carregando, setCarregando] = useState(Boolean(caminho));
  const [tentativa, setTentativa] = useState(0);
  useEffect(() => {
    if (!caminho) return;
    const ctrl = new AbortController();
    setFalha(undefined);
    setCarregando(true);
    requisitar<T>(apiAtendimento + caminho, { signal: ctrl.signal })
      .then((dados) => {
        if (!ctrl.signal.aborted) setResultado({ caminho, dados });
      })
      .catch((erro: unknown) => {
        if (!ctrl.signal.aborted) setFalha({ caminho, erro });
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setCarregando(false);
      });
    return () => ctrl.abort();
  }, [caminho, versao, tentativa]);
  const erro = falha?.caminho === caminho ? falha?.erro : undefined;
  const dados = resultado?.caminho === caminho ? resultado?.dados : undefined;
  return {
    dados,
    erro,
    tentar: () => setTentativa((n) => n + 1),
    carregando: carregando || Boolean(caminho && dados === undefined && !erro),
  };
}

export function EstadoAtendimento<T>({
  consulta,
  children,
}: {
  consulta: ReturnType<typeof usarAtendimento<T>>;
  children: (dados: T) => ReactNode;
}) {
  if (
    consulta.erro instanceof ErroApi &&
    [401, 403].includes(consulta.erro.status)
  )
    return <NoPermissionState />;
  if (consulta.erro instanceof ErroApi && consulta.erro.status === 404)
    return <EmptyState title="Registro não encontrado" />;
  if (consulta.erro)
    return (
      <ErrorState
        description={mensagem(consulta.erro)}
        onRetry={consulta.tentar}
      />
    );
  if (consulta.dados !== undefined) return children(consulta.dados);
  return <LoadingState />;
}

export function enviarAtendimento<T>(caminho: string, dados: object = {}) {
  return requisitar<T>(apiAtendimento + caminho, {
    method: "POST",
    body: JSON.stringify(dados),
  });
}

export function BadgeAtendimento({
  estado,
  rotulo,
  cor,
}: {
  estado: string;
  rotulo: string;
  cor?: string | null;
}) {
  const tipo = ["confirmado", "atendido", "finalizado"].includes(estado)
    ? "success"
    : ["em_atendimento", "em_andamento"].includes(estado)
      ? "progress"
      : estado === "nao_compareceu"
        ? "warning"
        : estado === "cancelado"
          ? "destructive"
          : "default";
  return <StatusBadge status={tipo} label={rotulo} cor={cor} />;
}
