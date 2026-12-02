import {
  cidade,
  classificacoes,
  classificacoesCliente,
  classificacoesContraparte,
  classificacoesContraparteDados,
  especialidade,
  pessoa,
  pessoaEndereco,
  pessoaEspecialidade,
  pessoaGrupo,
  pessoaPapelTipo,
  pessoaRepresentantesLegais,
  tipoPessoa,
  tipoProfissional,
  usuario,
  usuarioEscritorio,
} from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import { cepPessoaValido } from "@curciol/shared/pessoas";
import { and, eq, exists, inArray, isNull } from "drizzle-orm";
import { registrarAuditoria } from "../auditoria.ts";
import type { Contexto } from "../contexto.ts";

type Transacao = Parameters<Parameters<Contexto["db"]["transaction"]>[0]>[0];
type Pessoa = typeof pessoa.$inferSelect;
const nomes = {
  profissional: "Profissional",
  cliente: "Cliente",
  fornecedor: "Fornecedor",
  representante_legal: "Representante legal",
  contraparte: "Parte contrária",
  parceiro: "Parceiro",
} as const;
export type PapelPessoa = keyof typeof nomes;

type Representante = {
  representanteId: bigint;
  descricao: string;
  principal: boolean;
};
type Endereco = {
  id?: bigint;
  cidadeId: bigint;
  cep: string;
  rua: string;
  bairro: string;
  numero: string;
  complemento?: string | null;
  principal: boolean;
};

export type DadosVinculosPessoa = {
  papel?: PapelPessoa;
  representantes?: Representante[];
  enderecos?: Endereco[];
  classificacoesIds?: bigint[];
  tipoProfissionalId?: bigint | null;
  usuarioId?: bigint;
  especialidadesIds?: bigint[];
  corProfissional?: string;
};

function invalido(codigo: string, mensagem: string): never {
  throw new ErroNegocio(codigo, mensagem, 400);
}

function naoEncontrado(mensagem: string): never {
  throw new ErroNegocio("vinculo_nao_encontrado", mensagem, 404);
}

async function vincularPapel(
  tx: Transacao,
  atual: Pessoa,
  papel: PapelPessoa,
  corProfissional?: string,
) {
  const escritorioId = atual.escritorioId;
  const conjunto: PapelPessoa[] = [papel];
  if (papel === "profissional") conjunto.push("parceiro", "fornecedor");
  if (papel === "parceiro") conjunto.push("fornecedor");
  await tx
    .insert(pessoaPapelTipo)
    .values(
      conjunto.map((codigo) => ({ escritorioId, codigo, nome: nomes[codigo] })),
    )
    .onConflictDoNothing({
      target: [pessoaPapelTipo.escritorioId, pessoaPapelTipo.codigo],
    });
  const catalogo = await tx
    .select({ id: pessoaPapelTipo.id, codigo: pessoaPapelTipo.codigo })
    .from(pessoaPapelTipo)
    .where(
      and(
        eq(pessoaPapelTipo.escritorioId, escritorioId),
        inArray(pessoaPapelTipo.codigo, conjunto),
      ),
    );
  const alvo = { escritorioId, pessoaId: atual.id };
  await tx
    .insert(pessoaGrupo)
    .values(catalogo.map((p) => ({ ...alvo, grupoId: p.id })))
    .onConflictDoNothing({
      target: [
        pessoaGrupo.escritorioId,
        pessoaGrupo.pessoaId,
        pessoaGrupo.grupoId,
      ],
    });
  if (papel === "profissional" && corProfissional !== undefined) {
    if (!/^#[0-9a-f]{6}$/i.test(corProfissional))
      invalido(
        "cor_profissional_invalida",
        "Informe uma cor válida para o profissional.",
      );
    const profissional = catalogo.find((p) => p.codigo === "profissional");
    if (profissional)
      await tx
        .update(pessoaGrupo)
        .set({ cor: corProfissional })
        .where(
          and(
            eq(pessoaGrupo.escritorioId, escritorioId),
            eq(pessoaGrupo.pessoaId, atual.id),
            eq(pessoaGrupo.grupoId, profissional.id),
          ),
        );
  }
}

export async function validarTipoProfissional(
  tx: Transacao,
  escritorioId: bigint,
  tipoId: bigint | null | undefined,
  registro: string | null,
  orgao: string | null,
  obrigatorio: boolean,
) {
  if (!tipoId) {
    if (obrigatorio)
      invalido(
        "tipo_profissional_obrigatorio",
        "Informe o tipo de profissional.",
      );
    return;
  }
  const [tipo] = await tx
    .select({ exigeRegistro: tipoProfissional.exigeRegistro })
    .from(tipoProfissional)
    .where(
      and(
        eq(tipoProfissional.escritorioId, escritorioId),
        eq(tipoProfissional.id, tipoId),
      ),
    )
    .for("key share");
  if (!tipo) naoEncontrado("Tipo de profissional não encontrado.");
  if (tipo.exigeRegistro && (!registro || !orgao))
    invalido(
      "registro_profissional_obrigatorio",
      "Informe o registro profissional e o órgão emissor.",
    );
}

async function gravarProfissional(
  tx: Transacao,
  atual: Pessoa,
  dados: DadosVinculosPessoa,
) {
  const escritorioId = atual.escritorioId;
  const [conta] = await tx
    .select({ id: usuario.id, pessoaId: usuario.pessoaId })
    .from(usuario)
    .innerJoin(usuarioEscritorio, eq(usuario.id, usuarioEscritorio.usuarioId))
    .where(
      and(
        eq(usuarioEscritorio.escritorioId, escritorioId),
        dados.usuarioId === undefined
          ? eq(usuario.pessoaId, atual.id)
          : eq(usuario.id, dados.usuarioId),
      ),
    )
    .for("update", { of: usuario });
  if (!conta) {
    if (dados.usuarioId !== undefined)
      naoEncontrado("Usuário não encontrado no escritório.");
    invalido(
      "usuario_profissional_obrigatorio",
      "Selecione o usuário do profissional.",
    );
  }
  if (conta.pessoaId !== null && conta.pessoaId !== atual.id)
    throw new ErroNegocio(
      "usuario_profissional_em_uso",
      "O usuário informado já está vinculado a outro profissional.",
      409,
    );
  if (conta.pessoaId === null) {
    const [anterior] = await tx
      .select({
        id: usuario.id,
        local: exists(
          tx
            .select({ id: usuarioEscritorio.usuarioId })
            .from(usuarioEscritorio)
            .where(
              and(
                eq(usuarioEscritorio.usuarioId, usuario.id),
                eq(usuarioEscritorio.escritorioId, escritorioId),
              ),
            ),
        ),
      })
      .from(usuario)
      .where(eq(usuario.pessoaId, atual.id))
      .for("update");
    if (anterior && !anterior.local)
      throw new ErroNegocio(
        "usuario_profissional_fora_do_escritorio",
        "O vínculo existente só pode ser trocado no escritório do usuário.",
        403,
      );
    if (anterior)
      await tx
        .update(usuario)
        .set({ pessoaId: null })
        .where(
          and(eq(usuario.pessoaId, atual.id), eq(usuario.id, anterior.id)),
        );
    await tx
      .update(usuario)
      .set({ pessoaId: atual.id })
      .where(eq(usuario.id, conta.id));
  }
  if (dados.especialidadesIds !== undefined) {
    const ids = [...new Set(dados.especialidadesIds)];
    if (ids.length > 0) {
      const locais = await tx
        .select({ id: especialidade.id })
        .from(especialidade)
        .where(
          and(
            eq(especialidade.escritorioId, escritorioId),
            inArray(especialidade.id, ids),
          ),
        );
      if (locais.length !== ids.length)
        naoEncontrado("Especialidade não encontrada.");
    }
    await tx
      .delete(pessoaEspecialidade)
      .where(
        and(
          eq(pessoaEspecialidade.escritorioId, escritorioId),
          eq(pessoaEspecialidade.pessoaId, atual.id),
        ),
      );
    if (ids.length > 0)
      await tx.insert(pessoaEspecialidade).values(
        ids.map((especialidadeId) => ({
          escritorioId,
          pessoaId: atual.id,
          especialidadeId,
        })),
      );
  }
  await vincularPapel(tx, atual, "profissional", dados.corProfissional);
}

async function gravarClassificacoes(
  tx: Transacao,
  atual: Pessoa,
  papel: PapelPessoa | undefined,
  selecionadas: bigint[] | undefined,
) {
  if (selecionadas === undefined) return;
  if (papel !== "cliente" && papel !== "contraparte")
    invalido(
      "classificacao_indisponivel",
      "O papel informado não usa classificações.",
    );
  const ids = [...new Set(selecionadas)];
  const tabela =
    papel === "cliente" ? classificacoes : classificacoesContraparteDados;
  const escritorioId = atual.escritorioId;
  if (ids.length) {
    const registros = await tx
      .select({ id: tabela.id })
      .from(tabela)
      .where(
        and(
          eq(tabela.escritorioId, escritorioId),
          inArray(tabela.id, ids),
          papel === "contraparte"
            ? isNull(classificacoesContraparteDados.excluidoEm)
            : undefined,
        ),
      )
      .orderBy(tabela.id)
      .for("key share");
    if (registros.length !== ids.length)
      naoEncontrado("Classificação não encontrada.");
  }
  const vinculo = { escritorioId, pessoaId: atual.id };
  if (papel === "cliente") {
    await tx
      .delete(classificacoesCliente)
      .where(
        and(
          eq(classificacoesCliente.escritorioId, escritorioId),
          eq(classificacoesCliente.pessoaId, atual.id),
        ),
      );
    if (ids.length)
      await tx
        .insert(classificacoesCliente)
        .values(
          ids.map((classificacoesId) => ({ ...vinculo, classificacoesId })),
        );
  } else {
    await tx
      .delete(classificacoesContraparte)
      .where(
        and(
          eq(classificacoesContraparte.escritorioId, escritorioId),
          eq(classificacoesContraparte.pessoaId, atual.id),
          isNull(classificacoesContraparte.contraparteId),
        ),
      );
    if (ids.length)
      await tx.insert(classificacoesContraparte).values(
        ids.map((classificacoesContraparteDadosId) => ({
          ...vinculo,
          classificacoesContraparteDadosId,
        })),
      );
  }
}

function exatamenteUmPrincipal(
  registros: readonly { principal: boolean }[],
  codigo: string,
  mensagem: string,
) {
  if (registros.length > 0 && registros.filter((r) => r.principal).length !== 1)
    invalido(codigo, mensagem);
}

async function gravarRepresentantes(
  tx: Transacao,
  atual: Pessoa,
  informados: Representante[],
) {
  exatamenteUmPrincipal(
    informados,
    "representante_principal_invalido",
    "Se houver representantes, selecione exatamente um como principal.",
  );
  const ids = [...new Set(informados.map((r) => r.representanteId))];
  if (ids.includes(atual.id) || informados.length !== ids.length)
    invalido(
      "representantes_invalidos",
      "Confira os representantes informados.",
    );
  const escritorioId = atual.escritorioId;
  if (ids.length) {
    const representantes = await tx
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
          eq(pessoa.escritorioId, escritorioId),
          isNull(pessoa.excluidoEm),
          inArray(pessoa.id, ids),
        ),
      );
    if (representantes.length !== ids.length)
      naoEncontrado("Representante não encontrado.");
    if (representantes.some((r) => r.tipo !== "PF"))
      invalido(
        "representante_pessoa_fisica",
        "O representante precisa ser uma pessoa física.",
      );
    for (const representante of representantes)
      await vincularPapel(tx, representante.pessoa, "representante_legal");
  }
  const entradas = informados.map((r) => ({
    ...r,
    escritorioId,
    pessoaJuridicaId: atual.id,
    descricao: r.descricao.trim(),
  }));
  if (entradas.some((r) => !r.descricao || r.descricao.length > 255))
    invalido(
      "descricao_representante_invalida",
      "Informe uma descrição válida para o vínculo.",
    );
  await tx
    .delete(pessoaRepresentantesLegais)
    .where(
      and(
        eq(pessoaRepresentantesLegais.escritorioId, escritorioId),
        eq(pessoaRepresentantesLegais.pessoaJuridicaId, atual.id),
      ),
    );
  if (entradas.length)
    await tx.insert(pessoaRepresentantesLegais).values(entradas);
}

async function gravarEnderecos(
  tx: Transacao,
  atual: Pessoa,
  informados: Endereco[],
) {
  exatamenteUmPrincipal(
    informados,
    "endereco_principal_invalido",
    "Selecione exatamente um endereço como principal.",
  );
  if (informados.length) {
    const ids = [...new Set(informados.map((e) => e.cidadeId))];
    const registros = await tx
      .select({ id: cidade.id })
      .from(cidade)
      .where(inArray(cidade.id, ids));
    if (registros.length !== ids.length)
      naoEncontrado("Cidade não encontrada.");
  }
  const escopo = and(
    eq(pessoaEndereco.escritorioId, atual.escritorioId),
    eq(pessoaEndereco.pessoaId, atual.id),
  );
  const anteriores = informados.some(({ cep }) => !cepPessoaValido.test(cep))
    ? await tx
        .select({ id: pessoaEndereco.id, cep: pessoaEndereco.cep })
        .from(pessoaEndereco)
        .where(escopo)
        .for("update")
    : [];
  const cepAnterior = new Map(anteriores.map(({ id, cep }) => [id, cep]));
  const entradas = informados.map(({ id, ...e }) => ({
    ...e,
    escritorioId: atual.escritorioId,
    pessoaId: atual.id,
    rua: e.rua.trim(),
    bairro: e.bairro.trim(),
    numero: e.numero.trim(),
    complemento: e.complemento?.trim() || null,
    cep: cepPessoaValido.test(e.cep)
      ? e.cep.replace("-", "")
      : id !== undefined &&
          cepAnterior.get(id) === e.cep &&
          cepAnterior.delete(id)
        ? e.cep
        : null,
  }));
  if (
    entradas.some(
      (e) =>
        e.cep === null ||
        !e.rua ||
        e.rua.length > 500 ||
        !e.bairro ||
        e.bairro.length > 500 ||
        !e.numero ||
        e.numero.length > 100 ||
        (e.complemento?.length ?? 0) > 500,
    )
  )
    invalido(
      "endereco_invalido",
      "Confira o CEP, a rua, o bairro e o número do endereço.",
    );
  await tx.delete(pessoaEndereco).where(escopo);
  if (entradas.length)
    await tx
      .insert(pessoaEndereco)
      .values(entradas.map((e) => ({ ...e, cep: e.cep! })));
}

export async function salvarVinculosPessoa(
  tx: Transacao,
  atual: Pessoa,
  dados: DadosVinculosPessoa,
  novo: boolean,
) {
  if (dados.papel === "profissional")
    await gravarProfissional(tx, atual, dados);
  else if (novo && dados.papel) await vincularPapel(tx, atual, dados.papel);
  await gravarClassificacoes(tx, atual, dados.papel, dados.classificacoesIds);
  if (dados.representantes !== undefined)
    await gravarRepresentantes(tx, atual, dados.representantes);
  if (dados.enderecos !== undefined)
    await gravarEnderecos(tx, atual, dados.enderecos);
}

export async function adicionarPapelPessoa(
  ctx: Contexto,
  pessoaId: bigint,
  papel: PapelPessoa,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  return ctx.db.transaction(async (tx) => {
    const [atual] = await tx
      .select()
      .from(pessoa)
      .where(
        and(
          eq(pessoa.escritorioId, escritorioId),
          eq(pessoa.id, pessoaId),
          isNull(pessoa.excluidoEm),
        ),
      )
      .for("update");
    if (!atual) naoEncontrado("Pessoa não encontrada.");
    const [anterior] = await tx
      .select({ id: pessoaGrupo.id })
      .from(pessoaGrupo)
      .innerJoin(
        pessoaPapelTipo,
        and(
          eq(pessoaPapelTipo.id, pessoaGrupo.grupoId),
          eq(pessoaPapelTipo.escritorioId, pessoaGrupo.escritorioId),
        ),
      )
      .where(
        and(
          eq(pessoaGrupo.escritorioId, escritorioId),
          eq(pessoaGrupo.pessoaId, pessoaId),
          eq(pessoaPapelTipo.codigo, papel),
        ),
      );
    if (papel === "profissional") {
      await validarTipoProfissional(
        tx,
        escritorioId,
        atual.tipoProfissionalId,
        atual.registroProfissional,
        atual.orgaoRegistroProfissional,
        true,
      );
      await gravarProfissional(tx, atual, {});
    } else await vincularPapel(tx, atual, papel);
    if (!anterior)
      await registrarAuditoria(tx, ctx, {
        entidade: "pessoa_grupo",
        entidadeId: pessoaId,
        acao: "criar",
        depois: { papel },
      });
    return { pessoaId };
  });
}
