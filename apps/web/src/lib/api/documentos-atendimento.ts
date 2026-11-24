import { gerarDocumentosDaFicha } from "@curciol/core/contratos/documentos";
import type { AdaptadoresAtendimento } from "./atendimento";
import {
  documento,
  modeloDocAplicacao,
  modeloDocTipoAplicacao,
  modeloDocumento,
  tipoModeloDocumento,
  usuario,
} from "@curciol/db/schema";
import { dataISOEmSP } from "@curciol/shared/datas";
import { and, asc, desc, eq, isNull } from "drizzle-orm";

export const documentosDaFicha = {
  listarModelos(db, esc) {
    return db
      .select({
        id: modeloDocumento.id,
        nome: modeloDocumento.nome,
        ativo: modeloDocumento.ativo,
        aplicacao: modeloDocTipoAplicacao.codigo,
      })
      .from(modeloDocumento)
      .innerJoin(
        tipoModeloDocumento,
        and(
          eq(tipoModeloDocumento.escritorioId, esc),
          eq(tipoModeloDocumento.id, modeloDocumento.tipoModeloDocumentoId),
          isNull(tipoModeloDocumento.excluidoEm),
        ),
      )
      .innerJoin(
        modeloDocAplicacao,
        and(
          eq(modeloDocAplicacao.escritorioId, esc),
          eq(modeloDocAplicacao.modeloDocumentoId, modeloDocumento.id),
        ),
      )
      .innerJoin(
        modeloDocTipoAplicacao,
        and(
          eq(modeloDocTipoAplicacao.escritorioId, esc),
          eq(modeloDocTipoAplicacao.id, modeloDocAplicacao.tipoAplicacaoId),
          eq(modeloDocTipoAplicacao.codigo, "atendimento"),
        ),
      )
      .where(
        and(
          eq(modeloDocumento.escritorioId, esc),
          isNull(modeloDocumento.excluidoEm),
        ),
      )
      .orderBy(asc(modeloDocumento.nome));
  },
  gerarLote: gerarDocumentosDaFicha,
  async obter(db, esc, atendimentoId, documentoId) {
    const [item] = await db
      .select()
      .from(documento)
      .where(
        and(
          eq(documento.escritorioId, esc),
          eq(documento.atendimentoId, atendimentoId),
          eq(documento.id, documentoId),
        ),
      );
    return item
      ? {
          id: item.id,
          escritorioId: esc,
          atendimentoId,
          docxId: item.invalidadoEm ? null : item.arquivoDocxId,
          pdfId: item.invalidadoEm ? null : item.arquivoPdfId,
        }
      : null;
  },
  async invalidar(tx, { documento: item, agora, usuarioId }) {
    await tx
      .update(documento)
      .set({
        invalidadoEm: agora,
        invalidadoPor: usuarioId,
        atualizadoEm: agora,
        atualizadoPor: usuarioId,
        dtValidade: dataISOEmSP(agora),
        autenticador: null,
      })
      .where(
        and(
          eq(documento.escritorioId, item.escritorioId),
          eq(documento.atendimentoId, item.atendimentoId),
          eq(documento.id, item.id),
          isNull(documento.invalidadoEm),
        ),
      );
  },
  async listar(db, { escritorioId, atendimentoId }) {
    const rows = await db
      .select({
        item: documento,
        modelo: modeloDocumento.nome,
        emitidoPor: usuario.nome,
      })
      .from(documento)
      .leftJoin(
        modeloDocumento,
        and(
          eq(modeloDocumento.escritorioId, escritorioId),
          eq(modeloDocumento.id, documento.modeloDocumentoId),
        ),
      )
      .leftJoin(usuario, eq(usuario.id, documento.criadoPor))
      .where(
        and(
          eq(documento.escritorioId, escritorioId),
          eq(documento.atendimentoId, atendimentoId),
        ),
      )
      .orderBy(desc(documento.dtPreenchimento), desc(documento.id));
    return rows.map(({ item, modelo, emitidoPor }) => ({
      id: item.id,
      modelo: modelo ?? "Documento",
      emitidoEm: item.dtPreenchimento,
      emitidoPor: emitidoPor ?? undefined,
      autenticador: item.autenticador ?? undefined,
      possuiPdf: Boolean(item.arquivoPdfId),
      possuiDocx: Boolean(item.arquivoDocxId),
      invalidado: Boolean(item.invalidadoEm),
    }));
  },
} satisfies NonNullable<AdaptadoresAtendimento["documentos"]>;
