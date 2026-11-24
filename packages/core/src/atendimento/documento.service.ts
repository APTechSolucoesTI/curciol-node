import {
  padraoAtendModeloDoc,
  padraoAtendimentoDocumento,
  pessoa,
  usuario,
  usuarioEscritorio,
} from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import { and, eq, isNull } from "drizzle-orm";
import { registrarAuditoria } from "../auditoria.ts";
import type { Contexto } from "../contexto.ts";
import { filtroPapelPessoa } from "../pessoas/leitura.service.ts";
import { editarFicha, lerFichaAutorizada } from "./atendimento.service.ts";
import type { Atendimento, TxAtendimento } from "./ciclo.service.ts";

type Consulta = Pick<Contexto["db"], "select">;
type Modelo = { id: bigint; nome: string; ativo: boolean; aplicacao: string };
type Documento = {
  id: bigint;
  escritorioId: bigint;
  atendimentoId: bigint;
  docxId: string | null;
  pdfId: string | null;
};
type Pedido = {
  registro: Atendimento;
  modeloId: bigint;
  validade?: string;
  observacao?: string;
  agora: Date;
  usuarioId: bigint;
};

export type DocumentosAtendimento = {
  listarModelos(db: Consulta, escritorioId: bigint): Promise<readonly Modelo[]>;
  obter(
    db: Consulta,
    escritorioId: bigint,
    atendimentoId: bigint,
    documentoId: bigint,
  ): Promise<Documento | null>;
  invalidar(
    tx: TxAtendimento,
    dados: { documento: Documento; agora: Date; usuarioId: bigint },
  ): Promise<void>;
} & (
  | {
      validar(tx: TxAtendimento, pedido: Pedido): Promise<string | null>;
      gerar(tx: TxAtendimento, pedido: Pedido): Promise<bigint>;
      gerarLote?: never;
    }
  | {
      gerarLote(
        ctx: Contexto,
        id: bigint,
        pedidos: Pedido[],
      ): Promise<bigint[]>;
      validar?: never;
      gerar?: never;
    }
);

async function modelosDisponiveis(
  db: Consulta,
  escritorioId: bigint,
  porta: DocumentosAtendimento,
) {
  return (await porta.listarModelos(db, escritorioId)).filter(
    (modelo) => modelo.ativo && modelo.aplicacao === "atendimento",
  );
}

export async function listarModelosAtendimento(
  ctx: Contexto,
  id: bigint,
  porta: DocumentosAtendimento,
) {
  const registro = await lerFichaAutorizada(ctx, id);
  return modelosDisponiveis(ctx.db, registro.escritorioId, porta);
}

export async function listarPadroesAtendimento(ctx: Contexto, id: bigint) {
  const { escritorioId } = await lerFichaAutorizada(ctx, id);
  return ctx.db
    .select()
    .from(padraoAtendimentoDocumento)
    .where(
      and(
        eq(padraoAtendimentoDocumento.escritorioId, escritorioId),
        isNull(padraoAtendimentoDocumento.excluidoEm),
      ),
    )
    .orderBy(padraoAtendimentoDocumento.nome, padraoAtendimentoDocumento.id);
}

async function modelosDoPadrao(
  tx: TxAtendimento,
  escritorioId: bigint,
  padraoId: bigint,
) {
  const [padrao] = await tx
    .select({ id: padraoAtendimentoDocumento.id })
    .from(padraoAtendimentoDocumento)
    .where(
      and(
        eq(padraoAtendimentoDocumento.escritorioId, escritorioId),
        eq(padraoAtendimentoDocumento.id, padraoId),
        isNull(padraoAtendimentoDocumento.excluidoEm),
      ),
    );
  if (!padrao)
    throw new ErroNegocio(
      "padrao_nao_encontrado",
      "Padrão de documentos não encontrado.",
      404,
    );
  const modelos = await tx
    .select({ id: padraoAtendModeloDoc.modeloDocumentoId })
    .from(padraoAtendModeloDoc)
    .where(
      and(
        eq(padraoAtendModeloDoc.escritorioId, escritorioId),
        eq(padraoAtendModeloDoc.tipoPadraoDocAtendimentoId, padraoId),
      ),
    )
    .orderBy(padraoAtendModeloDoc.id);
  if (!modelos.length)
    throw new ErroNegocio(
      "padrao_vazio",
      "Este padrão não contém modelos.",
      422,
    );
  return modelos.map(({ id }) => id);
}

export async function gerarDocumentosAtendimento(
  ctx: Contexto,
  id: bigint,
  dados:
    | { padraoId: bigint }
    | { modeloId: bigint; validade?: string; observacao?: string },
  porta: DocumentosAtendimento,
) {
  const preparar = async (tx: TxAtendimento, registro: Atendimento) => {
    const { escritorioId } = registro;
    const ids =
      "padraoId" in dados
        ? await modelosDoPadrao(tx, escritorioId, dados.padraoId)
        : [dados.modeloId];
    const disponiveis = new Set(
      (await modelosDisponiveis(tx, escritorioId, porta)).map((m) => m.id),
    );
    if (ids.some((modeloId) => !disponiveis.has(modeloId)))
      throw new ErroNegocio(
        "modelo_nao_encontrado",
        "Modelo de documento indisponível para atendimento.",
        404,
      );
    const pedidos = ids.map((modeloId) => ({
      registro,
      modeloId,
      agora: ctx.agora,
      usuarioId: BigInt(ctx.usuario.id),
      validade: "validade" in dados ? dados.validade : undefined,
      observacao: "observacao" in dados ? dados.observacao : undefined,
    }));
    for (const pedido of pedidos) {
      const erro = await porta.validar?.(tx, pedido);
      if (erro)
        throw new ErroNegocio("documento_dados_obrigatorios", erro, 422);
    }
    return pedidos;
  };
  if (porta.gerarLote) {
    const pedidos = await editarFicha(ctx, id, preparar);
    return porta.gerarLote(ctx, id, pedidos);
  }
  const gerar = porta.gerar;
  return editarFicha(ctx, id, async (tx, registro) => {
    const pedidos = await preparar(tx, registro);
    const documentos = [];
    for (const pedido of pedidos) documentos.push(await gerar(tx, pedido));
    await registrarAuditoria(tx, ctx, {
      entidade: "atendimento",
      entidadeId: id,
      acao: "acao_especial",
      depois: { documentos },
    });
    return documentos;
  });
}

async function lerDocumento(
  db: Consulta,
  registro: Atendimento,
  id: bigint,
  porta: DocumentosAtendimento,
) {
  const d = await porta.obter(db, registro.escritorioId, registro.id, id);
  if (
    !d ||
    d.id !== id ||
    d.escritorioId !== registro.escritorioId ||
    d.atendimentoId !== registro.id
  )
    throw new ErroNegocio(
      "documento_nao_encontrado",
      "Documento não encontrado neste atendimento.",
      404,
    );
  return d;
}

export async function invalidarDocumentoAtendimento(
  ctx: Contexto,
  id: bigint,
  documentoId: bigint,
  porta: DocumentosAtendimento,
) {
  if (!ctx.usuario.isAdmin)
    throw new ErroNegocio(
      "sem_permissao",
      "Somente Admin pode invalidar documentos.",
      403,
    );
  return editarFicha(ctx, id, async (tx, registro) => {
    const documento = await lerDocumento(tx, registro, documentoId, porta);
    await porta.invalidar(tx, {
      documento,
      agora: ctx.agora,
      usuarioId: BigInt(ctx.usuario.id),
    });
    await registrarAuditoria(tx, ctx, {
      entidade: "atendimento",
      entidadeId: id,
      acao: "acao_especial",
      depois: { documentoInvalidado: documento.id },
    });
  });
}

export async function podeBaixarDocumentoEditavel(ctx: Contexto) {
  if (ctx.usuario.isAdmin) return true;
  const escritorioId = BigInt(ctx.escritorioId);
  const [profissional] = await ctx.db
    .select({ id: pessoa.id })
    .from(pessoa)
    .innerJoin(
      usuario,
      and(
        eq(usuario.id, BigInt(ctx.usuario.id)),
        eq(usuario.ativo, true),
        eq(usuario.pessoaId, pessoa.id),
      ),
    )
    .innerJoin(
      usuarioEscritorio,
      and(
        eq(usuarioEscritorio.escritorioId, escritorioId),
        eq(usuarioEscritorio.usuarioId, usuario.id),
      ),
    )
    .where(
      and(
        eq(pessoa.escritorioId, escritorioId),
        isNull(pessoa.excluidoEm),
        filtroPapelPessoa(ctx.db, escritorioId, "profissional"),
      ),
    );
  return Boolean(profissional);
}

export async function obterArquivoDocumentoAtendimento(
  ctx: Contexto,
  id: bigint,
  documentoId: bigint,
  formato: "pdf" | "docx",
  porta: DocumentosAtendimento,
) {
  const registro = await lerFichaAutorizada(ctx, id);
  if (formato === "docx" && !(await podeBaixarDocumentoEditavel(ctx)))
    throw new ErroNegocio(
      "sem_permissao",
      "Somente profissionais podem baixar o documento editável.",
      403,
    );
  const documento = await lerDocumento(ctx.db, registro, documentoId, porta);
  const arquivoId = formato === "pdf" ? documento.pdfId : documento.docxId;
  if (!arquivoId)
    throw new ErroNegocio(
      "arquivo_nao_encontrado",
      "Arquivo não encontrado.",
      404,
    );
  return arquivoId;
}
