import { randomUUID } from "node:crypto";
import type { Banco } from "@curciol/db";
import {
  mensagem,
  mensagemAgendada,
  templateAcao,
  templateEscritorio,
} from "@curciol/db/schema";
import {
  contaWaba,
  listarTemplatesMeta,
  type ApchatBanco,
  type TemplateMetaApchat,
} from "@curciol/integrations/apchat";
import { ErroNegocio } from "@curciol/shared/erros";
import { and, eq, exists, isNull, or } from "drizzle-orm";
import {
  marcacoesMeta,
  partesMeta,
  problemaComponentesMeta,
  problemaTemplateMeta,
} from "./template-meta-conteudo.ts";
import { carregarConfiguracaoApchat } from "./apchat.ts";
import { criarBancoApchat } from "./apchat-canal.ts";
import {
  bloquearTemplates,
  normalizarVariaveis,
  type VariaveisTemplate,
} from "./template.service.ts";

const tabela = templateEscritorio;
type Template = typeof tabela.$inferSelect;

export function situacaoTemplateMeta(
  template: Template,
  contaAtual: string | null,
) {
  return contaAtual != null && template.metaWabaId !== contaAtual
    ? "REMOVIDO"
    : template.metaStatus;
}

export function montarTemplateMeta(
  template: Template,
  contaAtual: string,
  variaveis: VariaveisTemplate,
) {
  if (
    template.origem !== "META" ||
    !template.metaNome ||
    template.metaStatus !== "APPROVED"
  )
    throw new ErroNegocio(
      "meta_status",
      "O template ainda não está aprovado na Meta.",
      422,
    );
  if (template.metaWabaId !== contaAtual)
    throw new ErroNegocio(
      "meta_conta",
      "Importe os templates da conta atual da Meta.",
      422,
    );
  const problema = problemaComponentesMeta(template.metaComponentes);
  if (problema) throw new ErroNegocio("meta_variaveis", problema, 422);
  const components = (
    [
      ["header", template.titulo],
      ["body", template.template],
    ] as const
  ).flatMap(([type, texto]) => {
    const parameters = marcacoesMeta(texto).map((nome) => ({
      type: "text",
      parameter_name: nome,
      text: variaveis[nome]?.trim() || "-",
    }));
    return parameters.length ? [{ type, parameters }] : [];
  });
  return {
    name: template.metaNome,
    language: { code: template.metaIdioma || "pt_BR" },
    components,
  };
}

export async function sincronizarTemplatesMeta(
  db: Banco,
  escritorioId: bigint,
  bancoApchat?: Pick<ApchatBanco, "wabaDaIntegracao">,
  listar = listarTemplatesMeta,
) {
  const externo = bancoApchat
    ? undefined
    : criarBancoApchat(await carregarConfiguracaoApchat(db, escritorioId));
  try {
    const canal = contaWaba(
      (await (bancoApchat ?? externo)?.wabaDaIntegracao()) ?? null,
    );
    const modelos = await listar(canal);
    return await importarTemplatesMeta(
      db,
      escritorioId,
      canal.waba_id,
      modelos,
    );
  } finally {
    await externo?.fechar();
  }
}

export function importarTemplatesMeta(
  db: Banco,
  escritorioId: bigint,
  waba: string,
  modelos: readonly TemplateMetaApchat[],
  agora = new Date(),
) {
  return db.transaction(async (tx) => {
    await bloquearTemplates(tx, escritorioId);
    const escopo = and(
      eq(tabela.escritorioId, escritorioId),
      eq(tabela.metaWabaId, waba),
      eq(tabela.origem, "META"),
      isNull(tabela.excluidoEm),
    );
    const atual = await tx.select().from(tabela).where(escopo);
    const chave = (nome: string | null, idioma: string | null) =>
      JSON.stringify([nome, idioma]);
    const existentes = new Map(
      atual.map((registro) => [
        chave(registro.metaNome, registro.metaIdioma),
        registro,
      ]),
    );
    const resumo = {
      novos: 0,
      atualizados: 0,
      removidos: 0,
      avisos: [] as string[],
    };
    const entradas = new Map(
      modelos.map((modelo) => [chave(modelo.name, modelo.language), modelo]),
    );
    for (const [identidade, modelo] of entradas) {
      const registro = existentes.get(identidade);
      const partes = partesMeta(modelo.components);
      const problema = problemaTemplateMeta(partes);
      if (problema) resumo.avisos.push(modelo.name + ": " + problema);
      const aprovado = modelo.status === "APPROVED" && !problema;
      const valores = {
        habilitado:
          aprovado &&
          (!registro ||
            registro.metaStatus !== "APPROVED" ||
            registro.habilitado),
        metaNome: modelo.name,
        metaIdioma: modelo.language,
        metaId: modelo.id,
        metaStatus: modelo.status,
        metaCategoria: modelo.category ?? null,
        metaFormato: modelo.parameter_format ?? null,
        metaComponentes: modelo.components,
        metaSincronizadoEm: agora,
        titulo: partes.titulo && normalizarVariaveis(partes.titulo),
        template: partes.corpo && normalizarVariaveis(partes.corpo),
        rodape: partes.rodape && [...partes.rodape].slice(0, 60).join(""),
        botoes: partes.botoes.join("\n") || null,
        ...(partes.botoes.length && { categoria: "CONFIRMACAO" as const }),
      };
      if (registro) {
        await tx
          .update(tabela)
          .set(valores)
          .where(and(escopo, eq(tabela.id, registro.id)));
        resumo.atualizados++;
      } else {
        const nome =
          partes.titulo?.replace(/\{\{[^{}]*\}\}/gu, "").trim() ||
          modelo.name.replace(/_/gu, " ");
        await tx.insert(tabela).values({
          ...valores,
          escritorioId,
          metaWabaId: waba,
          chave: "META_" + randomUUID(),
          origem: "META",
          tipoTemplate: "WHATSAPP",
          descricao:
            nome.toLocaleUpperCase("pt-BR") +
            (modelo.language !== "pt_BR" ? " (" + modelo.language + ")" : ""),
          respostasConfirmar: partes.botoes.length
            ? partes.botoes[0] || "Sim"
            : null,
          respostasCancelar: partes.botoes.length
            ? partes.botoes[1] || "Não"
            : null,
        });
        resumo.novos++;
      }
    }
    for (const [identidade, registro] of existentes) {
      if (entradas.has(identidade) || registro.metaStatus === "REMOVIDO")
        continue;
      const [usado] = await tx
        .select({ id: tabela.id })
        .from(tabela)
        .where(
          and(
            escopo,
            eq(tabela.id, registro.id),
            or(
              exists(
                tx
                  .select({ id: mensagem.id })
                  .from(mensagem)
                  .where(
                    and(
                      eq(mensagem.escritorioId, escritorioId),
                      eq(mensagem.templateEscritorioId, registro.id),
                    ),
                  ),
              ),
              exists(
                tx
                  .select({ id: mensagemAgendada.id })
                  .from(mensagemAgendada)
                  .where(
                    and(
                      eq(mensagemAgendada.escritorioId, escritorioId),
                      eq(mensagemAgendada.templateEscritorioId, registro.id),
                    ),
                  ),
              ),
              exists(
                tx
                  .select({ id: tabela.id })
                  .from(tabela)
                  .where(
                    and(
                      eq(tabela.escritorioId, escritorioId),
                      or(
                        eq(tabela.templateConfirmadoId, registro.id),
                        eq(tabela.templateCanceladoId, registro.id),
                      ),
                    ),
                  ),
              ),
            ),
          ),
        );
      if (usado) {
        await tx
          .update(tabela)
          .set({
            metaStatus: "REMOVIDO",
            habilitado: false,
            metaSincronizadoEm: agora,
          })
          .where(and(escopo, eq(tabela.id, registro.id)));
      } else {
        await tx
          .delete(templateAcao)
          .where(
            and(
              eq(templateAcao.escritorioId, escritorioId),
              eq(templateAcao.templateEscritorioId, registro.id),
            ),
          );
        await tx.delete(tabela).where(and(escopo, eq(tabela.id, registro.id)));
      }
      resumo.removidos++;
    }
    return resumo;
  });
}
