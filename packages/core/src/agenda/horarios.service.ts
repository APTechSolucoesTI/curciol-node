import {
  combinarDataHoraSP,
  dataISOEmSP,
  horaEmSP,
  somarDiasEmSP,
} from "@curciol/shared/datas";
import { ErroNegocio } from "@curciol/shared/erros";
import {
  agendasDoPeriodo,
  carregarHorarios,
  expedienteDoDia,
  periodoDoDia,
  sobrepoe,
  validarLivre,
  type AgendaDb,
  type HorariosDaAgenda,
  type Periodo,
} from "./conflito.service.ts";

const minuto = 60_000;

type Consulta = {
  agendaId: bigint;
  dia: string;
  convidados?: readonly bigint[];
  apenasPrimeiro?: boolean;
};

function unirFaixas(faixas: readonly Periodo[]): Periodo[] {
  const uniao: Periodo[] = [];
  const ordenadas = [...faixas].sort((a, b) => a.inicio.getTime() - b.inicio.getTime());
  for (const faixa of ordenadas) {
    const ultima = uniao.at(-1);
    if (ultima && faixa.inicio <= ultima.fim) {
      if (faixa.fim > ultima.fim) ultima.fim = faixa.fim;
    } else {
      uniao.push({ ...faixa });
    }
  }
  return uniao;
}

function faixasDoDia(config: HorariosDaAgenda, dia: Periodo) {
  const faixas: Periodo[] = [];
  const expediente = expedienteDoDia(config.agenda, dia.inicio);
  if (expediente) faixas.push(expediente);
  for (const faixa of config.excecoes) {
    if (sobrepoe(faixa, dia)) {
      faixas.push({
        inicio: faixa.inicio < dia.inicio ? dia.inicio : faixa.inicio,
        fim: faixa.fim > dia.fim ? dia.fim : faixa.fim,
      });
    }
  }
  return faixas;
}

function cabeEm(periodo: Periodo, faixas: readonly Periodo[]) {
  return faixas.some((faixa) =>
    periodo.inicio >= faixa.inicio && periodo.fim <= faixa.fim,
  );
}

function duracaoEmMs(duracao: number) {
  return Math.max(5, duracao) * minuto;
}

function listarSlots(
  agendas: HorariosDaAgenda[],
  dia: Periodo,
  apenasPrimeiro: boolean,
) {
  const faixas = agendas.map((agenda) => faixasDoDia(agenda, dia));
  if (faixas.some((faixasDaAgenda) => !faixasDaAgenda.length)) return [];
  const coberturas = faixas.map(unirFaixas);
  const duracao = duracaoEmMs(agendas[0].agenda.duracao);
  const candidatos = new Set<number>();
  for (const faixa of faixas.flat()) {
    for (
      let inicio = faixa.inicio.getTime();
      inicio + duracao <= faixa.fim.getTime();
      inicio += duracao
    ) {
      candidatos.add(inicio);
    }
  }
  const horarios: string[] = [];
  for (const inicio of [...candidatos].sort((a, b) => a - b)) {
    const periodo = { inicio: new Date(inicio), fim: new Date(inicio + duracao) };
    if (coberturas.some((cobertura) => !cabeEm(periodo, cobertura))) continue;
    try {
      for (const agenda of agendas) validarLivre(agenda, periodo, "agendamento");
    } catch (erro) {
      if (erro instanceof ErroNegocio && erro.status === 409) continue;
      throw erro;
    }
    horarios.push(horaEmSP(periodo.inicio));
    if (apenasPrimeiro) break;
  }
  return horarios;
}

function carregarAgendas(ctx: AgendaDb, entrada: Consulta, periodo: Periodo) {
  return Promise.all(
    agendasDoPeriodo(entrada.agendaId, entrada.convidados)
      .map((id) => carregarHorarios(ctx, id, periodo)),
  );
}

export async function horariosDisponiveis(ctx: AgendaDb, entrada: Consulta) {
  const dia = periodoDoDia(combinarDataHoraSP(entrada.dia, "00:00"));
  const agendas = await carregarAgendas(ctx, entrada, dia);
  return listarSlots(agendas, dia, entrada.apenasPrimeiro ?? false);
}

export async function diasDisponiveis(ctx: AgendaDb, entrada: Omit<Consulta, "apenasPrimeiro">) {
  const inicio = combinarDataHoraSP(entrada.dia, "00:00");
  const fim = somarDiasEmSP(inicio, 400);
  const agendas = await carregarAgendas(ctx, entrada, { inicio, fim });
  const disponiveis: string[] = [];
  for (let dia = inicio; dia < fim && disponiveis.length < 30;) {
    const periodo = periodoDoDia(dia);
    if (listarSlots(agendas, periodo, true).length) disponiveis.push(dataISOEmSP(dia));
    dia = periodo.fim;
  }
  return disponiveis;
}

export function selecionarHorario(dia: string, horas: readonly string[], duracao: number) {
  if (!horas.length) throw new ErroNegocio("horario_vazio", "Selecione um horário!", 422);
  const instantes = horas.map((hora) => combinarDataHoraSP(dia, hora).getTime()).sort((a, b) => a - b);
  const passo = duracaoEmMs(duracao);
  const inicio = instantes[0];
  for (const [i, instante] of instantes.entries()) {
    if (instante !== inicio + i * passo)
      throw new ErroNegocio("horarios_nao_sequenciais", "Selecione apenas horários sequenciais!", 422);
  }
  return { inicio: new Date(inicio), fim: new Date(inicio + instantes.length * passo) };
}
