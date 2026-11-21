import type { Banco } from "@curciol/db";
import {
  pessoa,
  pessoaContato,
  pessoaEndereco,
  pessoaRepresentantesLegais,
  tipoPessoa,
} from "@curciol/db/schema";
import { and, eq, exists, inArray, isNull, or, sql } from "drizzle-orm";
import type { TransacaoFinanceira } from "../financeiro/conta.persistencia.ts";

function contatoValido(contato: typeof pessoa | typeof pessoaContato) {
  return or(
    sql`${contato.telefone} ~ '[1-9]'`,
    sql`${contato.email} ~ '.+@.+'`,
  );
}

export async function pendenciasDosClientes(
  db: Banco | TransacaoFinanceira,
  escritorioId: bigint,
  ids: bigint[],
) {
  if (!ids.length) return new Map<bigint, string[]>();
  const clientes = await db
    .select({
      registro: pessoa,
      tipo: tipoPessoa.sigla,
      endereco: sql<boolean>`${exists(
        db
          .select({ id: pessoaEndereco.id })
          .from(pessoaEndereco)
          .where(
            and(
              eq(pessoaEndereco.escritorioId, escritorioId),
              eq(pessoaEndereco.pessoaId, pessoa.id),
            ),
          ),
      )}`,
      representante: sql<boolean>`${exists(
        db
          .select({ id: pessoaRepresentantesLegais.id })
          .from(pessoaRepresentantesLegais)
          .where(
            and(
              eq(pessoaRepresentantesLegais.escritorioId, escritorioId),
              eq(pessoaRepresentantesLegais.pessoaJuridicaId, pessoa.id),
            ),
          ),
      )}`,
      contato: sql<boolean>`${or(
        contatoValido(pessoa),
        exists(
          db
            .select({ id: pessoaContato.id })
            .from(pessoaContato)
            .where(
              and(
                eq(pessoaContato.escritorioId, escritorioId),
                eq(pessoaContato.pessoaId, pessoa.id),
                contatoValido(pessoaContato),
              ),
            ),
        ),
      )}`,
    })
    .from(pessoa)
    .innerJoin(
      tipoPessoa,
      and(
        eq(tipoPessoa.escritorioId, escritorioId),
        eq(tipoPessoa.id, pessoa.tipoPessoaId),
      ),
    )
    .where(
      and(
        eq(pessoa.escritorioId, escritorioId),
        inArray(pessoa.id, ids),
        isNull(pessoa.excluidoEm),
      ),
    );
  return new Map(
    clientes.map(
      ({ registro: dados, tipo, endereco, representante, contato }) => {
        const juridica = tipo === "PJ";
        const obrigatorios: [string, unknown][] = [
          ["nome", dados.nome.trim()],
          [juridica ? "CNPJ" : "CPF", dados.cpfCnpj],
          [
            juridica ? "data de abertura" : "data de nascimento",
            dados.dtNascimentoAbertura,
          ],
          ["endereço", endereco],
          ["contato", contato],
        ];
        if (juridica) obrigatorios.push(["representante legal", representante]);
        else
          obrigatorios.push(
            ["RG/CIN", dados.rgIe],
            ["órgão emissor", dados.orgaoEmissor],
            ["nacionalidade", dados.nacionalidadeId],
            ["sexo", dados.sexoId],
            ["estado civil", dados.estadoCivilId],
          );
        return [
          dados.id,
          obrigatorios.filter(([, valor]) => !valor).map(([campo]) => campo),
        ];
      },
    ),
  );
}
