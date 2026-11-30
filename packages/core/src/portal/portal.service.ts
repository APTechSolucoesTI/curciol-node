import type { Banco } from "@curciol/db";
import {
  escritorio,
  loginTentativa,
  portalAcesso,
  tokenUsoUnico,
} from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import { normalizarTelefone } from "@curciol/shared/telefone";
import { and, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { limiteAtingido } from "../acesso/limite-login.ts";
import {
  hashSenha,
  validarNovaSenha,
  verificarSenha,
} from "../acesso/senha.service.ts";
import {
  gerarToken,
  hashToken,
  tokenValido,
  type TransacaoAcesso,
} from "../acesso/token.service.ts";
import { registrarAuditoria } from "../auditoria.ts";
import { exigir } from "../autorizacao.ts";
import type { Contexto } from "../contexto.ts";
import { enfileirarMensagem } from "../mensageria/outbox.ts";
import { prepararTextoWhatsapp } from "../mensageria/template.service.ts";
import { validarDocumentoPessoa } from "../pessoas/documento.rules.ts";
import {
  consultaCredencial,
  filtroAcessoPortal,
  ipPortal,
  lerClientePortal,
  lerRepresentantePortal,
  type OrigemPortal,
} from "./portal-dados.ts";
import { criarSessaoPortal } from "./portal-sessao.ts";
import {
  revogarCredenciaisTemporariasPortal,
  tokensDoCliente,
} from "./portal-credencial.ts";

export {
  logoutPortal,
  resolverSessaoPortal,
  type SessaoPortal,
} from "./portal-sessao.ts";
export {
  listarProcessosPortal,
  listarTimelinePortal,
  obterProcessoPortal,
} from "./portal-processos.service.ts";
export {
  baixarDocumentoPortal,
  listarAgendamentosPortal,
  listarDocumentosPortal,
  obterAgendamentoPortal,
} from "./portal-registros.service.ts";

type Canal = "email" | "whatsapp";
const caminhos = {
  primeiro_acesso: "primeiro-acesso",
  redefinir_senha_portal: "redefinir-senha",
  representar_cliente_portal: "representar",
} as const;
type Finalidade = keyof typeof caminhos;
type Escopo = {
  escritorioId: bigint;
  pessoaId: bigint;
  representanteId?: bigint;
};
type EntradaLogin = OrigemPortal & {
  escritorioId: bigint;
  documento: string;
  senha: string;
};
const linkInvalido = () =>
  new ErroNegocio("link_expirado", "Este link expirou ou já foi usado.", 410);
const credenciaisInvalidas = () =>
  new ErroNegocio("credenciais_invalidas", "Usuário ou senha inválidos", 401);
const clienteInexistente = () =>
  new ErroNegocio(
    "portal_cliente_nao_encontrado",
    "Cliente não encontrado.",
    404,
  );
const instanteExpiracao = (agora: Date, horas: number) =>
  new Date(agora.getTime() + horas * 3_600_000);

export async function escritorioPorCodigoPortal(db: Banco, codigo: string) {
  const [registro] = await db
    .select({ id: escritorio.id })
    .from(escritorio)
    .where(and(eq(escritorio.codigo, codigo), isNull(escritorio.excluidoEm)))
    .limit(1);
  return registro?.id ?? 0n;
}

function validarLogin(documento: string) {
  try {
    return validarDocumentoPessoa({ cpfCnpj: documento }).cpfCnpj;
  } catch (erro) {
    if (erro instanceof ErroNegocio && erro.codigo === "documento_invalido")
      return null;
    throw erro;
  }
}

export async function loginPortal(
  db: Banco,
  entrada: EntradaLogin,
  agora = new Date(),
) {
  const documento = validarLogin(entrada.documento);
  const senha = entrada.senha.trim();
  if (!documento || !senha || senha.length > 1024) throw credenciaisInvalidas();
  const ip = ipPortal(entrada.ip);
  // PENDENCIA PEND-089: a conta é selecionada no escritório informado; o limite por CPF/CNPJ acompanha o identificador.
  const identificador = "portal:" + hashToken(documento);
  const resultado = await db.transaction(async (tx) => {
    if (await limiteAtingido(tx, identificador, ip, agora)) return null;
    const registro = await consultaCredencial(
      tx,
      entrada.escritorioId,
      documento,
    );
    const acesso = registro?.acesso;
    const valida =
      acesso?.senhaHash && acesso.senhaAlgoritmo
        ? await verificarSenha(
            {
              senhaHash: acesso.senhaHash,
              senhaAlgoritmo: acesso.senhaAlgoritmo,
              precisaRedefinir: false,
            },
            senha,
          )
        : null;
    if (!acesso || !valida?.ok) {
      if (!valida) await hashSenha(senha);
      await tx
        .insert(loginTentativa)
        .values({ identificador, ip, sucesso: false, criadoEm: agora });
      return null;
    }
    const { escritorioId, pessoaId } = acesso;
    await tx
      .update(portalAcesso)
      .set({
        ultimoAcessoEm: agora,
        ...(valida.rehash
          ? { senhaHash: valida.rehash, senhaAlgoritmo: "argon2id" as const }
          : {}),
      })
      .where(filtroAcessoPortal(escritorioId, pessoaId));
    await tx
      .delete(loginTentativa)
      .where(
        and(
          eq(loginTentativa.identificador, identificador),
          eq(loginTentativa.sucesso, false),
        ),
      );
    return criarSessaoPortal(
      tx,
      { ...entrada, ip },
      { escritorioId, pessoaId },
      agora,
    );
  });
  if (!resultado) throw credenciaisInvalidas();
  return resultado;
}

function enderecoDeEnvio(
  contato: {
    email: string | null;
    telefone: string | null;
    aceitaWhatsapp: boolean;
  },
  canal?: Canal,
) {
  const email = contato.email?.trim().toLowerCase();
  if (canal !== "whatsapp" && email && /^[^\s@]+@[^\s@]+$/.test(email))
    return { canal: "email" as const, destino: email };
  const telefone =
    contato.aceitaWhatsapp && contato.telefone
      ? normalizarTelefone(contato.telefone)
      : undefined;
  if (canal !== "email" && telefone)
    return { canal: "whatsapp" as const, destino: telefone };
  return null;
}

async function emitirLink(
  tx: TransacaoAcesso,
  escopo: Escopo,
  finalidade: Finalidade,
  destino: NonNullable<ReturnType<typeof enderecoDeEnvio>>,
  agora: Date,
) {
  const token = gerarToken();
  const link = new URL(
    "/portal/" + caminhos[finalidade] + "/" + token,
    process.env.APP_URL,
  );
  if (
    !["http:", "https:"].includes(link.protocol) ||
    link.username ||
    link.password
  )
    throw new Error("APP_URL inválida para o portal.");

  const { escritorioId, pessoaId, representanteId } = escopo;
  const [oficina] = await tx
    .select({ codigo: escritorio.codigo })
    .from(escritorio)
    .where(eq(escritorio.id, escritorioId))
    .limit(1);
  if (oficina) link.searchParams.set("escritorio", oficina.codigo);
  const tipo =
    finalidade === "redefinir_senha_portal"
      ? "Redefinição de senha do portal"
      : finalidade === "representar_cliente_portal"
        ? "Acesso do representante ao portal"
        : "Primeiro acesso ao portal";
  const horas = finalidade === "redefinir_senha_portal" ? 1 : 72;
  await tx
    .update(tokenUsoUnico)
    .set({ usadoEm: agora })
    .where(
      and(
        tokensDoCliente(escopo),
        eq(tokenUsoUnico.finalidade, finalidade),
        representanteId === undefined
          ? undefined
          : sql`${tokenUsoUnico.dados}->>'representanteId' = ${String(representanteId)}`,
      ),
    );
  await tx.insert(tokenUsoUnico).values({
    hash: hashToken(token),
    finalidade,
    pessoaId,
    expiraEm: instanteExpiracao(agora, horas),
    dados: {
      escritorioId: String(escritorioId),
      ...(representanteId === undefined
        ? {}
        : { representanteId: String(representanteId) }),
    },
  });
  const texto = prepararTextoWhatsapp(
    {
      template:
        "Acesse o Portal do Cliente pelo link abaixo. O link expira em " +
        (horas === 1 ? "uma hora." : "72 horas.") +
        "\n\n{{link_primeiro_acesso}}",
    },
    { link_primeiro_acesso: link.href },
  );
  await enfileirarMensagem(tx, {
    ...destino,
    escritorioId: Number(escritorioId),
    protegerPayload: true,
    origem: { tipo: finalidade, id: pessoaId },
    payload:
      destino.canal === "email"
        ? { assunto: tipo, texto }
        : { tipo: "texto", texto },
  });
}

export async function enviarPrimeiroAcesso(
  ctx: Contexto,
  {
    pessoaId,
    representanteId,
    canal,
  }: {
    pessoaId: bigint;
    representanteId?: bigint;
    canal?: Canal;
  },
) {
  exigir(ctx, "pessoas.clientes:enviar-acesso-portal");
  const escritorioId = BigInt(ctx.escritorioId);
  const escopo = { escritorioId, pessoaId, representanteId };
  await ctx.db.transaction(async (tx) => {
    const cliente = await lerClientePortal(tx, escritorioId, pessoaId);
    if (!cliente) throw clienteInexistente();
    const documento = validarLogin(cliente.documento ?? "");
    if (
      !documento ||
      (cliente.tipo === "PF" && documento.length !== 11) ||
      (cliente.tipo === "PJ" && documento.length !== 14)
    )
      throw new ErroNegocio(
        "portal_documento_invalido",
        "O cliente precisa de CPF ou CNPJ válido para acessar o portal.",
        422,
      );
    // PENDENCIA PEND-088: o representante recebe um link delegado, sem senha ou login independente.
    const contato =
      representanteId === undefined
        ? cliente
        : await lerRepresentantePortal(
            tx,
            escritorioId,
            pessoaId,
            representanteId,
          );
    if (!contato) throw clienteInexistente();
    const destino = enderecoDeEnvio(contato, canal);
    if (!destino)
      throw new ErroNegocio(
        "portal_sem_contato",
        "Informe um contato válido e autorizado para enviar o acesso.",
        422,
      );

    const [conta] = await tx
      .select()
      .from(portalAcesso)
      .where(filtroAcessoPortal(escritorioId, pessoaId))
      .for("update");
    if (conta && !conta.ativo)
      throw new ErroNegocio(
        "portal_acesso_inativo",
        "O acesso ao portal está inativo.",
        409,
      );
    if (conta?.senhaHash && representanteId === undefined)
      throw new ErroNegocio(
        "portal_acesso_configurado",
        "O cliente já tem senha. Ele pode usar a recuperação no portal.",
        409,
      );
    if (!conta) {
      await tx.insert(portalAcesso).values({
        escritorioId,
        pessoaId,
        login: documento,
        criadoEm: ctx.agora,
        criadoPor: BigInt(ctx.usuario.id),
      });
    } else if (conta.login !== documento) {
      await tx
        .update(portalAcesso)
        .set({
          login: documento,
          atualizadoEm: ctx.agora,
          atualizadoPor: BigInt(ctx.usuario.id),
        })
        .where(filtroAcessoPortal(escritorioId, pessoaId));
      await revogarCredenciaisTemporariasPortal(tx, escopo, ctx.agora);
    }
    const finalidade =
      representanteId === undefined
        ? "primeiro_acesso"
        : "representar_cliente_portal";
    await emitirLink(tx, escopo, finalidade, destino, ctx.agora);
    await registrarAuditoria(tx, ctx, {
      entidade: "portal_acesso",
      entidadeId: pessoaId,
      acao: "acao_especial",
      depois: {
        finalidade,
        canal: destino.canal,
        representanteId: representanteId?.toString(),
      },
    });
  });
}

export async function solicitarRedefinicaoPortal(
  db: Banco,
  entrada: { escritorioId: bigint; documento: string; ip: string },
  agora = new Date(),
) {
  const documento = validarLogin(entrada.documento);
  if (!documento) return;
  const ip = ipPortal(entrada.ip);
  const identificador = "portal-recuperacao:" + hashToken(documento);
  await db.transaction(async (tx) => {
    if (await limiteAtingido(tx, identificador, ip, agora)) return;
    await tx
      .insert(loginTentativa)
      .values({ identificador, ip, sucesso: false, criadoEm: agora });
    const registro = await consultaCredencial(
      tx,
      entrada.escritorioId,
      documento,
    );
    if (!registro?.acesso.senhaHash) return;
    const destino = enderecoDeEnvio(registro.contato);
    if (!destino) return;
    const [pendente] = await tx
      .select({ hash: tokenUsoUnico.hash })
      .from(tokenUsoUnico)
      .where(
        and(
          tokensDoCliente(registro.acesso),
          eq(tokenUsoUnico.finalidade, "redefinir_senha_portal"),
          gt(tokenUsoUnico.expiraEm, agora),
        ),
      )
      .limit(1);
    if (!pendente)
      await emitirLink(
        tx,
        registro.acesso,
        "redefinir_senha_portal",
        destino,
        agora,
      );
  });
}

function lerId(valor: unknown) {
  return typeof valor === "string" &&
    /^[1-9]\d{0,18}$/.test(valor) &&
    BigInt(valor) <= 9223372036854775807n
    ? BigInt(valor)
    : undefined;
}

async function dadosDoToken(
  tx: TransacaoAcesso,
  token: string,
  permitidas: Finalidade[],
  agora: Date,
) {
  if (!tokenValido(token)) throw linkInvalido();
  // A tabela de credenciais de uso único é global. O escopo é extraído do token autenticado.
  const filtro = and(
    eq(tokenUsoUnico.hash, hashToken(token)),
    inArray(tokenUsoUnico.finalidade, permitidas),
    isNull(tokenUsoUnico.usuarioId),
    isNull(tokenUsoUnico.usadoEm),
    gt(tokenUsoUnico.expiraEm, agora),
  );
  const [registro] = await tx.select().from(tokenUsoUnico).where(filtro);
  const escritorioId = lerId(registro?.dados.escritorioId);
  const pessoaId = registro?.pessoaId;
  if (escritorioId === undefined || pessoaId == null) throw linkInvalido();
  const cliente = await lerClientePortal(tx, escritorioId, pessoaId);
  if (!cliente) throw linkInvalido();
  const [acesso] = await tx
    .select()
    .from(portalAcesso)
    .where(filtroAcessoPortal(escritorioId, pessoaId))
    .for("update");
  if (!acesso?.ativo || acesso.login !== cliente.documento)
    throw linkInvalido();
  const representanteId = lerId(registro.dados.representanteId);
  const [consumido] = await tx
    .update(tokenUsoUnico)
    .set({ usadoEm: agora })
    .where(
      and(
        filtro,
        eq(tokenUsoUnico.pessoaId, pessoaId),
        sql`${tokenUsoUnico.dados}->>'escritorioId' = ${String(escritorioId)}`,
      ),
    )
    .returning({ hash: tokenUsoUnico.hash });
  if (!consumido) throw linkInvalido();
  return {
    acesso,
    escritorioId,
    pessoaId,
    representanteId,
    finalidade: registro.finalidade,
  };
}

export async function definirSenhaPortal(
  db: Banco,
  { token, senha: valor }: { token: string; senha: string },
  agora = new Date(),
) {
  await db.transaction(async (tx) => {
    const dados = await dadosDoToken(
      tx,
      token,
      ["primeiro_acesso", "redefinir_senha_portal"],
      agora,
    );
    const { acesso, escritorioId, pessoaId, finalidade } = dados;
    if (finalidade === "primeiro_acesso" && acesso.senhaHash)
      throw linkInvalido();
    const senha = valor.trim();
    validarNovaSenha(senha);
    await tx
      .update(portalAcesso)
      .set({
        senhaHash: await hashSenha(senha),
        senhaAlgoritmo: "argon2id",
        atualizadoEm: agora,
      })
      .where(filtroAcessoPortal(escritorioId, pessoaId));
    await revogarCredenciaisTemporariasPortal(tx, dados, agora);
  });
}

export async function aceitarRepresentacaoPortal(
  db: Banco,
  entrada: OrigemPortal & { token: string },
  agora = new Date(),
) {
  return db.transaction(async (tx) => {
    const { escritorioId, pessoaId, representanteId } = await dadosDoToken(
      tx,
      entrada.token,
      ["representar_cliente_portal"],
      agora,
    );
    if (
      representanteId === undefined ||
      !(await lerRepresentantePortal(
        tx,
        escritorioId,
        pessoaId,
        representanteId,
      ))
    )
      throw linkInvalido();
    return criarSessaoPortal(
      tx,
      entrada,
      { escritorioId, pessoaId, representanteId },
      agora,
    );
  });
}
