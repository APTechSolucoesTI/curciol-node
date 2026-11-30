import { isIP } from "node:net";
import type { Banco } from "@curciol/db";
import {
  escritorio,
  pessoa,
  pessoaRepresentantesLegais,
  portalAcesso,
  tipoPessoa,
} from "@curciol/db/schema";
import { and, eq, isNull } from "drizzle-orm";
import type { TransacaoAcesso } from "../acesso/token.service.ts";
import { filtroPapelPessoa } from "../pessoas/leitura.service.ts";

export type BancoPortal = Banco | TransacaoAcesso;
export type OrigemPortal = { ip: string; ua: string };

export const ipPortal = (ip: string) => (isIP(ip) ? ip : "0.0.0.0");

export const filtroAcessoPortal = (escritorioId: bigint, pessoaId: bigint) =>
  and(
    eq(portalAcesso.escritorioId, escritorioId),
    eq(portalAcesso.pessoaId, pessoaId),
  );

const contato = {
  id: pessoa.id,
  email: pessoa.email,
  telefone: pessoa.telefone,
  aceitaWhatsapp: pessoa.aceitaReceberMensagensWhatsapp,
};

export function clienteAtivo(db: BancoPortal, escritorioId: bigint) {
  return and(
    eq(pessoa.escritorioId, escritorioId),
    isNull(pessoa.excluidoEm),
    filtroPapelPessoa(db, escritorioId, "cliente"),
  );
}

export async function lerClientePortal(
  tx: TransacaoAcesso,
  escritorioId: bigint,
  pessoaId: bigint,
) {
  const [cliente] = await tx
    .select({ ...contato, documento: pessoa.cpfCnpj, tipo: tipoPessoa.sigla })
    .from(pessoa)
    .innerJoin(
      escritorio,
      and(eq(escritorio.id, escritorioId), isNull(escritorio.excluidoEm)),
    )
    .innerJoin(
      tipoPessoa,
      and(
        eq(tipoPessoa.escritorioId, escritorioId),
        eq(tipoPessoa.id, pessoa.tipoPessoaId),
      ),
    )
    .where(and(clienteAtivo(tx, escritorioId), eq(pessoa.id, pessoaId)))
    .for("update", { of: pessoa });
  return cliente;
}

export async function lerRepresentantePortal(
  db: BancoPortal,
  escritorioId: bigint,
  pessoaId: bigint,
  representanteId: bigint,
) {
  if (pessoaId === representanteId) return undefined;
  const [representante] = await db
    .select(contato)
    .from(pessoaRepresentantesLegais)
    .innerJoin(
      pessoa,
      and(
        eq(pessoa.escritorioId, escritorioId),
        eq(pessoa.id, pessoaRepresentantesLegais.representanteId),
        isNull(pessoa.excluidoEm),
      ),
    )
    .where(
      and(
        eq(pessoaRepresentantesLegais.escritorioId, escritorioId),
        eq(pessoaRepresentantesLegais.pessoaJuridicaId, pessoaId),
        eq(pessoaRepresentantesLegais.representanteId, representanteId),
      ),
    );
  return representante;
}

export async function consultaCredencial(
  tx: TransacaoAcesso,
  escritorioId: bigint,
  documento: string,
) {
  // A alteração de cadastro e a emissão de links também travam a pessoa antes da credencial.
  const [titular] = await tx
    .select(contato)
    .from(pessoa)
    .innerJoin(
      escritorio,
      and(eq(escritorio.id, escritorioId), isNull(escritorio.excluidoEm)),
    )
    .where(and(clienteAtivo(tx, escritorioId), eq(pessoa.cpfCnpj, documento)))
    .for("key share", { of: pessoa });
  if (!titular) return undefined;
  const [acesso] = await tx
    .select()
    .from(portalAcesso)
    .where(
      and(
        filtroAcessoPortal(escritorioId, titular.id),
        eq(portalAcesso.login, documento),
        eq(portalAcesso.ativo, true),
      ),
    )
    .for("update");
  return acesso ? { acesso, contato: titular } : undefined;
}
