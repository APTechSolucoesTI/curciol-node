import {
  cidade,
  estado,
  classificacoes,
  classificacoesCliente,
  classificacoesContraparte,
  classificacoesContraparteDados,
  especialidade,
  estadoCivil,
  nacionalidade,
  pessoa,
  pessoaContato,
  pessoaEndereco,
  pessoaEspecialidade,
  pessoaGrupo,
  pessoaPapelTipo,
  pessoaRepresentantesLegais,
  sexo,
  situacaoProfissional,
  tipoPessoa,
  tipoProfissional,
  usuario,
  usuarioEscritorio,
} from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  getTableColumns,
  ilike,
  isNull,
  or,
  sql,
} from "drizzle-orm";
import type { Contexto } from "../contexto.ts";
import { filtroTelefonePessoa } from "./contato.service.ts";
import type { PapelPessoa } from "./vinculos.service.ts";

type Db =
  Contexto["db"] | Parameters<Parameters<Contexto["db"]["transaction"]>[0]>[0];

const colunas = {
  id: pessoa.id,
  nome: pessoa.nome,
  cpfCnpj: pessoa.cpfCnpj,
  telefone: pessoa.telefone,
  email: pessoa.email,
  tipo: tipoPessoa.sigla,
};
type Consulta = {
  page: number;
  pageSize: number;
  sort?: string;
  dir?: "asc" | "desc";
  q?: string;
  codigo?: string;
  nome?: string;
  cpfCnpj?: string;
  telefone?: string;
  email?: string;
  tipo?: "PF" | "PJ";
};

function busca(texto: string) {
  return "%" + texto.trim().replace(/[\\%_]/g, "\\$&") + "%";
}

function nomeNormalizado(nome: string) {
  return nome
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .trim()
    .replace(/\s+/g, " ")
    .toUpperCase();
}

export function filtroPapelPessoa(
  db: Db,
  escritorioId: bigint,
  papel: PapelPessoa,
) {
  return exists(
    db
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
          eq(pessoaGrupo.pessoaId, pessoa.id),
          eq(pessoaPapelTipo.codigo, papel),
        ),
      ),
  );
}

export function filtroPessoa(ctx: Contexto, id?: bigint) {
  return and(
    eq(pessoa.escritorioId, BigInt(ctx.escritorioId)),
    isNull(pessoa.excluidoEm),
    id === undefined ? undefined : eq(pessoa.id, id),
  );
}

const tipoDaPessoa = and(
  eq(tipoPessoa.id, pessoa.tipoPessoaId),
  eq(tipoPessoa.escritorioId, pessoa.escritorioId),
);

export async function listarPessoas(
  ctx: Contexto,
  papel: PapelPessoa,
  consulta: Consulta,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  const { q, codigo, nome, cpfCnpj, telefone, email, tipo, sort, dir, page, pageSize } =
    consulta;
  const porTelefone = filtroTelefonePessoa(
    ctx.db,
    escritorioId,
    telefone ?? "",
  );
  const filtro = and(
    filtroPessoa(ctx),
    filtroPapelPessoa(ctx.db, escritorioId, papel),
    codigo ? eq(pessoa.id, BigInt(codigo)) : undefined,
    q
      ? or(
          ilike(pessoa.nomeBusca, busca(nomeNormalizado(q))),
          ilike(pessoa.nome, busca(q)),
          ilike(pessoa.cpfCnpj, busca(q.replace(/\D/g, "") || q)),
          filtroTelefonePessoa(ctx.db, escritorioId, q).filtro,
          ilike(pessoa.email, busca(q)),
        )
      : undefined,
    nome
      ? or(
          ilike(pessoa.nomeBusca, busca(nomeNormalizado(nome))),
          ilike(pessoa.nome, busca(nome)),
        )
      : undefined,
    cpfCnpj
      ? ilike(pessoa.cpfCnpj, busca(cpfCnpj.replace(/\D/g, "") || cpfCnpj))
      : undefined,
    email ? ilike(pessoa.email, busca(email)) : undefined,
    porTelefone.filtro,
    tipo ? eq(tipoPessoa.sigla, tipo) : undefined,
  );
  const coluna =
    sort && Object.hasOwn(colunas, sort)
      ? colunas[sort as keyof typeof colunas]
      : pessoa.nome;
  const ordenacao = dir === "desc" ? desc(coluna) : asc(coluna);
  const soTelefone = telefone && !q && !codigo && !nome && !cpfCnpj && !email && !tipo;
  const itens = await ctx.db
    .select(colunas)
    .from(pessoa)
    .innerJoin(tipoPessoa, tipoDaPessoa)
    .where(filtro)
    .orderBy(
      ...(soTelefone
        ? [porTelefone.prioridade, ordenacao, asc(pessoa.id)]
        : [ordenacao, asc(pessoa.id)]),
    )
    .limit(pageSize)
    .offset((page - 1) * pageSize);
  const [{ total }] = await ctx.db
    .select({ total: count() })
    .from(pessoa)
    .innerJoin(tipoPessoa, tipoDaPessoa)
    .where(filtro);
  return { itens, total, page, pageSize };
}

export async function lerPessoaNoPapel(
  ctx: Contexto,
  id: bigint,
  papel: PapelPessoa,
) {
  const { fotoArquivoId, assinaturaArquivoId, idapchat, ...dados } =
    getTableColumns(pessoa);
  const [registro] = await ctx.db
    .select({
      ...dados,
      tipo: tipoPessoa.sigla,
      temFoto: sql<boolean>`${fotoArquivoId} is not null`,
      temAssinatura: sql<boolean>`${assinaturaArquivoId} is not null`,
    })
    .from(pessoa)
    .innerJoin(tipoPessoa, tipoDaPessoa)
    .where(
      and(
        filtroPessoa(ctx, id),
        filtroPapelPessoa(ctx.db, BigInt(ctx.escritorioId), papel),
      ),
    );
  if (!registro)
    throw new ErroNegocio(
      "pessoa_nao_encontrada",
      "Pessoa não encontrada neste cadastro.",
      404,
    );
  return registro;
}

export async function pessoaJaTemPapel(
  ctx: Contexto,
  id: bigint,
  papel: PapelPessoa,
) {
  const [resultado] = await ctx.db
    .select({ id: pessoa.id })
    .from(pessoa)
    .where(
      and(
        filtroPessoa(ctx, id),
        filtroPapelPessoa(ctx.db, BigInt(ctx.escritorioId), papel),
      ),
    );
  return Boolean(resultado);
}

export async function verificarPessoaAtiva(ctx: Contexto, id: bigint) {
  const [registro] = await ctx.db
    .select({ id: pessoa.id })
    .from(pessoa)
    .where(filtroPessoa(ctx, id));
  if (!registro)
    throw new ErroNegocio(
      "pessoa_nao_encontrada",
      "Pessoa não encontrada.",
      404,
    );
}

export async function detalharPessoa(
  ctx: Contexto,
  id: bigint,
  papel: PapelPessoa,
) {
  const registro = await lerPessoaNoPapel(ctx, id, papel);
  const escritorioId = BigInt(ctx.escritorioId);
  const [contatos, enderecos, representantes, extras] = await Promise.all([
    ctx.db
      .select({
        id: pessoaContato.id,
        nome: pessoaContato.nome,
        descricao: pessoaContato.descricao,
        telefone: pessoaContato.telefone,
        email: pessoaContato.email,
        principal: pessoaContato.principal,
        representanteId: pessoaContato.representanteId,
      })
      .from(pessoaContato)
      .where(
        and(
          eq(pessoaContato.escritorioId, escritorioId),
          eq(pessoaContato.pessoaId, id),
        ),
      )
      .orderBy(desc(pessoaContato.id)),
    ctx.db
      .select({
        id: pessoaEndereco.id,
        cidadeId: pessoaEndereco.cidadeId,
        cep: pessoaEndereco.cep,
        rua: pessoaEndereco.rua,
        bairro: pessoaEndereco.bairro,
        numero: pessoaEndereco.numero,
        complemento: pessoaEndereco.complemento,
        principal: pessoaEndereco.principal,
        cidade: cidade.nome,
        uf: estado.sigla,
      })
      .from(pessoaEndereco)
      .innerJoin(cidade, eq(cidade.id, pessoaEndereco.cidadeId))
      .innerJoin(estado, eq(estado.id, cidade.estadoId))
      .where(
        and(
          eq(pessoaEndereco.escritorioId, escritorioId),
          eq(pessoaEndereco.pessoaId, id),
        ),
      )
      .orderBy(asc(pessoaEndereco.id)),
    ctx.db
      .select({
        representanteId: pessoaRepresentantesLegais.representanteId,
        descricao: pessoaRepresentantesLegais.descricao,
        principal: pessoaRepresentantesLegais.principal,
        nome: pessoa.nome,
      })
      .from(pessoaRepresentantesLegais)
      .innerJoin(
        pessoa,
        and(
          eq(
            pessoa.id,
            papel === "representante_legal"
              ? pessoaRepresentantesLegais.pessoaJuridicaId
              : pessoaRepresentantesLegais.representanteId,
          ),
          eq(pessoa.escritorioId, pessoaRepresentantesLegais.escritorioId),
        ),
      )
      .where(
        and(
          eq(pessoaRepresentantesLegais.escritorioId, escritorioId),
          eq(
            papel === "representante_legal"
              ? pessoaRepresentantesLegais.representanteId
              : pessoaRepresentantesLegais.pessoaJuridicaId,
            id,
          ),
        ),
      )
      .orderBy(asc(pessoaRepresentantesLegais.id)),
    detalhesPorPapel(ctx, id, papel),
  ]);
  return { ...registro, contatos, enderecos, representantes, ...extras };
}

async function detalhesPorPapel(ctx: Contexto, id: bigint, papel: PapelPessoa) {
  const escritorioId = BigInt(ctx.escritorioId);
  if (papel === "cliente") {
    const itens = await ctx.db
      .select({ id: classificacoesCliente.classificacoesId })
      .from(classificacoesCliente)
      .where(
        and(
          eq(classificacoesCliente.escritorioId, escritorioId),
          eq(classificacoesCliente.pessoaId, id),
        ),
      );
    return { classificacoesIds: itens.map((item) => item.id) };
  }
  if (papel === "contraparte") {
    const itens = await ctx.db
      .select({
        id: classificacoesContraparte.classificacoesContraparteDadosId,
      })
      .from(classificacoesContraparte)
      .where(
        and(
          eq(classificacoesContraparte.escritorioId, escritorioId),
          eq(classificacoesContraparte.pessoaId, id),
          isNull(classificacoesContraparte.contraparteId),
        ),
      );
    return { classificacoesIds: itens.map((item) => item.id) };
  }
  if (papel !== "profissional") return {};
  const [especialidades, [conta], [cor]] = await Promise.all([
    ctx.db
      .select({ id: pessoaEspecialidade.especialidadeId })
      .from(pessoaEspecialidade)
      .where(
        and(
          eq(pessoaEspecialidade.escritorioId, escritorioId),
          eq(pessoaEspecialidade.pessoaId, id),
        ),
      ),
    ctx.db
      .select({ id: usuario.id })
      .from(usuario)
      .innerJoin(usuarioEscritorio, eq(usuarioEscritorio.usuarioId, usuario.id))
      .where(
        and(
          eq(usuarioEscritorio.escritorioId, escritorioId),
          eq(usuario.pessoaId, id),
        ),
      ),
    ctx.db
      .select({ cor: pessoaGrupo.cor })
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
          eq(pessoaGrupo.pessoaId, id),
          eq(pessoaPapelTipo.codigo, "profissional"),
        ),
      ),
  ]);
  return {
    especialidadesIds: especialidades.map((item) => item.id),
    usuarioId: conta?.id,
    corProfissional: cor?.cor,
  };
}

export async function opcoesPessoa(
  ctx: Contexto,
  papel: PapelPessoa,
  modo: "cadastro" | "cidades" | "representantes",
  q: string,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  if (modo === "cidades")
    return ctx.db
      .select({
        id: cidade.id,
        nome: sql<string>`${cidade.nome} || ' - ' || ${estado.sigla}`,
      })
      .from(cidade)
      .innerJoin(estado, eq(estado.id, cidade.estadoId))
      .where(
        and(
          isNull(cidade.excluidoEm),
          isNull(estado.excluidoEm),
          ilike(cidade.nome, busca(q)),
        ),
      )
      .orderBy(asc(cidade.nome), asc(cidade.id))
      .limit(30);
  if (modo === "representantes")
    return ctx.db
      .select({ id: pessoa.id, nome: pessoa.nome })
      .from(pessoa)
      .innerJoin(tipoPessoa, tipoDaPessoa)
      .where(
        and(
          filtroPessoa(ctx),
          eq(tipoPessoa.sigla, "PF"),
          or(
            ilike(pessoa.nomeBusca, busca(nomeNormalizado(q))),
            ilike(pessoa.nome, busca(q)),
          ),
        ),
      )
      .orderBy(asc(pessoa.nome), asc(pessoa.id))
      .limit(30);
  const [
    nacionalidades,
    sexos,
    estadosCivis,
    situacoes,
    tipos,
    especialidades,
    usuarios,
    classificacoesDisponiveis,
  ] = await Promise.all([
    ctx.db.select().from(nacionalidade).orderBy(asc(nacionalidade.nome)),
    ctx.db.select().from(sexo).orderBy(asc(sexo.nome)),
    ctx.db.select().from(estadoCivil).orderBy(asc(estadoCivil.nome)),
    papel === "cliente" || papel === "contraparte"
      ? ctx.db
          .select()
          .from(situacaoProfissional)
          .where(eq(situacaoProfissional.escritorioId, escritorioId))
          .orderBy(asc(situacaoProfissional.nome))
      : [],
    papel === "profissional"
      ? ctx.db
          .select({
            id: tipoProfissional.id,
            nome: tipoProfissional.nome,
            exigeRegistro: tipoProfissional.exigeRegistro,
          })
          .from(tipoProfissional)
          .where(
            and(
              eq(tipoProfissional.escritorioId, escritorioId),
              isNull(tipoProfissional.excluidoEm),
            ),
          )
          .orderBy(asc(tipoProfissional.nome))
      : [],
    papel === "profissional"
      ? ctx.db
          .select({ id: especialidade.id, nome: especialidade.descricao })
          .from(especialidade)
          .where(
            and(
              eq(especialidade.escritorioId, escritorioId),
              isNull(especialidade.excluidoEm),
            ),
          )
          .orderBy(asc(especialidade.descricao))
      : [],
    papel === "profissional"
      ? ctx.db
          .select({ id: usuario.id, nome: usuario.nome })
          .from(usuario)
          .innerJoin(
            usuarioEscritorio,
            eq(usuarioEscritorio.usuarioId, usuario.id),
          )
          .where(eq(usuarioEscritorio.escritorioId, escritorioId))
          .orderBy(asc(usuario.nome))
      : [],
    papel === "cliente"
      ? ctx.db
          .select({ id: classificacoes.id, nome: classificacoes.nome })
          .from(classificacoes)
          .where(
            and(
              eq(classificacoes.escritorioId, escritorioId),
              isNull(classificacoes.excluidoEm),
            ),
          )
          .orderBy(asc(classificacoes.nome))
      : papel === "contraparte"
        ? ctx.db
            .select({
              id: classificacoesContraparteDados.id,
              nome: classificacoesContraparteDados.nome,
            })
            .from(classificacoesContraparteDados)
            .where(
              and(
                eq(classificacoesContraparteDados.escritorioId, escritorioId),
                isNull(classificacoesContraparteDados.excluidoEm),
              ),
            )
            .orderBy(asc(classificacoesContraparteDados.nome))
        : [],
  ]);
  return {
    nacionalidades,
    sexos,
    estadosCivis,
    situacoes,
    tipos,
    especialidades,
    usuarios,
    classificacoes: classificacoesDisponiveis,
  };
}

export async function buscarHomonimo(ctx: Contexto, nome: string) {
  const normalizado = nome.trim().replace(/\s+/g, " ").toUpperCase();
  const [achado] = await ctx.db
    .select({ id: pessoa.id, nome: pessoa.nome })
    .from(pessoa)
    .where(and(filtroPessoa(ctx), eq(pessoa.nome, normalizado)))
    .orderBy(asc(pessoa.id))
    .limit(1);
  return achado ?? null;
}
