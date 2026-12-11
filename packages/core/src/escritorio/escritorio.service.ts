import {
  cidade,
  escritorio,
  escritorioIntegracao,
  usuarioEscritorio,
} from "@curciol/db/schema";
import { semearAgenda } from "@curciol/db/seed/agenda";
import { semearFinanceiro } from "@curciol/db/seed/financeiro";
import { semearTemplatesPadrao } from "@curciol/db/seed/templates";
import { ErroNegocio } from "@curciol/shared/erros";
import { and, eq, isNull } from "drizzle-orm";
import {
  abrirArquivo,
  MAX_ARQUIVO,
  salvarArquivo,
} from "../arquivos/arquivo.service.ts";
import { registrarAuditoria } from "../auditoria.ts";
import type { Contexto } from "../contexto.ts";

const campos = {
  id: escritorio.id,
  codigo: escritorio.codigo,
  nome: escritorio.nome,
  cnpj: escritorio.cnpj,
  telefone: escritorio.telefone,
  email: escritorio.email,
  cep: escritorio.cep,
  cidadeId: escritorio.cidadeId,
  bairro: escritorio.bairro,
  endereco: escritorio.endereco,
  numero: escritorio.numero,
  complemento: escritorio.complemento,
  urlSistema: escritorio.urlSistema,
  cronAvisoWhatsapp: escritorio.cronAvisoWhatsapp,
  logoDocumento: escritorio.logoDocumento,
};

type Cadastro = Pick<typeof escritorio.$inferSelect, keyof typeof campos>;
type Transacao = Parameters<Parameters<Contexto["db"]["transaction"]>[0]>[0];
export type DadosEscritorio = Omit<
  Cadastro,
  "id" | "logoDocumento" | "cronAvisoWhatsapp"
> & {
  cronAvisoWhatsapp?: string | null;
};
const formatosLogo = ["png", "jpg", "jpeg"];

function dadosPublicos({ id, cidadeId, logoDocumento, ...dados }: Cadastro) {
  return {
    ...dados,
    id: String(id),
    cidadeId: String(cidadeId),
    temLogo: Boolean(logoDocumento),
  };
}
export type EscritorioDadosPublicos = ReturnType<typeof dadosPublicos>;

function naoEncontrado() {
  return new ErroNegocio(
    "escritorio_nao_encontrado",
    "Escritório não encontrado",
    404,
  );
}

function escopo(ctx: Contexto, id?: string) {
  if (id !== undefined && id !== String(ctx.escritorioId))
    throw naoEncontrado();
  return and(
    eq(escritorio.id, BigInt(ctx.escritorioId)),
    isNull(escritorio.excluidoEm),
  );
}

export async function listarEscritorios(
  ctx: Contexto,
  {
    page,
    pageSize,
    q,
    nome,
    cnpj,
    codigo,
    email,
  }: {
    page: number;
    pageSize: number;
    q?: string;
    nome?: string;
    cnpj?: string;
    codigo?: string;
    email?: string;
  },
) {
  const [registro] = await ctx.db
    .select(campos)
    .from(escritorio)
    .where(escopo(ctx));
  if (!registro) return { itens: [], total: 0, page: 1, pageSize };
  const normalizar = (texto: string) =>
    texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const busca = normalizar(q?.trim() ?? "");
  const documento = busca.replace(/\D/g, "");
  const encontro =
    [registro.nome, registro.codigo, registro.email, registro.cnpj].some(
      (valor) => normalizar(valor).includes(busca),
    ) ||
    (/^[\d./-]+$/.test(busca) &&
      documento.length > 0 &&
      registro.cnpj.includes(documento));
  const filtros = { nome, codigo, email, cnpj: cnpj?.replace(/\D/g, "") };
  const atendeFiltros = (Object.keys(filtros) as (keyof typeof filtros)[]).every(
    (coluna) => !filtros[coluna] || normalizar(registro[coluna]).includes(normalizar(filtros[coluna])),
  );
  const total = Number(encontro && atendeFiltros);
  return {
    itens: total && page === 1 ? [dadosPublicos(registro)] : [],
    total,
    page,
    pageSize,
  };
}

async function ativo(ctx: Contexto, id: string) {
  const [registro] = await ctx.db
    .select(campos)
    .from(escritorio)
    .where(escopo(ctx, id));
  if (!registro) throw naoEncontrado();
  return registro;
}

export async function verificarEscritorioAtivo(
  ctx: Contexto,
  id: string,
): Promise<void> {
  await ativo(ctx, id);
}

async function estadoIntegracoes(ctx: Contexto) {
  const linhas = await ctx.db
    .select({ tipo: escritorioIntegracao.tipo })
    .from(escritorioIntegracao)
    .where(eq(escritorioIntegracao.escritorioId, BigInt(ctx.escritorioId)));
  const integracoes = { apchat: false, apmail: false, smtp: false };
  for (const { tipo } of linhas) if (tipo !== "publicacoes") integracoes[tipo] = true;
  return integracoes;
}

export async function lerEscritorio(ctx: Contexto, id: string) {
  const registro = await ativo(ctx, id);
  return {
    ...dadosPublicos(registro),
    integracoes: await estadoIntegracoes(ctx),
  };
}
export type EscritorioDetalhe = Awaited<ReturnType<typeof lerEscritorio>>;

function codigoEmUso() {
  return new ErroNegocio(
    "codigo_escritorio_em_uso",
    "Este código de escritório já está em uso",
    409,
  );
}

async function exigirCidade(tx: Transacao, id: bigint) {
  const [encontrada] = await tx
    .select({ id: cidade.id })
    .from(cidade)
    .where(eq(cidade.id, id))
    .for("key share");
  if (!encontrada)
    throw new ErroNegocio(
      "cidade_invalida",
      "Selecione uma cidade válida",
      400,
    );
}

export async function criarEscritorio(ctx: Contexto, dados: DadosEscritorio) {
  return ctx.db.transaction(async (tx) => {
    await exigirCidade(tx, dados.cidadeId);
    const [novo] = await tx
      .insert(escritorio)
      .values({
        ...dados,
        criadoEm: ctx.agora,
        criadoPor: BigInt(ctx.usuario.id),
      })
      .onConflictDoNothing({ target: escritorio.codigo })
      .returning(campos);
    if (!novo) throw codigoEmUso();
    await semearFinanceiro(tx, novo.id);
    await semearAgenda(tx, novo.id);
    await semearTemplatesPadrao(tx, novo.id);

    await tx
      .insert(usuarioEscritorio)
      .values({ escritorioId: novo.id, usuarioId: BigInt(ctx.usuario.id) });
    await registrarAuditoria(
      tx,
      { ...ctx, escritorioId: novo.id },
      {
        entidade: "escritorio",
        entidadeId: novo.id,
        acao: "criar",
        depois: dadosPublicos(novo),
      },
    );
    return dadosPublicos(novo);
  });
}

async function atualizar(
  tx: Transacao,
  ctx: Contexto,
  id: string,
  camposAlterados: Partial<typeof escritorio.$inferInsert>,
  acao: "alterar" | "excluir",
) {
  const filtro = escopo(ctx, id);
  const [anterior] = await tx
    .select(campos)
    .from(escritorio)
    .where(filtro)
    .for("update");
  if (!anterior) throw naoEncontrado();
  if (
    camposAlterados.cidadeId !== undefined &&
    camposAlterados.cidadeId !== anterior.cidadeId
  )
    await exigirCidade(tx, camposAlterados.cidadeId);
  const [atual] = await tx
    .update(escritorio)
    .set({
      ...camposAlterados,
      atualizadoEm: ctx.agora,
      atualizadoPor: BigInt(ctx.usuario.id),
    })
    .where(filtro)
    .returning(campos);
  await registrarAuditoria(tx, ctx, {
    entidade: "escritorio",
    entidadeId: id,
    acao,
    antes: dadosPublicos(anterior),
    depois:
      acao === "alterar"
        ? dadosPublicos(atual)
        : { excluidoEm: ctx.agora.toISOString() },
  });
  return dadosPublicos(atual);
}

export async function editarEscritorio(
  ctx: Contexto,
  id: string,
  dados: DadosEscritorio,
) {
  try {
    return await ctx.db.transaction((tx) =>
      atualizar(tx, ctx, id, dados, "alterar"),
    );
  } catch (erro) {
    const causa = erro instanceof Error ? erro.cause : undefined;
    if (
      causa &&
      typeof causa === "object" &&
      "code" in causa &&
      causa.code === "23505"
    )
      throw codigoEmUso();
    throw erro;
  }
}

export async function inativarEscritorio(
  ctx: Contexto,
  id: string,
): Promise<void> {
  await ctx.db.transaction((tx) =>
    atualizar(tx, ctx, id, { excluidoEm: ctx.agora }, "excluir"),
  );
}

export async function enviarLogoEscritorio(
  ctx: Contexto,
  id: string,
  logo: { nome: string; bytes: Uint8Array },
) {
  await salvarArquivo(
    ctx,
    { ...logo, permitidos: formatosLogo, maxBytes: MAX_ARQUIVO },
    async (tx, arquivoId) => {
      await atualizar(tx, ctx, id, { logoDocumento: arquivoId }, "alterar");
    },
  );
  return lerEscritorio(ctx, id);
}

export async function baixarLogoEscritorio(ctx: Contexto, id: string) {
  const { logoDocumento } = await ativo(ctx, id);
  if (!logoDocumento)
    throw new ErroNegocio("logo_nao_encontrado", "Logo não encontrado", 404);
  return abrirArquivo(ctx, logoDocumento, async (arquivo) =>
    ["image/png", "image/jpeg"].includes(arquivo.mime),
  );
}
