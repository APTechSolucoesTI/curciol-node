import type { Banco } from "@curciol/db";
import {
  agenda,
  agendaExcecao,
  agendamento,
  bloqueio,
  compromisso,
  convidado,
  convidadoCompromisso,
  estadoAgenda,
  pessoa,
  tipoCompromisso,
} from "@curciol/db/schema";
import {
  combinarDataHoraSP,
  dataISOEmSP,
  diaDaSemanaEmSP,
  formatarBR,
  horaEmSP,
  inicioDoDiaSP,
  somarDiasEmSP,
} from "@curciol/shared/datas";
import { ErroNegocio } from "@curciol/shared/erros";
import { and, eq, exists, gt, isNull, lt, notInArray, or } from "drizzle-orm";

type Transacao = Parameters<Parameters<Banco["transaction"]>[0]>[0];
export type AgendaDb = { db: Banco | Transacao; escritorioId: number };
export type Periodo = { inicio: Date; fim: Date };
export type ConfiguracaoAgenda = typeof agenda.$inferSelect;
type Ocupacao = Periodo & { id: bigint; detalhe: string | null };
export type HorariosDaAgenda = {
  agenda: ConfiguracaoAgenda;
  excecoes: Ocupacao[];
  agendamentos: Ocupacao[];
  bloqueios: Ocupacao[];
  compromissos: Ocupacao[];
};
type Entrada = Periodo & {
  agendaId: bigint;
  convidados?: readonly bigint[];
  ignorarId?: bigint;
};

const minuto = 60_000;
const dicaExcecao = " Para liberar este horário, crie uma exceção em Adicionar > Exceção.";

function arredondarMinuto(data: Date) {
  return new Date(Math.floor(data.getTime() / minuto) * minuto);
}

export function normalizarPeriodo(entrada: Periodo): Periodo {
  const inicio = arredondarMinuto(entrada.inicio);
  const fim = arredondarMinuto(entrada.fim);
  if (!(fim > inicio))
    throw new ErroNegocio("periodo_invalido", "O fim do horário tem que ser depois do início.", 422);
  return { inicio, fim };
}

export function sobrepoe(a: Periodo, b: Periodo) {
  return a.inicio < b.fim && a.fim > b.inicio;
}

function intersecao(a: Periodo, b: Periodo): Periodo | undefined {
  if (!sobrepoe(a, b)) return;
  return {
    inicio: a.inicio > b.inicio ? a.inicio : b.inicio,
    fim: a.fim < b.fim ? a.fim : b.fim,
  };
}

export function subtrairPeriodos(periodo: Periodo, retirar: readonly Periodo[]): Periodo[] {
  let trechos = [periodo];
  for (const corte of retirar) {
    trechos = trechos.flatMap((trecho) => {
      const parte = intersecao(trecho, corte);
      if (!parte) return [trecho];
      const restantes: Periodo[] = [];
      if (trecho.inicio < parte.inicio)
        restantes.push({ inicio: trecho.inicio, fim: parte.inicio });
      if (trecho.fim > parte.fim)
        restantes.push({ inicio: parte.fim, fim: trecho.fim });
      return restantes;
    });
  }
  return trechos;
}

export function periodoDoDia(dia: Date): Periodo {
  const inicio = inicioDoDiaSP(dia);
  return { inicio, fim: somarDiasEmSP(inicio, 1) };
}

function *diasDoPeriodo(periodo: Periodo) {
  let dia = inicioDoDiaSP(periodo.inicio);
  while (dia < periodo.fim) {
    const limites = periodoDoDia(dia);
    const trecho = intersecao(periodo, limites);
    if (trecho) yield { dia, trecho };
    dia = limites.fim;
  }
}

function faixa(dia: Date, inicio: string, fim: string): Periodo {
  const data = dataISOEmSP(dia);
  return {
    inicio: combinarDataHoraSP(data, inicio.slice(0, 5)),
    fim: combinarDataHoraSP(data, fim.slice(0, 5)),
  };
}

export function expedienteDoDia(config: ConfiguracaoAgenda, dia: Date) {
  if (config.dias.length && !config.dias.includes(diaDaSemanaEmSP(dia).numero))
    return;
  return faixa(dia, config.horarioInicial, config.horarioFinal);
}

function intervaloDoDia(config: ConfiguracaoAgenda, dia: Date) {
  if (!config.horarioInicioIntervalo || !config.horarioFimIntervalo) return;
  return faixa(dia, config.horarioInicioIntervalo, config.horarioFimIntervalo);
}

export function trechosDeAtendimento(config: ConfiguracaoAgenda, periodo: Periodo): Periodo[] {
  const resultado: Periodo[] = [];
  for (const { dia, trecho } of diasDoPeriodo(periodo)) {
    const expediente = expedienteDoDia(config, dia);
    const atendimento = expediente && intersecao(expediente, trecho);
    if (!atendimento) continue;
    const intervalo = intervaloDoDia(config, dia);
    resultado.push(...(intervalo ? subtrairPeriodos(atendimento, [intervalo]) : [atendimento]));
  }
  return resultado;
}

function exigirAtendimento(config: ConfiguracaoAgenda, periodo: Periodo) {
  for (const { dia, trecho } of diasDoPeriodo(periodo)) {
    const data = formatarBR(dia);
    const expediente = expedienteDoDia(config, dia);
    if (!expediente) {
      const semana = diaDaSemanaEmSP(dia).nome;
      throw new ErroNegocio("dia_sem_atendimento", `A agenda ${config.nome} não atende em ${data} (${semana}).` + dicaExcecao, 409);
    }
    if (trecho.inicio < expediente.inicio || trecho.fim > expediente.fim) {
      const horas = `das ${config.horarioInicial.slice(0, 5)} às ${config.horarioFinal.slice(0, 5)}`;
      throw new ErroNegocio("fora_atendimento", `O horário fica fora do atendimento da agenda ${config.nome} em ${data} (${horas}).` + dicaExcecao, 409);
    }
    const intervalo = intervaloDoDia(config, dia);
    if (intervalo && sobrepoe(trecho, intervalo)) {
      const inicio = config.horarioInicioIntervalo?.slice(0, 5);
      const fim = config.horarioFimIntervalo?.slice(0, 5);
      const horas = `das ${inicio} às ${fim}`;
      throw new ErroNegocio("intervalo_agenda", `O horário cai no intervalo da agenda ${config.nome} em ${data} (${horas}).` + dicaExcecao, 409);
    }
  }
}

export async function carregarHorarios(
  ctx: AgendaDb,
  agendaId: bigint,
  periodo: Periodo,
): Promise<HorariosDaAgenda> {
  const { db } = ctx;
  const escritorioId = BigInt(ctx.escritorioId);
  const [config] = await db.select().from(agenda).where(and(
    eq(agenda.escritorioId, escritorioId),
    eq(agenda.id, agendaId),
    isNull(agenda.excluidoEm),
  ));
  if (!config) throw new ErroNegocio("agenda_nao_encontrada", "Agenda não encontrada.", 404);

  const [excecoes, agendamentos, bloqueios, compromissos] = await Promise.all([
    db.select({
      id: agendaExcecao.id,
      inicio: agendaExcecao.dtInicio,
      fim: agendaExcecao.dtFinal,
      detalhe: agendaExcecao.observacao,
    })
      .from(agendaExcecao).where(and(
        eq(agendaExcecao.escritorioId, escritorioId), eq(agendaExcecao.agendaId, agendaId),
        isNull(agendaExcecao.excluidoEm),
        lt(agendaExcecao.dtInicio, periodo.fim), gt(agendaExcecao.dtFinal, periodo.inicio),
      )).orderBy(agendaExcecao.dtInicio, agendaExcecao.id),
    db.select({
      id: agendamento.id, inicio: agendamento.dtInicial, fim: agendamento.dtFinal,
      detalhe: pessoa.nome,
    }).from(agendamento)
      .innerJoin(estadoAgenda, and(
        eq(estadoAgenda.escritorioId, agendamento.escritorioId),
        eq(estadoAgenda.id, agendamento.estadoAgendaId),
      ))
      .innerJoin(pessoa, and(
        eq(pessoa.escritorioId, agendamento.escritorioId),
        eq(pessoa.id, agendamento.clienteId),
      ))
      .where(and(
        eq(agendamento.escritorioId, escritorioId),
        isNull(agendamento.excluidoEm),
        notInArray(estadoAgenda.codigo, ["cancelado", "nao_compareceu"]),
        lt(agendamento.dtInicial, periodo.fim), gt(agendamento.dtFinal, periodo.inicio),
        or(eq(agendamento.agendaId, agendaId), exists(
          db.select({ id: convidado.id }).from(convidado).where(and(
            eq(convidado.escritorioId, agendamento.escritorioId),
            eq(convidado.agendamentoId, agendamento.id),
            eq(convidado.agendaId, agendaId),
          )),
        )),
      )).orderBy(agendamento.dtInicial, agendamento.id),
    db.select({
      id: bloqueio.id, inicio: bloqueio.dtInicio, fim: bloqueio.dtFinal, detalhe: bloqueio.observacao,
    }).from(bloqueio).where(and(
      eq(bloqueio.escritorioId, escritorioId), eq(bloqueio.agendaId, agendaId),
      isNull(bloqueio.excluidoEm),
      lt(bloqueio.dtInicio, periodo.fim), gt(bloqueio.dtFinal, periodo.inicio),
    )).orderBy(bloqueio.dtInicio, bloqueio.id),
    db.select({
      id: compromisso.id, inicio: compromisso.dtInicio, fim: compromisso.dtFinal,
      detalhe: tipoCompromisso.nome,
    }).from(compromisso)
      .innerJoin(tipoCompromisso, and(
        eq(tipoCompromisso.escritorioId, compromisso.escritorioId),
        eq(tipoCompromisso.id, compromisso.tipoCompromissoId),
      ))
      .where(and(
        eq(compromisso.escritorioId, escritorioId),
        isNull(compromisso.excluidoEm),
        lt(compromisso.dtInicio, periodo.fim), gt(compromisso.dtFinal, periodo.inicio),
        or(eq(compromisso.agendaId, agendaId), exists(
          db.select({ id: convidadoCompromisso.id }).from(convidadoCompromisso).where(and(
            eq(convidadoCompromisso.escritorioId, compromisso.escritorioId),
            eq(convidadoCompromisso.compromissoId, compromisso.id),
            eq(convidadoCompromisso.agendaId, agendaId),
          )),
        )),
      )).orderBy(compromisso.dtInicio, compromisso.id),
  ]);
  return {
    agenda: config,
    excecoes: minutosSalvos(excecoes),
    agendamentos: minutosSalvos(agendamentos),
    bloqueios: minutosSalvos(bloqueios),
    compromissos: minutosSalvos(compromissos),
  };
}

function minutosSalvos<T extends Periodo>(registros: T[]): T[] {
  return registros.map((registro) => ({
    ...registro,
    inicio: arredondarMinuto(registro.inicio),
    fim: arredondarMinuto(registro.fim),
  })).filter(({ inicio, fim }) => inicio < fim);
}

export function agendasDoPeriodo(agendaId: bigint, convidados: readonly bigint[] = []) {
  return [...new Set([agendaId, ...convidados])];
}

function textoDoPeriodo({ inicio, fim }: Periodo) {
  const diaInicial = formatarBR(inicio);
  const diaFinal = formatarBR(fim);
  if (diaInicial === diaFinal)
    return `em ${diaInicial} das ${horaEmSP(inicio)} às ${horaEmSP(fim)}`;
  return `de ${diaInicial} ${horaEmSP(inicio)} a ${diaFinal} ${horaEmSP(fim)}`;
}

type TipoConflito = "agendamento" | "bloqueio" | "compromisso";
function descricaoOcupacao(ocupacao: Ocupacao) {
  const detalhe = ocupacao.detalhe && [...ocupacao.detalhe].slice(0, 60).join("");
  return textoDoPeriodo(ocupacao) + (detalhe ? ` (${detalhe})` : "");
}

function erroDeConflito(tipo: TipoConflito, nome: string, ocupacao: Ocupacao) {
  return new ErroNegocio(
    "conflito_" + tipo,
    `Já existe um ${tipo} na agenda ${nome} ${descricaoOcupacao(ocupacao)}. Escolha outro horário.`,
    409,
  );
}

export function validarLivre(
  dados: HorariosDaAgenda,
  periodo: Periodo,
  tipo: "agendamento" | "compromisso",
  ignorarId?: bigint,
) {
  const foraDaExcecao = subtrairPeriodos(periodo, dados.excecoes);
  function exigirSemBloqueio() {
    const primeiro = dados.bloqueios.find((ocupacao) =>
      foraDaExcecao.some((trecho) => sobrepoe(ocupacao, trecho)),
    );
    if (primeiro) throw erroDeConflito("bloqueio", dados.agenda.nome, primeiro);
  }
  for (const trecho of foraDaExcecao) exigirAtendimento(dados.agenda, trecho);
  if (tipo === "compromisso") exigirSemBloqueio();
  if (tipo === "compromisso" || !dados.agenda.permiteChoqueHorario) {
    const primeiro = dados.agendamentos.find((item) =>
      (tipo !== "agendamento" || item.id !== ignorarId) && sobrepoe(item, periodo),
    );
    if (primeiro) throw erroDeConflito("agendamento", dados.agenda.nome, primeiro);
  }
  if (tipo === "agendamento") exigirSemBloqueio();
  const primeiro = dados.compromissos.find((item) =>
    (tipo !== "compromisso" || item.id !== ignorarId) && sobrepoe(item, periodo),
  );
  if (primeiro) throw erroDeConflito("compromisso", dados.agenda.nome, primeiro);
}

async function exigirDisponivel(ctx: AgendaDb, entrada: Entrada, tipo: "agendamento" | "compromisso") {
  const periodo = normalizarPeriodo(entrada);
  const ids = agendasDoPeriodo(entrada.agendaId, entrada.convidados);
  const agendas = await Promise.all(ids.map((id) => carregarHorarios(ctx, id, periodo)));
  for (const dados of agendas) validarLivre(dados, periodo, tipo, entrada.ignorarId);
}

export function exigirLivre(ctx: AgendaDb, entrada: Entrada) {
  return exigirDisponivel(ctx, entrada, "agendamento");
}

export function exigirLivreCompromisso(ctx: AgendaDb, entrada: Entrada) {
  return exigirDisponivel(ctx, entrada, "compromisso");
}

export async function exigirPodeSairDeCancelado(ctx: AgendaDb, entrada: Entrada) {
  const periodo = normalizarPeriodo(entrada);
  for (const id of agendasDoPeriodo(entrada.agendaId, entrada.convidados)) {
    const dados = await carregarHorarios(ctx, id, periodo);
    const trechos = subtrairPeriodos(periodo, dados.excecoes);
    if (dados.bloqueios.some((item) => trechos.some((trecho) => sobrepoe(item, trecho)))) {
      throw new ErroNegocio(
        "reativacao_bloqueada",
        "Este agendamento não pode mudar de situação porque há um bloqueio nesse horário. Para atender esse cliente, crie um novo agendamento em outro horário.",
        409,
      );
    }
  }
}

type EntradaRestricao = Periodo & {
  agendaId: bigint;
  observacao?: string;
  ignorarId?: bigint;
};

type PlanoRestricao = Periodo & {
  tipo: "criar" | "atualizar" | "ja_existe" | "estender";
  manterId?: bigint;
  substituir: bigint[];
  observacao: string | null;
};

function juntarObservacoes(originais: (string | null | undefined)[]) {
  const chaves = new Set<string>();
  const distintas: string[] = [];
  for (const original of originais) {
    const observacao = original?.trim();
    if (!observacao) continue;
    const chave = observacao.toLocaleUpperCase("pt-BR");
    if (chaves.has(chave)) continue;
    chaves.add(chave);
    distintas.push(observacao);
  }
  return distintas.join(" / ") || null;
}

function planoRestricao(
  periodo: Periodo,
  existentes: readonly Ocupacao[],
  { observacao, ignorarId }: EntradaRestricao,
): PlanoRestricao {
  const sobrepostos = existentes.filter((item) =>
    item.id !== ignorarId && sobrepoe(item, periodo),
  );
  if (!sobrepostos.length) {
    return {
      ...periodo,
      tipo: ignorarId === undefined ? "criar" : "atualizar",
      manterId: ignorarId,
      substituir: [],
      observacao: observacao?.trim() || null,
    };
  }
  if (ignorarId === undefined && !subtrairPeriodos(periodo, sobrepostos).length) {
    const primeiro = sobrepostos[0];
    return {
      inicio: primeiro.inicio,
      fim: primeiro.fim,
      tipo: "ja_existe",
      manterId: primeiro.id,
      substituir: [],
      observacao: primeiro.detalhe,
    };
  }
  const manterId = ignorarId ?? sobrepostos[0].id;
  const uniao = sobrepostos.reduce<Periodo>((unido, item) => ({
    inicio: item.inicio < unido.inicio ? item.inicio : unido.inicio,
    fim: item.fim > unido.fim ? item.fim : unido.fim,
  }), periodo);
  return {
    ...uniao,
    tipo: "estender",
    manterId,
    substituir: sobrepostos.map(({ id }) => id).filter((id) => id !== manterId),
    observacao: juntarObservacoes([...sobrepostos.map((item) => item.detalhe), observacao]),
  };
}

export async function planejarExcecao(ctx: AgendaDb, entrada: EntradaRestricao) {
  const periodo = normalizarPeriodo(entrada);
  const dados = await carregarHorarios(ctx, entrada.agendaId, periodo);
  const plano = planoRestricao(periodo, dados.excecoes, entrada);
  if (plano.tipo === "ja_existe") return plano;
  const normais = trechosDeAtendimento(dados.agenda, periodo);
  const disponiveis = normais.flatMap((trecho) => subtrairPeriodos(trecho, dados.bloqueios));
  if (somarDuracoes(disponiveis) >= duracaoDoPeriodo(periodo)) {
    throw new ErroNegocio(
      "excecao_sem_restricao",
      `A exceção precisa pegar pelo menos uma parte de bloqueio, intervalo ou não atende. Nesse período, a agenda ${dados.agenda.nome} atende normalmente.`,
      409,
    );
  }
  return plano;
}

function duracaoDoPeriodo({ inicio, fim }: Periodo) {
  return fim.getTime() - inicio.getTime();
}

function somarDuracoes(trechos: readonly Periodo[]) {
  return trechos.reduce((total, trecho) => total + duracaoDoPeriodo(trecho), 0);
}

export async function planejarBloqueio(ctx: AgendaDb, entrada: EntradaRestricao) {
  const periodo = normalizarPeriodo(entrada);
  const dados = await carregarHorarios(ctx, entrada.agendaId, periodo);
  const plano = planoRestricao(periodo, dados.bloqueios, entrada);
  if (plano.tipo === "ja_existe") return { ...plano, cruzaSemAtendimento: false };
  const normais = trechosDeAtendimento(dados.agenda, plano);
  if (!normais.some((trecho) => duracaoDoPeriodo(trecho) > minuto)) {
    throw new ErroNegocio(
      "bloqueio_fora_atendimento",
      `O bloqueio precisa pegar pelo menos uma parte do horário normal de atendimento na agenda ${dados.agenda.nome}. Esse período está todo em intervalo ou não atende.`,
      409,
    );
  }

  const novos = subtrairPeriodos(periodo, dados.bloqueios);
  const conflita = (item: Periodo) => novos.some((trecho) => sobrepoe(trecho, item));
  const excecao = dados.excecoes.find(conflita);
  if (excecao) {
    throw new ErroNegocio(
      "conflito_excecao",
      `Já existe uma exceção na agenda ${dados.agenda.nome} ${textoDoPeriodo(excecao)}.`,
      409,
    );
  }
  const agendamentos = dados.agendamentos.filter(conflita);
  const compromissos = dados.compromissos.filter(conflita);
  if (agendamentos.length || compromissos.length) {
    const horarios = [
      ...agendamentos.map((item) => "Agendamento " + descricaoOcupacao(item)),
      ...compromissos.map((item) => "Compromisso " + descricaoOcupacao(item)),
    ];
    const lista = horarios.slice(0, 10).join(". ");
    const restantes = horarios.length > 10 ? ` e mais ${horarios.length - 10}` : "";
    throw new ErroNegocio(
      "bloqueio_horario_ocupado",
      `Não é possível bloquear este horário na agenda ${dados.agenda.nome}. Cancele ou reagende antes. ${lista}${restantes}.`,
      409,
    );
  }
  return { ...plano, cruzaSemAtendimento: somarDuracoes(normais) < duracaoDoPeriodo(plano) };
}
