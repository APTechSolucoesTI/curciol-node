import {
  configBuscaPrazo,
  configBuscaPrazoTexto,
  publicacaoSugestaoPrazo,
} from "@curciol/db/schema";
import { and, asc, desc, eq, isNull } from "drizzle-orm";
import {
  autorProcessual,
  type ContextoRegistroProcessual,
  type TxProcessual,
} from "./dados-processo.ts";
import { asciiMinusculo } from "./publicacao-texto.ts";

export async function recalcularSugestoes(
  tx: TxProcessual,
  ctx: ContextoRegistroProcessual,
  item: { id: bigint; texto: string | null },
) {
  const escritorioId = BigInt(ctx.escritorioId);
  const regras = await tx
    .select({ id: configBuscaPrazo.id, gatilho: configBuscaPrazoTexto.texto })
    .from(configBuscaPrazo)
    .innerJoin(
      configBuscaPrazoTexto,
      and(
        eq(configBuscaPrazoTexto.escritorioId, escritorioId),
        eq(configBuscaPrazoTexto.configBuscaPrazoId, configBuscaPrazo.id),
      ),
    )
    .where(
      and(
        eq(configBuscaPrazo.escritorioId, escritorioId),
        isNull(configBuscaPrazo.excluidoEm),
      ),
    )
    .orderBy(
      desc(configBuscaPrazo.pont),
      asc(configBuscaPrazo.id),
      asc(configBuscaPrazoTexto.id),
    );
  const texto = item.texto ?? "";
  const normalizado = asciiMinusculo(texto);
  const sugestoes = regras.filter(
    ({ gatilho }) => gatilho && normalizado.includes(asciiMinusculo(gatilho)),
  );
  await tx
    .delete(publicacaoSugestaoPrazo)
    .where(
      and(
        eq(publicacaoSugestaoPrazo.escritorioId, escritorioId),
        eq(publicacaoSugestaoPrazo.publicacaoId, item.id),
      ),
    );
  if (sugestoes.length)
    await tx.insert(publicacaoSugestaoPrazo).values(
      sugestoes.map(({ id, gatilho }) => ({
        escritorioId,
        publicacaoId: item.id,
        configBuscaPrazoId: id,
        resultadoBusca: texto,
        gatilho,
        criadoEm: ctx.agora,
        criadoPor: autorProcessual(ctx),
      })),
    );
}
