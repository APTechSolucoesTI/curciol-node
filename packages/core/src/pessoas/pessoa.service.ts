import {
  pessoa,
  tipoPessoa,
  situacaoProfissional,
  sexo,
  nacionalidade,
  estadoCivil,
} from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import { operacoesLembretesPessoa } from "../mensageria/lembrete.service.ts";
import { atualizarTrocasApchat, sincronizarPessoaApchat } from "../mensageria/apchat-contatos.service.ts";
import { and, asc, eq, isNull, ne, sql, type SQL } from "drizzle-orm";
import { registrarAuditoria } from "../auditoria.ts";
import { sincronizarDocumentoPortal } from "../portal/portal-credencial.ts";
import type { Contexto } from "../contexto.ts";
import {
  confirmarRetiradaConsentimento,
  type LembretesPessoa,
} from "./consentimento.ts";
import { salvarContatosPessoa, type DadosContatos } from "./contato.service.ts";
import {
  type TipoDocumentoPessoa,
  validarDocumentoPessoa,
} from "./documento.rules.ts";
import { filtroPapelPessoa } from "./leitura.service.ts";
import {
  salvarVinculosPessoa,
  validarTipoProfissional,
  type DadosVinculosPessoa,
} from "./vinculos.service.ts";

type Transacao = Parameters<Parameters<Contexto["db"]["transaction"]>[0]>[0];

export { adicionarPapelPessoa } from "./vinculos.service.ts";

export type DadosPessoa = DadosContatos &
  DadosVinculosPessoa & {
    id?: bigint;
    nome: string;
    tipo?: TipoDocumentoPessoa;
    cpfCnpj?: string | null;
    rgIe?: string | null;
    orgaoEmissor?: string | null;
    registroProfissional?: string | null;
    orgaoRegistroProfissional?: string | null;
    aceitaReceberMensagensWhatsapp?: boolean;
    confirmarRetiradaConsentimento?: boolean;
    dtNascimentoAbertura?: string | null;
    dtFalecimento?: string | null;
    sexoId?: bigint | null;
    nacionalidadeId?: bigint | null;
    estadoCivilId?: bigint | null;
    profissao?: string | null;
    nit?: string | null;
    ctps?: string | null;
    situacaoProfissionalId?: bigint | null;
    orgao?: string | null;
    unidade?: string | null;
    observacao?: string | null;
    tratamento?: string | null;
    exigirPapelExistente?: boolean;
  };

type ResultadoPessoa =
  | { conflito: "cpf" | "registro"; pessoaId: bigint }
  | {
      pessoaId: bigint;
      aviso?: "rg_duplicado";
      homonimoId?: bigint;
      avisosContato?: string[];
      trocasTelefone?: { anterior: string; novo: string }[];
    };

function texto(valor: string | null | undefined) {
  return valor?.trim().toUpperCase() || null;
}

function compararTipo(
  sigla: string | null | undefined,
): TipoDocumentoPessoa | undefined {
  return sigla === "PF" || sigla === "PJ" ? sigla : undefined;
}

async function obterTipo(
  tx: Transacao,
  escritorioId: bigint,
  sigla: TipoDocumentoPessoa,
) {
  const filtro = and(
    eq(tipoPessoa.escritorioId, escritorioId),
    eq(tipoPessoa.sigla, sigla),
  );
  const [existente] = await tx
    .select({ id: tipoPessoa.id })
    .from(tipoPessoa)
    .where(filtro);
  if (existente) return existente.id;

  await tx
    .insert(tipoPessoa)
    .values({
      escritorioId,
      sigla,
      nome: sigla === "PF" ? "Física" : "Jurídica",
    })
    .onConflictDoNothing({
      target: [tipoPessoa.escritorioId, tipoPessoa.sigla],
    });
  const [tipo] = await tx
    .select({ id: tipoPessoa.id })
    .from(tipoPessoa)
    .where(filtro);
  return tipo.id;
}

async function bloquearDocumentos(
  tx: Transacao,
  escritorioId: bigint,
  cpfCnpj: string | null,
  registro: string | null,
  orgao: string | null,
) {
  const chaves: string[] = [];
  if (cpfCnpj) chaves.push(escritorioId + ":documento:" + cpfCnpj);
  if (registro && orgao)
    chaves.push(
      escritorioId + ":registro:" + JSON.stringify([orgao, registro]),
    );
  for (const chave of chaves)
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${chave}::text, 0))`,
    );
}

export async function salvarPessoa(
  ctx: Contexto,
  dados: DadosPessoa,
  lembretes?: LembretesPessoa,
): Promise<ResultadoPessoa> {
  const escritorioId = BigInt(ctx.escritorioId);
  const nome = dados.nome.trim().replace(/\s+/g, " ").toUpperCase();
  if (!nome || nome.length > 255)
    throw new ErroNegocio(
      "nome_invalido",
      "Informe um nome de até 255 caracteres.",
      400,
    );
  const escopo = and(
    eq(pessoa.escritorioId, escritorioId),
    isNull(pessoa.excluidoEm),
  );
  let mudancasApchat: { anterior: string; novo?: string; idAntigo?: bigint | null }[] = [];
  const resultado = await ctx.db.transaction<ResultadoPessoa>(async (tx) => {
    const [encontrada] =
      dados.id === undefined
        ? []
        : await tx
            .select({ pessoa, tipo: tipoPessoa.sigla })
            .from(pessoa)
            .innerJoin(
              tipoPessoa,
              and(
                eq(tipoPessoa.id, pessoa.tipoPessoaId),
                eq(tipoPessoa.escritorioId, pessoa.escritorioId),
              ),
            )
            .where(
              and(
                escopo,
                eq(pessoa.id, dados.id),
                dados.exigirPapelExistente && dados.papel
                  ? filtroPapelPessoa(tx, escritorioId, dados.papel)
                  : undefined,
              ),
            )
            .for("update", { of: pessoa });
    const anterior = encontrada?.pessoa;
    if (dados.id !== undefined && !anterior)
      throw new ErroNegocio(
        "pessoa_nao_encontrada",
        "Pessoa não encontrada",
        404,
      );

    const documento = validarDocumentoPessoa({
      tipo: dados.tipo ?? compararTipo(encontrada?.tipo),
      novo: !anterior,
      cpfCnpj: dados.cpfCnpj !== undefined ? dados.cpfCnpj : anterior?.cpfCnpj,
      rgIe: dados.rgIe !== undefined ? dados.rgIe : anterior?.rgIe,
    });
    const registro = texto(
      dados.registroProfissional !== undefined
        ? dados.registroProfissional
        : anterior?.registroProfissional,
    );
    const orgao = texto(
      dados.orgaoRegistroProfissional !== undefined
        ? dados.orgaoRegistroProfissional
        : anterior?.orgaoRegistroProfissional,
    );
    const orgaoEmissor =
      documento.tipo === "PF"
        ? texto(
            dados.orgaoEmissor !== undefined
              ? dados.orgaoEmissor
              : anterior?.orgaoEmissor,
          )
        : null;
    if (
      (registro?.length ?? 0) > 255 ||
      (orgao?.length ?? 0) > 30 ||
      (orgaoEmissor?.length ?? 0) > 20
    )
      throw new ErroNegocio(
        "identificacao_invalida",
        "Confira o tamanho dos campos de identificação.",
        400,
      );
    await bloquearDocumentos(
      tx,
      escritorioId,
      documento.cpfCnpj,
      registro,
      orgao,
    );

    const outros = and(escopo, anterior && ne(pessoa.id, anterior.id));
    async function procurar(condicao: SQL, ...outrasCondicoes: SQL[]) {
      const [registro] = await tx
        .select({ id: pessoa.id })
        .from(pessoa)
        .where(and(outros, condicao, ...outrasCondicoes))
        .orderBy(asc(pessoa.id))
        .limit(1);
      return registro?.id;
    }
    if (documento.cpfCnpj) {
      const pessoaId = await procurar(eq(pessoa.cpfCnpj, documento.cpfCnpj));
      if (pessoaId) return { conflito: "cpf", pessoaId };
    }
    if (registro && orgao) {
      const pessoaId = await procurar(
        eq(pessoa.registroProfissional, registro),
        eq(pessoa.orgaoRegistroProfissional, orgao),
      );
      if (pessoaId) return { conflito: "registro", pessoaId };
    }
    const rgDuplicado =
      documento.rgIe && (await procurar(eq(pessoa.rgIe, documento.rgIe)));
    const homonimoId = anterior
      ? undefined
      : await procurar(eq(pessoa.nome, nome));
    const tipoProfissionalId =
      dados.tipoProfissionalId === undefined
        ? anterior?.tipoProfissionalId
        : dados.tipoProfissionalId;
    if (
      dados.tipoProfissionalId !== undefined ||
      dados.papel === "profissional"
    )
      await validarTipoProfissional(
        tx,
        escritorioId,
        tipoProfissionalId,
        registro,
        orgao,
        dados.papel === "profissional",
      );
    for (const [tabela, id] of [
      [sexo, dados.sexoId],
      [nacionalidade, dados.nacionalidadeId],
      [estadoCivil, dados.estadoCivilId],
    ] as const) {
      if (!id) continue;
      const [opcao] = await tx
        .select({ id: tabela.id })
        .from(tabela)
        .where(eq(tabela.id, id))
        .for("key share");
      if (!opcao)
        throw new ErroNegocio(
          "opcao_nao_encontrada",
          "Opção de cadastro não encontrada.",
          404,
        );
    }
    if (dados.situacaoProfissionalId) {
      const [situacao] = await tx
        .select({ id: situacaoProfissional.id })
        .from(situacaoProfissional)
        .where(
          and(
            eq(situacaoProfissional.escritorioId, escritorioId),
            eq(situacaoProfissional.id, dados.situacaoProfissionalId),
          ),
        )
        .for("key share");
      if (!situacao)
        throw new ErroNegocio(
          "situacao_nao_encontrada",
          "Situação profissional não encontrada.",
          404,
        );
    }
    const valores = {
      nome,
      nomeBusca: nome.normalize("NFD").replace(/\p{M}/gu, ""),
      cpfCnpj: documento.cpfCnpj,
      rgIe: documento.rgIe,
      tipoPessoaId: await obterTipo(tx, escritorioId, documento.tipo),
      orgaoEmissor,
      registroProfissional: registro,
      orgaoRegistroProfissional: orgao,
      tipoProfissionalId,
      dtNascimentoAbertura: dados.dtNascimentoAbertura,
      dtFalecimento: dados.dtFalecimento,
      sexoId: dados.sexoId,
      nacionalidadeId: documento.tipo === "PJ" ? null : dados.nacionalidadeId,
      estadoCivilId: dados.estadoCivilId,
      profissao: dados.profissao?.toLowerCase() ?? dados.profissao,
      nit: dados.nit,
      ctps: dados.ctps,
      situacaoProfissionalId: dados.situacaoProfissionalId,
      orgao: dados.orgao,
      unidade: dados.unidade,
      observacao: dados.observacao,
      tratamento: dados.tratamento,
      aceitaReceberMensagensWhatsapp:
        dados.aceitaReceberMensagensWhatsapp ??
        anterior?.aceitaReceberMensagensWhatsapp ??
        false,
      atualizadoEm: ctx.agora,
      atualizadoPor: BigInt(ctx.usuario.id),
    };
    const [atual] = anterior
      ? await tx
          .update(pessoa)
          .set(valores)
          .where(and(escopo, eq(pessoa.id, anterior.id)))
          .returning()
      : await tx
          .insert(pessoa)
          .values({
            ...valores,
            escritorioId,
            criadoEm: ctx.agora,
            criadoPor: BigInt(ctx.usuario.id),
          })
          .returning();
    if (anterior && anterior.cpfCnpj !== atual.cpfCnpj)
      await sincronizarDocumentoPortal(tx, ctx, atual.id, atual.cpfCnpj);
    await salvarVinculosPessoa(tx, atual, dados, anterior === undefined);
    if (
      anterior?.aceitaReceberMensagensWhatsapp &&
      !atual.aceitaReceberMensagensWhatsapp
    )
      await confirmarRetiradaConsentimento(
        tx,
        escritorioId,
        atual.id,
        dados.papel,
        dados.confirmarRetiradaConsentimento,
        lembretes ?? operacoesLembretesPessoa(ctx.agora),
      );
    const contatos = await salvarContatosPessoa(
      tx,
      ctx,
      atual,
      anterior,
      dados,
    );
    mudancasApchat = contatos.removidos.map(({ numero, idapchat }) => ({
      anterior: numero, idAntigo: idapchat,
      novo: contatos.trocas.find(({ anterior }) => anterior === numero)?.novo,
    }));
    await registrarAuditoria(tx, ctx, {
      entidade: "pessoa",
      entidadeId: atual.id,
      acao: anterior ? "alterar" : "criar",
      antes: anterior,
      depois: contatos.pessoa,
    });
    return {
      pessoaId: atual.id,
      ...(rgDuplicado ? { aviso: "rg_duplicado" } : {}),
      ...(homonimoId ? { homonimoId } : {}),
      ...(contatos.aviso ? { avisosContato: [contatos.aviso] } : {}),
      ...(contatos.trocas.length ? { trocasTelefone: contatos.trocas } : {}),
    };
  });
  if ("conflito" in resultado) return resultado;
  try {
    const sincronizacao = await sincronizarPessoaApchat(ctx.db, escritorioId, resultado.pessoaId, {
      agora: ctx.agora, usuarioId: BigInt(ctx.usuario.id),
    });
    await atualizarTrocasApchat(ctx.db, escritorioId, resultado.pessoaId, mudancasApchat, ctx.agora);
    if (!sincronizacao?.problemas) return resultado;
    return {
      ...resultado,
      avisosContato: [...(resultado.avisosContato ?? []),
        "A atualização de " + sincronizacao.problemas + " contato(s) no APChat ficou na fila."],
    };
  } catch {
    return {
      ...resultado,
      avisosContato: [...(resultado.avisosContato ?? []), "O cadastro foi salvo. Não foi possível atualizar os contatos no APChat."],
    };
  }
}
