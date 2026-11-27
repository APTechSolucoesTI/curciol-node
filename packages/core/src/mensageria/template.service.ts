type TextoWhatsapp = {
  titulo?: string | null;
  template?: string | null;
  rodape?: string | null;
};

import { normalizarVariaveis, type VariaveisTemplate } from "./variaveis-template.ts";
export { normalizarVariaveis, type VariaveisTemplate } from "./variaveis-template.ts";

function substituirVariaveis(texto: string, variaveis: VariaveisTemplate) {
  return normalizarVariaveis(texto)
    .replace(/<a\b[^>]*\{\{link_detalhe\}\}[^>]*>[\s\S]*?<\/a\s*>/giu, "")
    .replace(/\{\{([a-z_][a-z_0-9]*)\}\}/giu, (trecho, nome: string) => {
      if (["botoes", "link_detalhe", "link_atendimento_online"].includes(nome))
        return "";
      const chave = ["usuario", "senha"].includes(nome)
        ? "link_primeiro_acesso"
        : nome;
      return Object.hasOwn(variaveis, chave)
        ? (variaveis[chave] ?? "")
        : trecho;
    })
    .trim();
}

export function prepararTextoWhatsapp(
  { titulo, template, rodape }: TextoWhatsapp,
  variaveis: VariaveisTemplate,
): string {
  const corpo = substituirVariaveis(template ?? "", variaveis);
  if (!corpo) return "";
  const cabecalho = substituirVariaveis(titulo ?? "", variaveis);
  const assinatura = substituirVariaveis(rodape ?? "", variaveis);
  return [
    cabecalho && "*" + cabecalho + "*",
    corpo,
    assinatura && "_" + assinatura + "_",
  ]
    .filter(Boolean)
    .join("\n\n");
}
import { randomUUID } from "node:crypto";
import type { Banco } from "@curciol/db";
import { escritorio, templateEscritorio } from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import type { extrasEmail } from "@curciol/shared/email";
import type { z } from "zod";
import { and, eq, isNull, or } from "drizzle-orm";
import { problemaComponentesMeta } from "./template-meta-conteudo.ts";
import { gravarExtrasTemplateEmail, sanitizarTemplateEmail } from "./email.service.ts";

const tabela = templateEscritorio;
type Template = typeof tabela.$inferSelect;
type Transacao = Parameters<Parameters<Banco["transaction"]>[0]>[0];

type DadosTemplate = Pick<Template, "descricao" | "tipoTemplate"> &
  Partial<
    Pick<
      Template,
      | "categoria"
      | "habilitado"
      | "template"
      | "titulo"
      | "rodape"
      | "botoes"
      | "respostasConfirmar"
      | "respostasCancelar"
      | "ignorarMaiusculas"
      | "templateConfirmadoId"
      | "templateCanceladoId"
      | "observacao"
    >
  > & { email?: z.output<typeof extrasEmail> };

export function preverTemplateWhatsapp(
  template: TextoWhatsapp &
    Pick<Template, "tipoTemplate" | "categoria"> & { botoes?: string | null },
  variaveis: VariaveisTemplate = {},
) {
  const texto = prepararTextoWhatsapp(template, variaveis);
  const botoes =
    texto &&
    template.tipoTemplate === "WHATSAPP" &&
    template.categoria === "CONFIRMACAO"
      ? linhasTemplate(template.botoes)
      : [];
  return { texto, botoes };
}

export function linhasTemplate(texto?: string | null): string[] {
  return (texto ?? "")
    .split(/\r?\n/u)
    .map((linha) => linha.trim())
    .filter(Boolean);
}

export function respostaComparavel(texto: string, ignorarMaiusculas = true) {
  const limpa = texto.trim().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
  return ignorarMaiusculas
    ? limpa.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR")
    : limpa;
}

const invalido = (mensagem: string) =>
  new ErroNegocio("template_invalido", mensagem, 422);

const escopo = (escritorioId: bigint) =>
  and(eq(tabela.escritorioId, escritorioId), isNull(tabela.excluidoEm));

export async function bloquearTemplates(tx: Transacao, escritorioId: bigint) {
  const [registro] = await tx
    .select({ id: escritorio.id })
    .from(escritorio)
    .where(and(eq(escritorio.id, escritorioId), isNull(escritorio.excluidoEm)))
    .for("no key update");
  if (!registro)
    throw new ErroNegocio(
      "escritorio_nao_encontrado",
      "Escritório não encontrado.",
      404,
    );
}

async function lerTemplate(tx: Transacao, escritorioId: bigint, id: bigint) {
  const [registro] = await tx
    .select()
    .from(tabela)
    .where(and(escopo(escritorioId), eq(tabela.id, id)));
  if (!registro)
    throw new ErroNegocio(
      "template_nao_encontrado",
      "Template não encontrado.",
      404,
    );
  return registro;
}

async function protegerResposta(
  tx: Transacao,
  escritorioId: bigint,
  id: bigint,
) {
  const [uso] = await tx
    .select({ descricao: tabela.descricao })
    .from(tabela)
    .where(
      and(
        escopo(escritorioId),
        or(
          eq(tabela.templateConfirmadoId, id),
          eq(tabela.templateCanceladoId, id),
        ),
      ),
    )
    .limit(1);
  if (uso)
    throw new ErroNegocio(
      "template_em_uso",
      "Este template é a resposta automática da confirmação " +
        uso.descricao +
        ". Troque a resposta antes de fazer a alteração.",
      409,
    );
}

async function validarRamo(
  tx: Transacao,
  escritorioId: bigint,
  id: bigint | null,
  categoria: "CONFIRMADO" | "CANCELAMENTO",
) {
  if (id == null)
    throw invalido("Escolha o template enviado depois da resposta do cliente.");
  const [ramo] = await tx
    .select({ corpo: tabela.template })
    .from(tabela)
    .where(
      and(
        escopo(escritorioId),
        eq(tabela.id, id),
        eq(tabela.categoria, categoria),
        eq(tabela.tipoTemplate, "WHATSAPP"),
        eq(tabela.habilitado, true),
      ),
    );
  if (!ramo?.corpo?.trim())
    throw invalido(
      "Escolha um template de WhatsApp habilitado, da categoria correta e com mensagem.",
    );
}

function validarBotoes(botoes: string[], respostas: string[]) {
  if (botoes.length > 2) throw invalido("São no máximo 2 botões.");
  const comparados = new Set<string>();
  const validas = new Set(respostas.map((linha) => respostaComparavel(linha)));
  for (const botao of botoes) {
    if ([...botao].length > 20)
      throw invalido("O botão ultrapassa 20 caracteres.");
    const comparado = respostaComparavel(botao);
    if (comparados.has(comparado)) throw invalido("O botão está repetido.");
    if (!comparado || !validas.has(comparado))
      throw invalido(
        "Cada botão precisa corresponder a uma resposta do cliente.",
      );
    comparados.add(comparado);
  }
}

export function salvarTemplate(
  db: Banco,
  escritorioId: bigint,
  dados: DadosTemplate,
  id?: bigint,
  usuarioId?: bigint,
) {
  return db.transaction(async (tx) => {
    await bloquearTemplates(tx, escritorioId);
    const atual =
      id === undefined ? null : await lerTemplate(tx, escritorioId, id);
    const meta = atual?.origem === "META" ? atual : null;
    const tipoTemplate =
      meta?.tipoTemplate ??
      (atual?.readonly ? atual.tipoTemplate : dados.tipoTemplate);
    const categoria = dados.categoria ?? null;
    const habilitado = dados.habilitado ?? atual?.habilitado ?? true;
    const descricao = dados.descricao.trim();
    if (!descricao) throw invalido("Escreva o nome do template.");
    if (
      atual &&
      (tipoTemplate !== atual.tipoTemplate ||
        categoria !== atual.categoria ||
        (atual.habilitado && !habilitado))
    )
      await protegerResposta(tx, escritorioId, atual.id);

    const titulo = meta
      ? meta.titulo
      : normalizarVariaveis(dados.titulo?.trim() ?? "") || null;
    const template = meta
      ? meta.template
      : (tipoTemplate === "EMAIL" ? sanitizarTemplateEmail(dados.template?.trim() ?? "") :
        normalizarVariaveis(dados.template?.trim() ?? "")) || null;
    if (tipoTemplate === "EMAIL" && !titulo)
      throw invalido("O assunto do e-mail é obrigatório.");
    if (meta && habilitado && meta.metaStatus !== "APPROVED")
      throw invalido(
        "Use Importar da Meta para atualizar a situação de aprovação.",
      );
    if (meta && habilitado) {
      const problema = problemaComponentesMeta(meta.metaComponentes);
      if (problema) throw invalido(problema);
    }

    const confirma = tipoTemplate === "WHATSAPP" && categoria === "CONFIRMACAO";
    const rodape = meta
      ? meta.rodape
      : tipoTemplate === "WHATSAPP"
        ? dados.rodape?.trim() || null
        : null;
    if (rodape && !meta && [...rodape].length > 60)
      throw invalido("O rodapé tem até 60 caracteres.");
    const botoes = linhasTemplate(
      meta ? meta.botoes : confirma ? dados.botoes : null,
    );
    if (meta && botoes.length && !confirma)
      throw invalido(
        "Template da Meta com botões só pode ser da categoria Confirma/Cancela Agendamento.",
      );

    const ignorarMaiusculas = confirma
      ? (dados.ignorarMaiusculas ?? true)
      : true;
    const sim = confirma ? linhasTemplate(dados.respostasConfirmar) : [];
    const nao = confirma ? linhasTemplate(dados.respostasCancelar) : [];
    const confirmadoId = confirma ? (dados.templateConfirmadoId ?? null) : null;
    const canceladoId = confirma ? (dados.templateCanceladoId ?? null) : null;
    if (confirma) {
      if (!template)
        throw invalido("Escreva a mensagem do template de WhatsApp.");
      const comparaveis = (linhas: string[]) =>
        linhas
          .map((linha) => respostaComparavel(linha, ignorarMaiusculas))
          .filter(Boolean);
      const confirmaCom = new Set(comparaveis(sim));
      const cancelaCom = comparaveis(nao);
      if (!confirmaCom.size || !cancelaCom.length)
        throw invalido("Defina as duas respostas do cliente.");
      if (cancelaCom.some((resposta) => confirmaCom.has(resposta)))
        throw invalido("Defina respostas diferentes.");
      if (!meta) validarBotoes(botoes, sim.concat(nao));
      if (confirmadoId === id || canceladoId === id)
        throw invalido("Escolha outros templates para as respostas.");
      await validarRamo(tx, escritorioId, confirmadoId, "CONFIRMADO");
      await validarRamo(tx, escritorioId, canceladoId, "CANCELAMENTO");
    }

    const valores = {
      descricao,
      tipoTemplate,
      categoria,
      habilitado,
      template,
      titulo,
      rodape,
      ignorarMaiusculas,
      botoes: botoes.join("\n") || null,
      respostasConfirmar: sim.join("\n") || null,
      respostasCancelar: nao.join("\n") || null,
      templateConfirmadoId: confirmadoId,
      templateCanceladoId: canceladoId,
      observacao: dados.observacao?.trim() || null,
    };
    const [registro] = atual
      ? await tx
          .update(tabela)
          .set(valores)
          .where(and(escopo(escritorioId), eq(tabela.id, atual.id)))
          .returning()
      : await tx
          .insert(tabela)
          .values({
            ...valores,
            escritorioId,
            chave: "TEMPLATE_" + randomUUID(),
          })
          .returning();
    return gravarExtrasTemplateEmail(tx, registro, atual?.tipoTemplate === "EMAIL", dados.email, usuarioId);
  });
}

export function excluirTemplate(
  db: Banco,
  escritorioId: bigint,
  id: bigint,
  agora = new Date(),
) {
  return db.transaction(async (tx) => {
    await bloquearTemplates(tx, escritorioId);
    const atual = await lerTemplate(tx, escritorioId, id);
    await protegerResposta(tx, escritorioId, id);
    if (atual.readonly) throw invalido("Esse template não pode ser apagado.");
    await tx
      .update(tabela)
      .set({ excluidoEm: agora, habilitado: false })
      .where(and(escopo(escritorioId), eq(tabela.id, id)));
  });
}
