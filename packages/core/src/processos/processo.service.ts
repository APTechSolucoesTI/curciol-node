import {
  area,
  assunto,
  comarca,
  contraparte,
  envolvimento,
  foro,
  orgao,
  pessoa,
  pessoaGrupo,
  pessoaPapelTipo,
  processo,
  processoVinculo,
  publicacao,
  statusProcessual,
  tipoProcesso,
  tribunal,
  vara,
} from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import { Money, normalizarMoedaTexto } from "@curciol/shared/money";
import { and, eq, inArray, isNull, ne } from "drizzle-orm";
import { registrarAuditoria } from "../auditoria.ts";
import type { Contexto } from "../contexto.ts";
import {
  filtroProcesso,
  lerProcesso,
  transacaoProcessual,
  type ContratosProcessuais,
  type Processo,
  type TxProcessual,
} from "./dados-processo.ts";
import {
  bloqueioDeExibicao,
  garantirVinculoPrincipal,
} from "./familia.service.ts";
import { criarAndamentoInicial } from "./pre-processo.service.ts";
import {
  adotarPublicacoesOrfas,
  vincularIncidentesDoNumero,
} from "./publicacao-vinculo.service.ts";

export type { ContratosProcessuais } from "./dados-processo.ts";

type CamposProcesso = Pick<
  Processo,
  | "tipoProcessoId"
  | "numeroCnjNumero"
  | "numeroOutro"
  | "tribunalId"
  | "foroId"
  | "comarcaId"
  | "varaId"
  | "orgaoId"
  | "dataDistribuicaoProtocolo"
  | "valorCausa"
  | "areaId"
  | "assuntoId"
  | "gratuidadeProcessual"
  | "statusProcessualId"
  | "responsavelId"
  | "envolvimentoId"
  | "observacao"
  | "exibirCliente"
  | "preProcesso"
  | "descricaoPreProcesso"
>;

export type EntradaProcesso = Partial<CamposProcesso> & {
  id?: bigint;
  principalId?: bigint;
  contrapartesIds?: bigint[];
  contratosIds?: bigint[];
};

const invalidar = (mensagem: string) =>
  new ErroNegocio("processo_invalido", mensagem, 422);
const conflito = (mensagem: string) =>
  new ErroNegocio("processo_em_conflito", mensagem, 409);
const texto = (valor?: string | null) => valor?.trim() || null;

function valorCausa(valor: string | null) {
  if (valor === null) return null;
  const normalizado = normalizarMoedaTexto(valor);
  if (!normalizado) throw invalidar("Informe um valor da causa válido.");
  const quantia = Money.of(normalizado);
  if (quantia.compare("0") < 0 || quantia.compare("999999999999.99") > 0)
    throw invalidar("O valor da causa está fora do intervalo permitido.");
  return quantia.toString();
}

async function validarPessoas(
  tx: TxProcessual,
  escritorioId: bigint,
  ids: bigint[],
  papel: "profissional" | "contraparte",
) {
  if (!ids.length) return;
  const pessoas = await tx
    .select({ id: pessoa.id })
    .from(pessoa)
    .innerJoin(
      pessoaGrupo,
      and(
        eq(pessoaGrupo.escritorioId, escritorioId),
        eq(pessoaGrupo.pessoaId, pessoa.id),
      ),
    )
    .innerJoin(
      pessoaPapelTipo,
      and(
        eq(pessoaPapelTipo.escritorioId, escritorioId),
        eq(pessoaPapelTipo.id, pessoaGrupo.grupoId),
      ),
    )
    .where(
      and(
        eq(pessoa.escritorioId, escritorioId),
        isNull(pessoa.excluidoEm),
        inArray(pessoa.id, ids),
        eq(pessoaPapelTipo.codigo, papel),
      ),
    );
  if (pessoas.length !== ids.length)
    throw invalidar(
      papel === "profissional"
        ? "Selecione um profissional responsável válido."
        : "Selecione partes contrárias válidas.",
    );
}

async function validarCadastros(
  tx: TxProcessual,
  escritorioId: bigint,
  dados: CamposProcesso,
) {
  const {
    tipoProcessoId,
    areaId,
    assuntoId,
    envolvimentoId,
    statusProcessualId,
    responsavelId,
  } = dados;
  const [tipo] = await tx
    .select({ id: tipoProcesso.id })
    .from(tipoProcesso)
    .where(
      and(
        eq(tipoProcesso.escritorioId, escritorioId),
        eq(tipoProcesso.id, tipoProcessoId),
        isNull(tipoProcesso.excluidoEm),
      ),
    );
  if (!tipo) throw invalidar("Informe o tipo de processo.");
  if (areaId !== null) {
    const [registro] = await tx
      .select({ id: area.id })
      .from(area)
      .where(
        and(
          eq(area.escritorioId, escritorioId),
          eq(area.id, areaId),
          isNull(area.excluidoEm),
        ),
      );
    if (!registro) throw invalidar("Selecione uma área válida.");
  }
  if (assuntoId !== null) {
    if (areaId === null) throw invalidar("Selecione a área do assunto.");
    const [registro] = await tx
      .select({ id: assunto.id })
      .from(assunto)
      .where(
        and(
          eq(assunto.escritorioId, escritorioId),
          eq(assunto.id, assuntoId),
          eq(assunto.areaId, areaId),
          isNull(assunto.excluidoEm),
        ),
      );
    if (!registro) throw invalidar("Selecione um assunto da área informada.");
  }
  if (envolvimentoId !== null) {
    const [registro] = await tx
      .select({ id: envolvimento.id })
      .from(envolvimento)
      .where(
        and(
          eq(envolvimento.escritorioId, escritorioId),
          eq(envolvimento.id, envolvimentoId),
          eq(envolvimento.tipoProcessoId, tipoProcessoId),
          isNull(envolvimento.excluidoEm),
        ),
      );
    if (!registro)
      throw invalidar(
        "Selecione um envolvimento do tipo de processo informado.",
      );
  }
  if (statusProcessualId !== null) {
    const [registro] = await tx
      .select({ id: statusProcessual.id })
      .from(statusProcessual)
      .where(
        and(
          eq(statusProcessual.escritorioId, escritorioId),
          eq(statusProcessual.id, statusProcessualId),
          eq(statusProcessual.tipoProcessoId, tipoProcessoId),
          isNull(statusProcessual.excluidoEm),
        ),
      );
    if (!registro)
      throw invalidar("Selecione um status do tipo de processo informado.");
  }
  if (responsavelId !== null)
    await validarPessoas(tx, escritorioId, [responsavelId], "profissional");
  const juizo = [
    [tribunal, dados.tribunalId, "Tribunal"],
    [foro, dados.foroId, "Foro"],
    [comarca, dados.comarcaId, "Comarca"],
    [vara, dados.varaId, "Vara"],
    [orgao, dados.orgaoId, "Órgão"],
  ] as const;
  for (const [tabela, id, nome] of juizo) {
    if (id === null) continue;
    const [registro] = await tx
      .select({ id: tabela.id })
      .from(tabela)
      .where(and(eq(tabela.id, id), isNull(tabela.excluidoEm)));
    if (!registro) throw invalidar(`${nome} indisponível.`);
  }
}

async function prepararDados(
  tx: TxProcessual,
  escritorioId: bigint,
  entrada: EntradaProcesso,
  anterior?: Processo,
) {
  const tipoProcessoId = entrada.tipoProcessoId ?? anterior?.tipoProcessoId;
  if (!tipoProcessoId) throw invalidar("Informe o tipo de processo.");
  const preProcesso = entrada.preProcesso ?? anterior?.preProcesso ?? false;
  const numeroCnjNumero = texto(
    entrada.numeroCnjNumero === undefined
      ? anterior?.numeroCnjNumero
      : entrada.numeroCnjNumero,
  );
  const numeroOutro = texto(
    entrada.numeroOutro === undefined
      ? anterior?.numeroOutro
      : entrada.numeroOutro,
  );
  const descricaoPreProcesso = anterior?.dataConversao
    ? anterior.descricaoPreProcesso
    : texto(
        entrada.descricaoPreProcesso === undefined
          ? anterior?.descricaoPreProcesso
          : entrada.descricaoPreProcesso,
      );
  if (preProcesso && (numeroCnjNumero || numeroOutro))
    throw invalidar(
      "Um pré-processo não pode ter número judicial. Desmarque a opção ou remova o número.",
    );
  if (preProcesso && !descricaoPreProcesso)
    throw invalidar("Informe a descrição do pré-processo.");
  if (descricaoPreProcesso && descricaoPreProcesso.length > 255)
    throw invalidar("A descrição do pré-processo deve ter até 255 caracteres.");
  if (anterior && anterior.preProcesso !== preProcesso)
    throw conflito(
      "Use a conversão pela publicação para alterar a situação do pré-processo.",
    );
  if (!preProcesso && !numeroCnjNumero)
    throw invalidar("Informe o número do processo.");
  if (numeroCnjNumero)
    await exigirNumeroDisponivel(
      tx,
      escritorioId,
      numeroCnjNumero,
      anterior?.id,
    );
  const dados: CamposProcesso = {
    tipoProcessoId,
    preProcesso,
    numeroCnjNumero,
    numeroOutro,
    descricaoPreProcesso,
    tribunalId:
      entrada.tribunalId === undefined
        ? (anterior?.tribunalId ?? null)
        : entrada.tribunalId,
    foroId:
      entrada.foroId === undefined
        ? (anterior?.foroId ?? null)
        : entrada.foroId,
    comarcaId:
      entrada.comarcaId === undefined
        ? (anterior?.comarcaId ?? null)
        : entrada.comarcaId,
    varaId:
      entrada.varaId === undefined
        ? (anterior?.varaId ?? null)
        : entrada.varaId,
    orgaoId:
      entrada.orgaoId === undefined
        ? (anterior?.orgaoId ?? null)
        : entrada.orgaoId,
    dataDistribuicaoProtocolo:
      entrada.dataDistribuicaoProtocolo === undefined
        ? (anterior?.dataDistribuicaoProtocolo ?? null)
        : entrada.dataDistribuicaoProtocolo,
    valorCausa:
      entrada.valorCausa === undefined
        ? (anterior?.valorCausa ?? null)
        : valorCausa(entrada.valorCausa),
    areaId:
      entrada.areaId === undefined
        ? (anterior?.areaId ?? null)
        : entrada.areaId,
    assuntoId:
      entrada.assuntoId === undefined
        ? (anterior?.assuntoId ?? null)
        : entrada.assuntoId,
    gratuidadeProcessual:
      entrada.gratuidadeProcessual ?? anterior?.gratuidadeProcessual ?? false,
    statusProcessualId:
      entrada.statusProcessualId === undefined
        ? (anterior?.statusProcessualId ?? null)
        : entrada.statusProcessualId,
    responsavelId:
      entrada.responsavelId === undefined
        ? (anterior?.responsavelId ?? null)
        : entrada.responsavelId,
    envolvimentoId:
      entrada.envolvimentoId === undefined
        ? (anterior?.envolvimentoId ?? null)
        : entrada.envolvimentoId,
    observacao:
      entrada.observacao === undefined
        ? (anterior?.observacao ?? null)
        : texto(entrada.observacao),
    exibirCliente: entrada.exibirCliente ?? anterior?.exibirCliente ?? false,
  };
  await validarCadastros(tx, escritorioId, dados);
  return dados;
}

export async function exigirNumeroDisponivel(
  tx: TxProcessual,
  escritorioId: bigint,
  numero: string,
  id?: bigint,
) {
  const [existente] = await tx
    .select({ id: processo.id })
    .from(processo)
    .where(
      and(
        eq(processo.escritorioId, escritorioId),
        eq(processo.numeroCnjNumero, numero),
        id === undefined ? undefined : ne(processo.id, id),
      ),
    );
  if (existente)
    throw conflito(
      `O número ${numero} já pertence ao processo #${existente.id}.`,
    );
}

export async function salvarProcessoNaTransacao(
  tx: TxProcessual,
  ctx: Contexto,
  entrada: EntradaProcesso,
  contratos: ContratosProcessuais,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  const anterior =
    entrada.id === undefined
      ? undefined
      : await lerProcesso(tx, escritorioId, entrada.id);
  if (entrada.principalId !== undefined)
    await lerProcesso(tx, escritorioId, entrada.principalId);
  const dados = await prepararDados(tx, escritorioId, entrada, anterior);
  const idsContratos = entrada.contratosIds
    ? [...new Set(entrada.contratosIds)]
    : anterior
      ? await contratos.listarIds(tx, escritorioId, anterior.id)
      : [];
  if (dados.preProcesso && !idsContratos.length)
    throw invalidar(
      "Vincule o contrato na aba Contratos para identificar o cliente do pré-processo.",
    );
  if (entrada.contratosIds)
    for (const id of idsContratos) {
      if (!(await contratos.buscar(tx, escritorioId, id)))
        throw new ErroNegocio(
          "contrato_nao_encontrado",
          "Contrato não encontrado.",
          404,
        );
    }
  const idsContrapartes = [...new Set(entrada.contrapartesIds)];
  await validarPessoas(tx, escritorioId, idsContrapartes, "contraparte");
  const referencia = entrada.principalId ?? anterior?.id;
  const bloqueio =
    referencia === undefined
      ? undefined
      : await bloqueioDeExibicao(
          tx,
          escritorioId,
          referencia,
          entrada.principalId !== undefined,
        );
  if (bloqueio?.primeiroOculto || bloqueio?.completo === false)
    dados.exibirCliente = anterior?.exibirCliente ?? false;
  const autor = BigInt(ctx.usuario.id);
  const [registro] = anterior
    ? await tx
        .update(processo)
        .set({ ...dados, atualizadoEm: ctx.agora, atualizadoPor: autor })
        .where(filtroProcesso(escritorioId, anterior.id))
        .returning()
    : await tx
        .insert(processo)
        .values({
          ...dados,
          escritorioId,
          criadoEm: ctx.agora,
          criadoPor: autor,
        })
        .returning();
  if (entrada.principalId !== undefined)
    await garantirVinculoPrincipal(
      tx,
      ctx,
      { principalId: entrada.principalId, incidenteId: registro.id },
      "explicito",
    );
  if (entrada.contrapartesIds) {
    await tx
      .delete(contraparte)
      .where(
        and(
          eq(contraparte.escritorioId, escritorioId),
          eq(contraparte.processoId, registro.id),
        ),
      );
    if (idsContrapartes.length)
      await tx.insert(contraparte).values(
        idsContrapartes.map((pessoaId) => ({
          escritorioId,
          processoId: registro.id,
          pessoaId,
          criadoEm: ctx.agora,
          criadoPor: autor,
        })),
      );
  }
  if (entrada.contratosIds)
    await contratos.substituir(tx, escritorioId, registro.id, idsContratos);
  if (anterior && idsContratos.length) {
    const { tipoProcessoId, envolvimentoId, areaId, assuntoId } = dados;
    await contratos.propagar(tx, escritorioId, registro.id, {
      tipoProcessoId,
      envolvimentoId,
      areaId,
      assuntoId,
    });
  }
  if (registro.numeroCnjNumero) {
    await adotarPublicacoesOrfas(tx, ctx, registro);
    await vincularIncidentesDoNumero(tx, ctx, registro);
  }
  const inicial =
    dados.preProcesso && !anterior
      ? await criarAndamentoInicial(tx, ctx, registro)
      : null;
  await registrarAuditoria(tx, ctx, {
    entidade: "processo",
    entidadeId: registro.id,
    acao: anterior ? "alterar" : "criar",
    antes: anterior,
    depois: registro,
  });
  return {
    processo: registro,
    ancestralOculto: bloqueio?.reexibir ?? null,
    aviso:
      dados.preProcesso && !anterior && !inicial
        ? 'O pré-processo foi salvo. Marque uma etapa como "Padrão pré-processo" para este tipo.'
        : null,
  };
}

export function salvarProcesso(
  ctx: Contexto,
  entrada: EntradaProcesso,
  contratos: ContratosProcessuais,
) {
  return transacaoProcessual(ctx, (tx) =>
    salvarProcessoNaTransacao(tx, ctx, entrada, contratos),
  );
}

export async function excluirProcesso(
  ctx: Contexto,
  id: bigint,
  contratos: Pick<ContratosProcessuais, "listarIds">,
) {
  try {
    return await transacaoProcessual(ctx, async (tx, escritorioId) => {
      const registro = await lerProcesso(tx, escritorioId, id);
      const [dependencia] = await tx
        .select({ id: publicacao.id })
        .from(publicacao)
        .where(
          and(
            eq(publicacao.escritorioId, escritorioId),
            eq(publicacao.processoId, id),
          ),
        )
        .limit(1);
      if (dependencia)
        throw conflito("Esse processo tem publicação e não pode ser removido.");
      const [incidente] = await tx
        .select({ id: processoVinculo.id })
        .from(processoVinculo)
        .where(
          and(
            eq(processoVinculo.escritorioId, escritorioId),
            eq(processoVinculo.processoPrincipalId, id),
          ),
        )
        .limit(1);
      if (incidente)
        throw conflito(
          "Esse processo possui incidentes e não pode ser removido.",
        );
      const [principal] = await tx
        .select({ id: processoVinculo.id })
        .from(processoVinculo)
        .where(
          and(
            eq(processoVinculo.escritorioId, escritorioId),
            eq(processoVinculo.processoIncidenteId, id),
          ),
        );
      if (principal)
        throw conflito("Esse processo é um incidente e não pode ser removido.");
      if ((await contratos.listarIds(tx, escritorioId, id)).length)
        throw conflito(
          "Esse processo possui contratos e não pode ser removido.",
        );
      await tx
        .delete(contraparte)
        .where(
          and(
            eq(contraparte.escritorioId, escritorioId),
            eq(contraparte.processoId, id),
          ),
        );
      await tx.delete(processo).where(filtroProcesso(escritorioId, id));
      await registrarAuditoria(tx, ctx, {
        entidade: "processo",
        entidadeId: id,
        acao: "excluir",
        antes: registro,
      });
    });
  } catch (erro) {
    const causa = erro instanceof Error ? erro.cause : undefined;
    if (
      causa &&
      typeof causa === "object" &&
      "code" in causa &&
      causa.code === "23503"
    )
      throw conflito(
        "Esse processo possui registros vinculados e não pode ser removido.",
      );
    throw erro;
  }
}
