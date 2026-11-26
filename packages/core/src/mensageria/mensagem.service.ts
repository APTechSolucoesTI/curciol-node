import type { Banco } from "@curciol/db";
import {
  agenda,
  agendamento,
  escritorio,
  estadoAgenda,
  mensagem,
  pessoa,
  pessoaContato,
  templateEscritorio,
} from "@curciol/db/schema";
import {
  contaWaba,
  variantesNumeroApchat,
  type ApchatBanco,
} from "@curciol/integrations/apchat";
import { ErroNegocio } from "@curciol/shared/erros";
import { and, asc, eq, exists, isNull, ne, or } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { listaDestinosTeste, podeEnviar } from "./ambiente.ts";
import { carregarConfiguracaoApchat } from "./apchat.ts";
import {
  criarBancoApchat,
  exigirCanalWaba,
  ticketParaBotoes,
  type LeituraCanal,
} from "./apchat-canal.ts";
import { enfileirarMensagem } from "./outbox.ts";
import { montarTemplateMeta } from "./template-meta.service.ts";
import {
  linhasTemplate,
  prepararTextoWhatsapp,
  respostaComparavel,
  type VariaveisTemplate,
} from "./template.service.ts";

type Template = typeof templateEscritorio.$inferSelect;
const tabela = templateEscritorio;
type Transacao = Parameters<Parameters<Banco["transaction"]>[0]>[0];
const profissional = alias(pessoa, "profissional");
const dataConsulta = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  dateStyle: "short",
  timeStyle: "short",
});

const negar = (codigo: string, texto: string) =>
  new ErroNegocio(codigo, texto, 422);

export async function encerrarWhatsappDoClienteAnterior(
  tx: Transacao,
  escritorioId: bigint,
  agendamentoId: bigint,
  agora: Date,
) {
  const confirmacao = tx
    .select({ id: tabela.id })
    .from(tabela)
    .where(
      and(
        eq(tabela.escritorioId, escritorioId),
        eq(tabela.id, mensagem.templateEscritorioId),
        eq(tabela.categoria, "CONFIRMACAO"),
      ),
    );
  await tx
    .update(mensagem)
    .set({
      resposta: "ENCERRADA",
      respostaObs: "O cliente do agendamento mudou.",
      respondidoEm: agora,
      atualizadoEm: agora,
    })
    .where(
      and(
        eq(mensagem.escritorioId, escritorioId),
        eq(mensagem.agendamentoId, agendamentoId),
        eq(mensagem.tipoMensagem, "WHATSAPP"),
        isNull(mensagem.resposta),
        or(isNull(mensagem.entrega), exists(confirmacao)),
      ),
    );
}

export function normalizarNumeroWhatsapp(texto: string): string | undefined {
  let digitos = texto.replace(/\D/gu, "").replace(/^0+/u, "");
  if (/^55\d{10,11}$/u.test(digitos)) digitos = digitos.slice(2);
  if (!/^[1-9]{2}(?:\d{8}|9\d{8})$/u.test(digitos)) return;
  const [primeiro, segundo] = variantesNumeroApchat("55" + digitos);
  return segundo && segundo.length > primeiro.length ? segundo : primeiro;
}

export function escolherDestinoWhatsapp(
  telefone: string | null,
  contatos: { telefone: string | null }[],
  destino?: string,
) {
  const numeros = new Set(
    [telefone, ...contatos.map((contato) => contato.telefone)]
      .map((numero) => normalizarNumeroWhatsapp(numero ?? ""))
      .filter(Boolean),
  );
  if (process.env.APP_ENV === "producao") {
    const escolhido = normalizarNumeroWhatsapp(destino ?? telefone ?? "");
    if (!escolhido || !numeros.has(escolhido))
      throw negar(
        "destino_whatsapp",
        "Escolha um telefone válido deste cliente.",
      );
    return escolhido;
  }
  const testes = listaDestinosTeste().filter((item) =>
    normalizarNumeroWhatsapp(item),
  );
  const escolhido = normalizarNumeroWhatsapp(
    testes.length === 1 ? testes[0] : (destino ?? ""),
  );
  if (
    !escolhido ||
    (testes.length !== 1 && numeros.has(escolhido)) ||
    !podeEnviar(escolhido, "whatsapp")
  )
    throw negar(
      "destino_whatsapp_teste",
      "Escolha um destino de teste autorizado que não pertença ao cliente.",
    );
  return escolhido;
}

function categoriaAgendamento(estado: string) {
  if (estado === "agendado") return "CONFIRMACAO";
  if (estado === "confirmado") return "LEMBRETE";
  throw negar(
    "estado_envio_whatsapp",
    "Só é possível enviar mensagem com o agendamento Agendado ou Confirmado.",
  );
}

export function listarTemplatesEnvio(
  db: Banco,
  escritorioId: bigint,
  canal: Template["tipoTemplate"],
  estado?: string,
) {
  return db
    .select()
    .from(tabela)
    .where(
      and(
        eq(tabela.escritorioId, escritorioId),
        eq(tabela.tipoTemplate, canal),
        eq(tabela.habilitado, true),
        isNull(tabela.excluidoEm),
        ne(tabela.chave, "EMAIL_CREDENCIAIS"),
        estado ? eq(tabela.categoria, categoriaAgendamento(estado)) : undefined,
      ),
    )
    .orderBy(asc(tabela.id));
}

function conferirManual(template: Template, texto: string) {
  if (template.origem === "META")
    throw negar(
      "whatsapp_texto_meta",
      "Template da Meta não pode ser alterado no envio.",
    );
  const respostas = linhasTemplate(template.respostasConfirmar).concat(
    linhasTemplate(template.respostasCancelar),
  );
  if (template.categoria !== "CONFIRMACAO" || !respostas.length) return;
  const palavras = (valor: string) =>
    respostaComparavel(valor, template.ignorarMaiusculas).match(
      /[\p{L}\p{N}]+/gu,
    ) ?? [];
  const termos = palavras(texto.replace(/<[^>]*>/gu, ""));
  const citada = respostas.some((resposta) => {
    const esperado = palavras(resposta);
    return (
      esperado.length > 0 &&
      termos.some((_termo, i) =>
        esperado.every((palavra, j) => termos[i + j] === palavra),
      )
    );
  });
  if (!citada)
    throw negar(
      "whatsapp_resposta_manual",
      "A mensagem de confirmação precisa pedir uma das respostas do template.",
    );
}

async function prepararSaida(
  template: Template,
  destino: string,
  variaveis: VariaveisTemplate,
  texto: string,
  agora: Date,
  abrir: () => Promise<LeituraCanal>,
) {
  const botoes =
    template.categoria === "CONFIRMACAO" ? linhasTemplate(template.botoes) : [];
  const historico =
    texto +
    (botoes.length
      ? "\n\n" + botoes.map((botao) => "[" + botao + "]").join("  ")
      : "");
  if (template.origem === "META") {
    const banco = await abrir();
    const conta = contaWaba(await exigirCanalWaba(banco));
    const meta = montarTemplateMeta(template, conta.waba_id, variaveis);
    if (
      botoes.length &&
      (await ticketParaBotoes(banco, destino, agora, conta)) == null
    )
      return { historico: texto, payload: { tipo: "texto", texto } };
    return {
      historico,
      payload: {
        tipo: "template",
        wabaId: conta.waba_id,
        template: meta,
        ...(botoes.length && { textoSemBotoes: texto }),
      },
    };
  }
  if (botoes.length) {
    const ticketId = await ticketParaBotoes(await abrir(), destino, agora);
    if (ticketId != null)
      return {
        historico,
        payload: { tipo: "botoes", texto, botoes, ticketId },
      };
  }
  return { historico: texto, payload: { tipo: "texto", texto } };
}

type EnvioWhatsapp = {
  agendamentoId: bigint;
  templateId: bigint;
  usuarioId?: bigint;
  destino?: string;
  textoManual?: string;
  respostaAutomatica?: "CONFIRMADO" | "CANCELAMENTO";
};

export async function enfileirarWhatsappAgendamento(
  db: Banco | Transacao,
  escritorioId: bigint,
  entrada: EnvioWhatsapp,
  {
    agora = new Date(),
    bancoApchat,
  }: { agora?: Date; bancoApchat?: LeituraCanal } = {},
) {
  let externo: ApchatBanco | undefined;
  try {
    return await db.transaction(async (tx) => {
      const [consulta] = await tx
        .select({
          registro: agendamento,
          cliente: pessoa,
          agenda: agenda.nome,
          profissional: profissional.nome,
          estado: estadoAgenda.codigo,
          estadoNome: estadoAgenda.nome,
          unidade: escritorio,
        })
        .from(agendamento)
        .innerJoin(
          pessoa,
          and(
            eq(pessoa.escritorioId, escritorioId),
            eq(pessoa.id, agendamento.clienteId),
            isNull(pessoa.excluidoEm),
          ),
        )
        .innerJoin(
          agenda,
          and(
            eq(agenda.escritorioId, escritorioId),
            eq(agenda.id, agendamento.agendaId),
            isNull(agenda.excluidoEm),
          ),
        )
        .innerJoin(
          profissional,
          and(
            eq(profissional.escritorioId, escritorioId),
            eq(profissional.id, agenda.profissionalId),
          ),
        )
        .innerJoin(
          estadoAgenda,
          and(
            eq(estadoAgenda.escritorioId, escritorioId),
            eq(estadoAgenda.id, agendamento.estadoAgendaId),
          ),
        )
        .innerJoin(
          escritorio,
          and(eq(escritorio.id, escritorioId), isNull(escritorio.excluidoEm)),
        )
        .where(
          and(
            eq(agendamento.escritorioId, escritorioId),
            eq(agendamento.id, entrada.agendamentoId),
            isNull(agendamento.excluidoEm),
          ),
        )
        .for("no key update", { of: agendamento });
      if (!consulta)
        throw new ErroNegocio(
          "agendamento_nao_encontrado",
          "Agendamento não encontrado.",
          404,
        );
      const { cliente, registro, unidade } = consulta;
      if (!cliente.aceitaReceberMensagensWhatsapp)
        throw negar(
          "whatsapp_sem_autorizacao",
          "O cliente não autorizou receber mensagens.",
        );
      const categoria =
        entrada.respostaAutomatica ?? categoriaAgendamento(consulta.estado);
      if (
        entrada.respostaAutomatica &&
        (entrada.respostaAutomatica === "CONFIRMADO"
          ? consulta.estado !== "confirmado"
          : consulta.estado !== "cancelado")
      )
        throw negar(
          "whatsapp_resposta_indisponivel",
          "O agendamento mudou de estado.",
        );
      const [template] = await tx
        .select()
        .from(tabela)
        .where(
          and(
            eq(tabela.escritorioId, escritorioId),
            eq(tabela.id, entrada.templateId),
            eq(tabela.tipoTemplate, "WHATSAPP"),
            eq(tabela.categoria, categoria),
            eq(tabela.habilitado, true),
            isNull(tabela.excluidoEm),
          ),
        );
      if (!template)
        throw negar(
          "whatsapp_template",
          "Escolha um template disponível da categoria do agendamento.",
        );
      const contatos = await tx
        .select({ telefone: pessoaContato.telefone })
        .from(pessoaContato)
        .where(
          and(
            eq(pessoaContato.escritorioId, escritorioId),
            eq(pessoaContato.pessoaId, cliente.id),
          ),
        );
      const destino = entrada.respostaAutomatica
        ? entrada.destino && normalizarNumeroWhatsapp(entrada.destino)
        : escolherDestinoWhatsapp(cliente.telefone, contatos, entrada.destino);
      if (!destino || !podeEnviar(destino, "whatsapp"))
        throw negar(
          "destino_whatsapp_teste",
          "O destino do WhatsApp não está autorizado neste ambiente.",
        );
      const variaveis = {
        cliente: cliente.nome,
        data_inicial: dataConsulta
          .format(registro.dtInicial)
          .replace(", ", " "),
        profissional: consulta.profissional,
        agenda_nome: consulta.agenda,
        estado: consulta.estadoNome,
        id: String(registro.id),
        observacao: registro.observacao,
        escritorio: unidade.nome,
        endereco_escritorio: [unidade.endereco, unidade.numero, unidade.bairro]
          .filter(Boolean)
          .join(", "),
        telefone_escritorio: unidade.telefone,
        email_escritorio: unidade.email,
      };
      if (entrada.textoManual !== undefined)
        conferirManual(template, entrada.textoManual);
      const texto = prepararTextoWhatsapp(
        entrada.textoManual === undefined
          ? template
          : { template: entrada.textoManual },
        variaveis,
      );
      if (!texto) throw negar("whatsapp_texto", "Escreva a mensagem.");
      const { historico, payload } = await prepararSaida(
        template,
        destino,
        variaveis,
        texto,
        agora,
        async () => {
          if (bancoApchat) return bancoApchat;
          externo ??= criarBancoApchat(
            await carregarConfiguracaoApchat(db, escritorioId),
          );
          return externo;
        },
      );
      const [salva] = await tx
        .insert(mensagem)
        .values({
          escritorioId,
          agendamentoId: registro.id,
          templateEscritorioId: template.id,
          usuarioId: entrada.usuarioId,
          titulo: template.titulo,
          template: historico,
          tipoMensagem: "WHATSAPP",
          destino,
          enviadoEm: agora,
          criadoEm: agora,
        })
        .returning();
      await enfileirarMensagem(tx, {
        escritorioId,
        canal: "whatsapp",
        destino,
        origem: { tipo: "mensagem", id: salva.id },
        payload: { ...payload, mensagemId: String(salva.id) },
      });
      return salva;
    });
  } finally {
    await externo?.fechar();
  }
}
