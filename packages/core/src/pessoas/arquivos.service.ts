import { pessoa } from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import type { TipoArquivoPessoa } from "@curciol/shared/pessoas";
import { and } from "drizzle-orm";
import {
  abrirArquivo,
  salvarArquivo,
  MAX_ARQUIVO,
} from "../arquivos/arquivo.service.ts";
import { registrarAuditoria } from "../auditoria.ts";
import type { Contexto } from "../contexto.ts";
import {
  filtroPapelPessoa,
  filtroPessoa,
  lerPessoaNoPapel,
} from "./leitura.service.ts";
import type { PapelPessoa } from "./vinculos.service.ts";

export async function enviarArquivoPessoa(
  ctx: Contexto,
  id: bigint,
  papel: PapelPessoa,
  tipo: TipoArquivoPessoa,
  entrada: { nome: string; bytes: Uint8Array },
) {
  const campo = tipo === "foto" ? "fotoArquivoId" : "assinaturaArquivoId";
  return salvarArquivo(
    ctx,
    {
      ...entrada,
      maxBytes: MAX_ARQUIVO,
      permitidos: tipo === "foto" ? ["jpeg", "png", "gif"] : ["jpeg", "png"],
    },
    async (tx, arquivoId) => {
      const [vinculo] = await tx
        .update(pessoa)
        .set({
          [campo]: arquivoId,
          atualizadoEm: ctx.agora,
          atualizadoPor: BigInt(ctx.usuario.id),
        })
        .where(
          and(
            filtroPessoa(ctx, id),
            filtroPapelPessoa(tx, BigInt(ctx.escritorioId), papel),
          ),
        )
        .returning({ id: pessoa.id });
      if (!vinculo)
        throw new ErroNegocio(
          "pessoa_nao_encontrada",
          "Pessoa não encontrada.",
          404,
        );
      await registrarAuditoria(tx, ctx, {
        entidade: "pessoa",
        entidadeId: id,
        acao: "alterar",
        depois: { [campo]: arquivoId },
      });
    },
  );
}

export async function baixarArquivoPessoa(
  ctx: Contexto,
  id: bigint,
  papel: PapelPessoa,
  tipo: TipoArquivoPessoa,
) {
  await lerPessoaNoPapel(ctx, id, papel);
  const coluna =
    tipo === "foto" ? pessoa.fotoArquivoId : pessoa.assinaturaArquivoId;
  const escopo = and(
    filtroPessoa(ctx, id),
    filtroPapelPessoa(ctx.db, BigInt(ctx.escritorioId), papel),
  );
  const [registro] = await ctx.db
    .select({ arquivoId: coluna })
    .from(pessoa)
    .where(escopo);
  if (!registro?.arquivoId)
    throw new ErroNegocio(
      "arquivo_nao_encontrado",
      "Arquivo não encontrado.",
      404,
    );
  return abrirArquivo(ctx, registro.arquivoId, async (arquivo) => {
    const [vinculo] = await ctx.db
      .select({ arquivoId: coluna })
      .from(pessoa)
      .where(escopo);
    return vinculo?.arquivoId === arquivo.id;
  });
}
