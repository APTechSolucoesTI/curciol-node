import {
  agenda,
  agendaProfissional,
  agendamento,
  agendamentoProcedimento,
  atendimento as atendimentoVinculado,
  convidado,
  especialidade,
  escritorioIntegracao,
  estadoAgenda,
  estadoAgendamento,
  parceiro,
  pessoa,
  pessoaGrupo,
  pessoaPapelTipo,
  procedimento,
  procedimentoPreco,
  templateEscritorio,
  usuario,
  usuarioEscritorio,
} from "@curciol/db/schema";
import {
  combinarDataHoraSP,
  dataISOEmSP,
  formatarBR,
  horaEmSP,
} from "@curciol/shared/datas";
import { ErroNegocio } from "@curciol/shared/erros";
import { Money } from "@curciol/shared/money";
import { and, asc, eq, exists, inArray, isNull, or } from "drizzle-orm";
import { registrarAuditoria } from "../auditoria.ts";
import type { Contexto } from "../contexto.ts";
import {
  encerrarWhatsappDoAgendamento,
  enfileirarWhatsappAgendamento,
} from "../mensageria/mensagem.service.ts";
import { cancelarLembretesPendentes } from "../mensageria/lembrete.service.ts";
import {
  criarDoAgendamento, desfazerConfirmacaoAtendimento, exigirReabertura, mudarCicloDoAgendamento,
} from "../atendimento/ciclo.service.ts";
import {
  agendasDoPeriodo,
  exigirLivre,
  normalizarPeriodo,
  type Periodo,
} from "./conflito.service.ts";
import { datasDaRepeticao, type RepeticaoAgenda } from "./repeticao.ts";
import { pendenciasDosClientes } from "./cadastro-cliente.service.ts";
import { agendasAcessiveis } from "./leitura.service.ts";
import { fichaAtiva, selecionarParceriaAgendamento } from "./agendamento-financeiro.service.ts";

type Tx = Parameters<Parameters<Contexto["db"]["transaction"]>[0]>[0];
type Agendamento = typeof agendamento.$inferSelect;
type Estado = typeof estadoAgenda.$inferSelect.codigo;

type Item = { procedimentoId: bigint; quantidade: string; valor?: string };
type Dados = Periodo & {
  agendaId: bigint;
  clienteId: bigint;
  convidados?: readonly bigint[];
  especialidadeId?: bigint | null;
  observacao?: string | null;
  online?: boolean;
  linkReuniao?: string | null;
  parceriaLevantamentoId?: bigint | null;
  procedimentos?: readonly Item[];
};
type Novo = Dados & { repeticao?: RepeticaoAgenda };
type Edicao = Partial<Dados> & { confirmarPassado?: boolean };

function inexistente() {
  return new ErroNegocio("agendamento_nao_encontrado", "Agendamento não encontrado.", 404);
}

function identificadores(ctx: Contexto) {
  return { escritorioId: BigInt(ctx.escritorioId), usuarioId: BigInt(ctx.usuario.id) };
}

async function bloquearAgendas(tx: Tx, ctx: Contexto, ids: bigint[]) {
  const { escritorioId, usuarioId } = identificadores(ctx);
  const [vinculo] = await tx.select({ pessoaId: usuario.pessoaId }).from(usuario)
    .innerJoin(usuarioEscritorio, and(
      eq(usuarioEscritorio.usuarioId, usuario.id),
      eq(usuarioEscritorio.escritorioId, escritorioId),
    ))
    .where(and(eq(usuario.id, usuarioId), eq(usuario.ativo, true)));
  if (!vinculo?.pessoaId) throw inexistente();
  const agendas = await tx.select().from(agenda).where(and(
    eq(agenda.escritorioId, escritorioId),
    isNull(agenda.excluidoEm),
    inArray(agenda.id, ids),
    or(
      eq(agenda.profissionalId, vinculo.pessoaId),
      exists(tx.select({ id: agendaProfissional.id }).from(agendaProfissional).where(and(
        eq(agendaProfissional.escritorioId, escritorioId),
        eq(agendaProfissional.agendaId, agenda.id),
        eq(agendaProfissional.profissionalId, vinculo.pessoaId),
      ))),
    ),
  )).orderBy(agenda.id).for("update");
  if (agendas.length !== ids.length) throw inexistente();
  return agendas;
}

async function exigirCliente(tx: Tx, escritorioId: bigint, clienteId: bigint) {
  const [cliente] = await tx.select({ id: pessoa.id }).from(pessoa)
    .innerJoin(pessoaGrupo, and(
      eq(pessoaGrupo.escritorioId, escritorioId),
      eq(pessoaGrupo.pessoaId, pessoa.id),
    ))
    .innerJoin(pessoaPapelTipo, and(
      eq(pessoaPapelTipo.escritorioId, escritorioId),
      eq(pessoaPapelTipo.id, pessoaGrupo.grupoId),
    ))
    .where(and(
      eq(pessoa.escritorioId, escritorioId), eq(pessoa.id, clienteId),
      isNull(pessoa.excluidoEm), eq(pessoaPapelTipo.codigo, "cliente"),
    ));
  if (!cliente) throw new ErroNegocio("cliente_nao_encontrado", "Cliente não encontrado.", 404);
}

async function exigirEspecialidade(tx: Tx, escritorioId: bigint, id?: bigint | null) {
  if (id === undefined || id === null) return;
  const [registro] = await tx.select({ id: especialidade.id }).from(especialidade).where(and(
    eq(especialidade.escritorioId, escritorioId), eq(especialidade.id, id),
    isNull(especialidade.excluidoEm),
  ));
  if (!registro)
    throw new ErroNegocio("especialidade_nao_encontrada", "Especialidade não encontrada.", 404);
}

async function exigirCadastroCompleto(tx: Tx, escritorioId: bigint, id: bigint) {
  await exigirCliente(tx, escritorioId, id);
  const pendentes = (await pendenciasDosClientes(tx, escritorioId, [id])).get(id) ?? [];
  if (pendentes.length) {
    const lista = new Intl.ListFormat("pt-BR").format(pendentes);
    throw new ErroNegocio(
      "cadastro_cliente_incompleto",
      `Cadastro do cliente incompleto: ${lista}. Complete o cadastro para iniciar o atendimento.`,
      422,
    );
  }
}

function linkDaReuniao(valor?: string | null) {
  const link = valor?.trim();
  if (!link) return null;
  try {
    const url = new URL(link);
    if (url.protocol === "https:" && !url.username && !url.password && link.length <= 2048)
      return url.href;
  } catch {
    // A mensagem de validação é a mesma para URLs malformadas e protocolos inválidos.
  }
  throw new ErroNegocio("link_reuniao_invalido", "Informe um link HTTPS válido para a reunião.", 422);
}

function camposAtendimento(
  config: typeof agenda.$inferSelect,
  online: boolean,
  link?: string | null,
) {
  if (online && !config.aceitaAgendamentoOnline) {
    throw new ErroNegocio("agenda_sem_online", "Esta agenda não aceita atendimento online.", 422);
  }
  return { online, linkReuniao: online ? linkDaReuniao(link) : null };
}

async function lerEstado(tx: Tx, escritorioId: bigint, codigo: Estado) {
  const [estado] = await tx.select().from(estadoAgenda).where(and(
    eq(estadoAgenda.escritorioId, escritorioId), eq(estadoAgenda.codigo, codigo),
    isNull(estadoAgenda.excluidoEm),
  ));
  if (!estado)
    throw new ErroNegocio("estado_agenda_indisponivel", "O estado do agendamento está indisponível.", 409);
  return estado;
}

async function gravarHistorico(
  tx: Tx,
  ctx: Contexto,
  registro: Agendamento,
  evento?: string,
  observacao?: string,
) {
  await tx.insert(estadoAgendamento).values({
    escritorioId: registro.escritorioId,
    agendamentoId: registro.id,
    estadoAgendaId: registro.estadoAgendaId,
    usuarioId: BigInt(ctx.usuario.id),
    atribuidoEm: ctx.agora,
    evento: evento ?? null,
    observacao: observacao ?? null,
  });
}

async function enfileirarConfirmacao(tx: Tx, ctx: Contexto, registro: Agendamento) {
  const { escritorioId } = registro;
  const [template] = await tx.select({ id: templateEscritorio.id })
    .from(templateEscritorio)
    .innerJoin(escritorioIntegracao, and(
      eq(escritorioIntegracao.escritorioId, escritorioId), eq(escritorioIntegracao.tipo, "apchat"),
    ))
    .where(and(
      eq(templateEscritorio.escritorioId, escritorioId),
      eq(templateEscritorio.habilitado, true), eq(templateEscritorio.categoria, "CONFIRMACAO"),
      eq(templateEscritorio.tipoTemplate, "WHATSAPP"), isNull(templateEscritorio.excluidoEm),
    )).orderBy(asc(templateEscritorio.id)).limit(1);
  if (!template || registro.dtInicial <= ctx.agora) return;
  try {
    await enfileirarWhatsappAgendamento(tx, escritorioId, {
      agendamentoId: registro.id, templateId: template.id, usuarioId: BigInt(ctx.usuario.id),
    }, { agora: ctx.agora });
  } catch (erro) {
    if (!(erro instanceof ErroNegocio) || ![
      "whatsapp_sem_autorizacao", "destino_whatsapp", "destino_whatsapp_teste",
    ].includes(erro.codigo)) throw erro;
  }
}

async function resolverProcedimentos(tx: Tx, escritorioId: bigint, itens: readonly Item[]) {
  const resultado: Omit<typeof agendamentoProcedimento.$inferInsert, "agendamentoId">[] = [];
  for (const item of itens) {
    const [catalogo] = await tx.select({ id: procedimento.id }).from(procedimento).where(and(
      eq(procedimento.escritorioId, escritorioId), eq(procedimento.id, item.procedimentoId),
      eq(procedimento.ativo, true), isNull(procedimento.excluidoEm),
    ));
    if (!catalogo) throw new ErroNegocio("procedimento_nao_encontrado", "Procedimento não encontrado.", 404);
    const [preco] = await tx.select().from(procedimentoPreco)
      .innerJoin(parceiro, and(
        eq(parceiro.escritorioId, procedimentoPreco.escritorioId),
        eq(parceiro.id, procedimentoPreco.parceiroId), isNull(parceiro.excluidoEm),
      )).where(and(
        eq(procedimentoPreco.escritorioId, escritorioId),
        eq(procedimentoPreco.procedimentoId, item.procedimentoId),
      )).orderBy(procedimentoPreco.parceiroId, procedimentoPreco.id).limit(1);
    const [primeiro] = preco ? [] : await tx.select({ id: parceiro.id }).from(parceiro)
      .where(and(eq(parceiro.escritorioId, escritorioId), isNull(parceiro.excluidoEm)))
      .orderBy(parceiro.id).limit(1);
    const parceiroId = preco?.parceiro.id ?? primeiro?.id;
    if (!parceiroId)
      throw new ErroNegocio("procedimento_sem_parceiro", "Cadastre o parceiro Particular antes de incluir procedimentos.", 422);
    if (!/^\d{1,10}(?:\.\d{1,4})?$/.test(item.quantidade) || /^0+(?:\.0+)?$/.test(item.quantidade))
      throw new ErroNegocio("quantidade_invalida", "Informe uma quantidade positiva.", 422);
    const valor = Money.of(item.valor ?? preco?.procedimento_preco.valor ?? "0");
    if (valor.compare("0") < 0)
      throw new ErroNegocio("valor_invalido", "Informe um valor de procedimento positivo ou zero.", 422);
    resultado.push({
      escritorioId, procedimentoId: item.procedimentoId, parceiroId,
      quantidade: item.quantidade, valor: valor.toString(), valorTotal: valor.times(item.quantidade).toString(),
    });
  }
  return resultado;
}

function verificarPassado(ctx: Contexto, periodo: Periodo, confirmar?: boolean) {
  if (periodo.inicio < ctx.agora && confirmar !== true) {
    const mensagem = confirmar === undefined
      ? "Escolha um horário a partir de agora para o novo agendamento."
      : "Confirme a edição para gravar um horário no passado.";
    throw new ErroNegocio("horario_passado", mensagem, 422);
  }
}

async function convidadosDaReserva(tx: Tx, escritorioId: bigint, id: bigint) {
  const linhas = await tx.select({ id: convidado.agendaId }).from(convidado).where(and(
    eq(convidado.escritorioId, escritorioId), eq(convidado.agendamentoId, id),
  )).orderBy(convidado.id);
  return linhas.map(({ id }) => id);
}

async function incluirConvidados(tx: Tx, registro: Agendamento, ids: bigint[]) {
  if (ids.length)
    await tx.insert(convidado).values(ids.map((agendaId) => ({
      escritorioId: registro.escritorioId, agendamentoId: registro.id, agendaId,
    })));
}

export async function criarAgendamento(ctx: Contexto, dados: Novo) {
  const periodo = normalizarPeriodo(dados);
  verificarPassado(ctx, periodo);
  const dia = dataISOEmSP(periodo.inicio);
  const datas = datasDaRepeticao(dia, dados.repeticao);
  const ids = agendasDoPeriodo(dados.agendaId, dados.convidados);
  const convidados = ids.slice(1);
  const { escritorioId, usuarioId } = identificadores(ctx);
  return ctx.db.transaction(async (tx) => {
    const configs = await bloquearAgendas(tx, ctx, ids);
    const config = configs.find(({ id }) => id === dados.agendaId)!;
    await exigirCliente(tx, escritorioId, dados.clienteId);
    await exigirEspecialidade(tx, escritorioId, dados.especialidadeId);
    if (dados.parceriaLevantamentoId != null)
      await selecionarParceriaAgendamento(tx, escritorioId, config.profissionalId, dados.parceriaLevantamentoId);
    const atendimento = camposAtendimento(config, dados.online ?? false, dados.linkReuniao);
    const estado = await lerEstado(tx, escritorioId, "agendado");
    const itens = await resolverProcedimentos(tx, escritorioId, dados.procedimentos ?? []);
    const criados: Agendamento[] = [];
    const pulados: { data: string; motivo: string }[] = [];
    const duracao = periodo.fim.getTime() - periodo.inicio.getTime();
    for (const data of [dia, ...datas]) {
      const inicio = combinarDataHoraSP(data, horaEmSP(periodo.inicio));
      const fim = new Date(inicio.getTime() + duracao);
      try {
        await exigirLivre({ db: tx, escritorioId: ctx.escritorioId }, {
          agendaId: dados.agendaId, convidados, inicio, fim,
        });
      } catch (erro) {
        if (data === dia || !(erro instanceof ErroNegocio) || erro.status !== 409) throw erro;
        pulados.push({ data, motivo: erro.message });
        continue;
      }
      const [registro] = await tx.insert(agendamento).values({
        escritorioId, agendaId: dados.agendaId, clienteId: dados.clienteId,
        estadoAgendaId: estado.id, dtInicial: inicio, dtFinal: fim,
        agendamentoOriginalId: criados[0]?.id ?? null,
        especialidadeId: dados.especialidadeId ?? null, observacao: dados.observacao ?? null,
        parceriaLevantamentoId: dados.parceriaLevantamentoId ?? null,
        ...atendimento, criadoPor: usuarioId, criadoEm: ctx.agora,
      }).returning();
      await incluirConvidados(tx, registro, convidados);
      if (itens.length)
        await tx.insert(agendamentoProcedimento).values(itens.map((item) => ({ ...item, agendamentoId: registro.id })));
      await gravarHistorico(tx, ctx, registro);
      await registrarAuditoria(tx, ctx, { entidade: "agendamento", entidadeId: registro.id, acao: "criar", depois: { ...registro, convidados, procedimentos: itens } });
      await enfileirarConfirmacao(tx, ctx, registro);
      criados.push(registro);
    }
    return { criados, pulados };
  });
}

async function lerParaEditar(tx: Tx, escritorioId: bigint, id: bigint) {
  const [registro] = await tx.select().from(agendamento).where(and(
    eq(agendamento.escritorioId, escritorioId), eq(agendamento.id, id),
    isNull(agendamento.excluidoEm),
  )).for("update");
  if (!registro) throw inexistente();
  return registro;
}

function temFinanceiro(tx: Tx, registro: Agendamento) {
  return fichaAtiva(tx, registro.escritorioId, registro.id);
}

async function exigirSemAtendimento(tx: Tx, registro: Agendamento) {
  const [ficha] = await tx.select({ id: atendimentoVinculado.id }).from(atendimentoVinculado).where(and(
    eq(atendimentoVinculado.escritorioId, registro.escritorioId),
    eq(atendimentoVinculado.agendamentoId, registro.id),
  ));
  if (ficha)
    throw new ErroNegocio("agendamento_com_atendimento", "Este agendamento possui uma ficha de atendimento vinculada.", 409);
}

export async function editarAgendamento(ctx: Contexto, id: bigint, dados: Edicao) {
  const { escritorioId, usuarioId } = identificadores(ctx);
  return ctx.db.transaction(async (tx) => {
    const anterior = await lerParaEditar(tx, escritorioId, id);
    const agendaId = dados.agendaId ?? anterior.agendaId;
    const anteriores = await convidadosDaReserva(tx, escritorioId, id);
    const ids = agendasDoPeriodo(agendaId, dados.convidados ?? anteriores);
    const convidados = ids.slice(1);
    const configs = await bloquearAgendas(tx, ctx, [...new Set([...ids, anterior.agendaId, ...anteriores])]);
    const config = configs.find(({ id }) => id === agendaId)!;
    const mudouAgenda = agendaId !== anterior.agendaId;
    const mudouConvidados = convidados.length !== anteriores.length || convidados.some((id) => !anteriores.includes(id));
    const periodo = normalizarPeriodo({
      inicio: dados.inicio ?? anterior.dtInicial, fim: dados.fim ?? anterior.dtFinal,
    });
    const atual = normalizarPeriodo({ inicio: anterior.dtInicial, fim: anterior.dtFinal });
    const mudouHorario = periodo.inicio.getTime() !== atual.inicio.getTime() ||
      periodo.fim.getTime() !== atual.fim.getTime();
    const parceriaId = dados.parceriaLevantamentoId === undefined
      ? anterior.parceriaLevantamentoId : dados.parceriaLevantamentoId;
    const mudouParceria = parceriaId !== anterior.parceriaLevantamentoId;
    if ((mudouAgenda || mudouParceria) && await temFinanceiro(tx, anterior)) {
      throw new ErroNegocio("agendamento_com_financeiro", "Desfaça o financeiro antes de alterar a agenda ou a parceria.", 409);
    }
    if (parceriaId !== null && (mudouAgenda || mudouParceria))
      await selecionarParceriaAgendamento(tx, escritorioId, config.profissionalId, parceriaId);
    if (mudouHorario || mudouAgenda || mudouConvidados) {
      verificarPassado(ctx, periodo, dados.confirmarPassado ?? false);
      await exigirLivre({ db: tx, escritorioId: ctx.escritorioId }, {
        ...periodo, agendaId, convidados, ignorarId: id,
      });
    }
    const clienteId = dados.clienteId ?? anterior.clienteId;
    if (mudouAgenda || clienteId !== anterior.clienteId)
      await exigirSemAtendimento(tx, anterior);
    if (clienteId !== anterior.clienteId) await exigirCliente(tx, escritorioId, clienteId);
    if (dados.especialidadeId !== anterior.especialidadeId)
      await exigirEspecialidade(tx, escritorioId, dados.especialidadeId);
    const atendimento = dados.online === undefined && dados.linkReuniao === undefined && !mudouAgenda
      ? { online: anterior.online, linkReuniao: anterior.linkReuniao }
      : camposAtendimento(config, dados.online ?? anterior.online, dados.linkReuniao === undefined ? anterior.linkReuniao : dados.linkReuniao);
    const [registro] = await tx.update(agendamento).set({
      agendaId, clienteId, parceriaLevantamentoId: parceriaId, ...atendimento,
      dtInicial: mudouHorario ? periodo.inicio : anterior.dtInicial,
      dtFinal: mudouHorario ? periodo.fim : anterior.dtFinal,
      especialidadeId: dados.especialidadeId === undefined ? anterior.especialidadeId : dados.especialidadeId,
      observacao: dados.observacao === undefined ? anterior.observacao : dados.observacao,
      atualizadoPor: usuarioId, atualizadoEm: ctx.agora,
    }).where(and(eq(agendamento.escritorioId, escritorioId), eq(agendamento.id, id))).returning();
    if (clienteId !== anterior.clienteId || mudouHorario || mudouAgenda)
      await encerrarWhatsappDoAgendamento(
        tx, escritorioId, id, ctx.agora,
        clienteId !== anterior.clienteId
          ? "O cliente do agendamento mudou."
          : "O horário ou a agenda do agendamento mudou.",
      );
    if (mudouConvidados) {
      await tx.delete(convidado).where(and(eq(convidado.escritorioId, escritorioId), eq(convidado.agendamentoId, id)));
      await incluirConvidados(tx, registro, convidados);
    }
    let procedimentosAnteriores: (typeof agendamentoProcedimento.$inferSelect)[] | undefined;
    let itens: Awaited<ReturnType<typeof resolverProcedimentos>> | undefined;
    if (dados.procedimentos) {
      procedimentosAnteriores = await tx.select().from(agendamentoProcedimento).where(and(
        eq(agendamentoProcedimento.escritorioId, escritorioId), eq(agendamentoProcedimento.agendamentoId, id),
      )).orderBy(agendamentoProcedimento.id);
      itens = await resolverProcedimentos(tx, escritorioId, dados.procedimentos);
      await tx.delete(agendamentoProcedimento).where(and(
        eq(agendamentoProcedimento.escritorioId, escritorioId), eq(agendamentoProcedimento.agendamentoId, id),
      ));
      if (itens.length)
        await tx.insert(agendamentoProcedimento).values(itens.map((item) => ({ ...item, agendamentoId: id })));
    }
    if (mudouHorario) {
      const descrever = (p: Periodo) => `${formatarBR(p.inicio)} ${horaEmSP(p.inicio)} às ${horaEmSP(p.fim)}`;
      await gravarHistorico(tx, ctx, registro, "HORARIO", `Horário alterado de ${descrever(atual)} para ${descrever(periodo)}`);
    }
    await registrarAuditoria(tx, ctx, {
      entidade: "agendamento", entidadeId: id, acao: "alterar",
      antes: { ...anterior, convidados: anteriores, procedimentos: procedimentosAnteriores },
      depois: { ...registro, convidados, procedimentos: itens },
    });
    return registro;
  });
}

const transicoes = {
  confirmar: { de: "agendado", para: "confirmado" },
  cancelar: { de: "agendado", para: "cancelado" },
  cancelar_confirmacao: { de: "confirmado", para: "agendado" },
  nao_compareceu: { de: "confirmado", para: "nao_compareceu" },
  iniciar: { de: "confirmado", para: "em_atendimento" },
  finalizar: { de: "em_atendimento", para: "atendido" },
  reabrir: { de: "atendido", para: "em_atendimento" },
} as const;

export async function alterarEstadoAgendamento(
  ctx: Contexto,
  id: bigint,
  acao: keyof typeof transicoes,
  dados: { observacao?: string } = {},
) {
  const { escritorioId, usuarioId } = identificadores(ctx);
  return ctx.db.transaction(async (tx) => {
    const anterior = await lerParaEditar(tx, escritorioId, id);
    if (acao === "reabrir") exigirReabertura(ctx);
    else await bloquearAgendas(tx, ctx, [anterior.agendaId]);
    if ((acao === "iniciar" || acao === "finalizar") &&
      !(await agendasAcessiveis(ctx, tx, anterior.agendaId)).some((item) => item.podeManipularAtendimento))
      throw new ErroNegocio("atendimento_sem_vinculo", "Você não pode manipular atendimentos nesta agenda.", 403);
    const [estado] = await tx.select().from(estadoAgenda).where(and(
      eq(estadoAgenda.escritorioId, escritorioId), eq(estadoAgenda.id, anterior.estadoAgendaId),
    ));
    const transicao = transicoes[acao];
    if (estado?.codigo !== transicao.de)
      throw new ErroNegocio("transicao_invalida", "Esta ação não está disponível no estado atual do agendamento.", 409);
    const observacao = dados.observacao?.trim();
    if (acao === "cancelar_confirmacao" && !observacao)
      throw new ErroNegocio("observacao_obrigatoria", "Escreva a observação.", 422);
    if (acao === "cancelar" && await temFinanceiro(tx, anterior))
      throw new ErroNegocio("agendamento_com_financeiro", "Desfaça o financeiro antes de cancelar este agendamento.", 409);
    if (acao === "iniciar") await exigirCadastroCompleto(tx, escritorioId, anterior.clienteId);
    if (acao === "cancelar_confirmacao" || acao === "nao_compareceu")
      await desfazerConfirmacaoAtendimento(tx, ctx, anterior);
    const ficha = acao === "iniciar" || acao === "finalizar" || acao === "reabrir"
      ? await mudarCicloDoAgendamento(tx, ctx, anterior, acao) : undefined;
    const destino = await lerEstado(tx, escritorioId, transicao.para);
    const [registro] = await tx.update(agendamento).set({
      estadoAgendaId: destino.id, atualizadoEm: ctx.agora, atualizadoPor: usuarioId,
    }).where(and(eq(agendamento.escritorioId, escritorioId), eq(agendamento.id, id))).returning();
    await gravarHistorico(tx, ctx, registro, acao === "cancelar_confirmacao" ? "CONFIRMACAO_CANCELADA" : undefined, observacao);
    if (transicao.de === "confirmado" && destino.codigo !== "confirmado")
      await cancelarLembretesPendentes(tx, registro, ctx.agora, "O agendamento não está mais confirmado.");
    await registrarAuditoria(tx, ctx, { entidade: "agendamento", entidadeId: id, acao: "alterar", antes: anterior, depois: registro });
    if (acao === "confirmar") {
      await criarDoAgendamento(tx, ctx, registro);
    }
    return { ...registro, estado: destino.codigo, atendimentoId: ficha?.id };
  });
}

export async function excluirAgendamento(ctx: Contexto, id: bigint) {
  const { escritorioId, usuarioId } = identificadores(ctx);
  return ctx.db.transaction(async (tx) => {
    const anterior = await lerParaEditar(tx, escritorioId, id);
    await bloquearAgendas(tx, ctx, [anterior.agendaId]);
    await exigirSemAtendimento(tx, anterior);
    if (await temFinanceiro(tx, anterior))
      throw new ErroNegocio("agendamento_com_financeiro", "Desfaça o financeiro antes de excluir este agendamento.", 409);
    const [registro] = await tx.update(agendamento).set({
      excluidoEm: ctx.agora, atualizadoEm: ctx.agora, atualizadoPor: usuarioId,
    }).where(and(eq(agendamento.escritorioId, escritorioId), eq(agendamento.id, id))).returning();
    await cancelarLembretesPendentes(tx, registro, ctx.agora, "Agendamento excluído.");
    await registrarAuditoria(tx, ctx, { entidade: "agendamento", entidadeId: id, acao: "excluir", antes: anterior, depois: registro });
    return registro;
  });
}
