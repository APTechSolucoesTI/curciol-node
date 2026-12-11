"use client";

import {
  EmptyState,
  ErrorState,
  LoadingState,
  NoPermissionState,
} from "@curciol/ui";
import {
  combinarDataHoraSP,
  formatarBR,
  horaEmSP,
} from "@curciol/shared/datas";
import { useEffect, useState, type ReactNode } from "react";
import type { ProcedimentoHistorico } from "../../components/procedimentos-historicos";
import { ErroApi, requisitar } from "../../lib/api-cliente";

export const apiAgenda = "/api/agenda/";
export type Opcao = { id: string; nome: string; cor?: string | null };
export type Agenda = Opcao & {
  profissionalId: string;
  procedimentoId: string | null;
  horarioInicial: string;
  horarioFinal: string;
  horarioInicioIntervalo: string | null;
  horarioFimIntervalo: string | null;
  duracao: number;
  dias: number[];
  cor: string | null;
  aceitaAgendamentoOnline: boolean;
  permiteChoqueHorario: boolean;
};
export type AgendaVisivel = {
  agenda: Agenda;
  profissional: string;
  propria: boolean;
};
export type Opcoes = {
  agendas: AgendaVisivel[];
  clientes: Opcao[];
  procedimentos: (Opcao & { valor: string })[];
  tipos: Opcao[];
  estados: (Opcao & { cor: string; codigo: string })[];
  especialidades: (Opcao & { profissionalId: string })[];
};
export type Registro = {
  id: string;
  escritorioId?: string;
  agendaId: string;
  clienteId: string;
  dtInicial: string;
  dtFinal: string;
  especialidadeId: string | null;
  observacao: string | null;
  online: boolean;
  linkReuniao: string | null;
  parceriaLevantamentoId: string | null;
};
export type Item = {
  registro: Registro;
  agenda: string;
  cliente: string;
  profissional: string;
  estado: string;
  situacao: string;
  especialidade: string | null;
  telefone: string | null;
  cor: string;
  corAgenda: string | null;
  procedimentosCalendario?: string[];
  cadastroIncompleto?: boolean;
};
export type Detalhe = Item & {
  podeEditarAgenda: boolean;
  podeManipularAtendimento: boolean;
  financeiroGerado: boolean;
  pendenciasCadastro: string[];
  historico: {
    data: string;
    evento: string | null;
    estado: string;
    observacao: string | null;
    usuario: string | null;
  }[];
  procedimentos: {
    id: string;
    procedimentoId: string;
    nome: string;
    quantidade: string;
    valor: string;
    total: string;
  }[];
  procedimentosHistoricos: ProcedimentoHistorico[];
  convidados: string[];
};
export type Restricao = {
  id: string;
  agendaId: string;
  dtInicio: string;
  dtFinal: string;
  observacao: string | null;
  tipoCompromissoId?: string;
};
export type TipoPeriodo = "compromisso" | "bloqueio" | "excecao";
export type Calendario = {
  itens: Item[];
  agendas: AgendaVisivel[];
  selecionadas: string[];
  bloqueios: Restricao[];
  bloqueiosHistoricos: {
    id: string;
    agenda: string;
    dtInicio: string;
    dtFinal: string;
    observacao: string | null;
  }[];
  excecoes: Restricao[];
  compromissos: { registro: Restricao; tipo: string; convidados: string[] }[];
  compromissosHistoricos: {
    id: string;
    agenda: string;
    tipo: string;
    dtInicio: string;
    dtFinal: string;
    observacao: string | null;
  }[];
  reservasHistoricas: {
    id: string;
    agenda: string;
    cliente: string;
    estado: string;
    dtInicio: string;
    dtFinal: string;
    observacao: string | null;
  }[];
  convidados: { id: string; agendaId: string }[];
};

export function useAgenda<T>(
  caminho: string | undefined,
  versao = 0,
  manterAnterior = false,
) {
  const [resultado, setResultado] = useState<{ caminho: string; dados: T }>();
  const [erro, setErro] = useState<unknown>();
  const [carregando, setCarregando] = useState(Boolean(caminho));
  const [tentativa, setTentativa] = useState(0);
  useEffect(() => {
    if (!caminho) return;
    const ctrl = new AbortController();
    setCarregando(true);
    setErro(undefined);
    requisitar<T>(apiAgenda + caminho, { signal: ctrl.signal })
      .then((resposta) => {
        if (!ctrl.signal.aborted) setResultado({ caminho, dados: resposta });
      })
      .catch((falha: unknown) => {
        if (!ctrl.signal.aborted) setErro(falha);
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setCarregando(false);
      });
    return () => ctrl.abort();
  }, [caminho, versao, tentativa]);
  const dados =
    caminho && (manterAnterior || resultado?.caminho === caminho)
      ? resultado?.dados
      : undefined;
  return {
    dados,
    erro,
    carregando:
      carregando || Boolean(caminho && caminho !== resultado?.caminho && !erro),
    tentar: () => setTentativa((n) => n + 1),
  };
}

export function EstadoAgenda<T>({
  consulta,
  children,
}: {
  consulta: ReturnType<typeof useAgenda<T>>;
  children: (dados: T) => ReactNode;
}) {
  if (
    consulta.erro instanceof ErroApi &&
    [401, 403].includes(consulta.erro.status)
  )
    return <NoPermissionState />;
  if (consulta.erro) return <ErrorState onRetry={consulta.tentar} />;
  if (consulta.dados !== undefined) return children(consulta.dados);
  return consulta.carregando ? (
    <LoadingState />
  ) : (
    <EmptyState title="Nenhum registro encontrado" />
  );
}

export function postAgenda<T>(
  caminho: string,
  dados: object,
  signal?: AbortSignal,
) {
  return requisitar<T>(apiAgenda + caminho, {
    method: "POST",
    body: JSON.stringify(dados),
    signal,
  });
}

export const classeSelect =
  "w-full min-h-11 rounded-md border border-input bg-background px-2 text-sm focus-visible:outline-2 focus-visible:outline-ring lg:min-h-8";
export const dataHoraBR = (entrada: string) =>
  formatarBR(entrada) + " " + horaEmSP(entrada);
export function instanteDeCampo(entrada: string) {
  const [data, hora] = entrada.split("T");
  return combinarDataHoraSP(data, hora).toISOString();
}
export function tituloPeriodo(tipo: TipoPeriodo) {
  return {
    compromisso: "Compromisso",
    bloqueio: "Bloqueio",
    excecao: "Exceção",
  }[tipo];
}
