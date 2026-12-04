import {
  configuracaoApmail, limparCorpoApmail, listarConversasApmail,
  obterConversaApmail, salvarConfiguracaoApmail, usuarioApmail,
} from "@curciol/core/apmail";
import { salvarUsuariosApmail, solicitarConsultaApmail, usuariosApmail } from "@curciol/core/apmail/consultas";
import type { Contexto, ResolverSessao } from "@curciol/core/contexto";
import { idEmail } from "@curciol/shared/email";
import { ErroNegocio } from "@curciol/shared/erros";
import { z } from "zod";
import { rota } from "./rota";

type Params = { escritorio: string; recurso: string; caminho?: string[] };
const naoEncontrado = () => new ErroNegocio("apmail_recurso", "Recurso não encontrado.", 404);
const configuracao = z.strictObject({
  baseUrl: z.url({ protocol: /^https?$/u }).max(2048),
  emailIntegracao: z.email().max(255).or(z.literal("")).optional(),
  token: z.string().max(4000).regex(/^[^\r\n]*$/u).optional(),
});
const vinculos = z.strictObject({
  usuarios: z.array(z.strictObject({ id: idEmail, email: z.string().max(255), avisos: z.boolean() })).max(1000),
});
const envelope = z.strictObject({ fresco: z.boolean().optional() });

function id(valor: string) {
  const resultado = idEmail.safeParse(valor);
  if (!resultado.success || BigInt(resultado.data) > 9223372036854775807n) throw naoEncontrado();
  return BigInt(resultado.data);
}

function escopo(ctx: Contexto, params: Params | undefined) {
  if (!params || params.escritorio !== String(ctx.escritorioId)) throw naoEncontrado();
  return { db: ctx.db, escritorioId: BigInt(ctx.escritorioId), usuarioId: BigInt(ctx.usuario.id) };
}

function exigirAdmin(ctx: Contexto) {
  if (!ctx.usuario.isAdmin) throw new ErroNegocio("apmail_admin", "Você não tem permissão para esta ação.", 403);
}

async function exigirVinculo(escopo: Parameters<typeof usuarioApmail>[0]) {
  if (!await usuarioApmail(escopo)) throw new ErroNegocio("apmail_vinculo", "Usuário sem acesso ao escritório.", 403);
}

export function criarApiApmail(resolverSessao?: ResolverSessao, solicitar = solicitarConsultaApmail) {
  const lerHistorico = rota<undefined, Params>(
    { resolverSessao, permissao: "pessoas.clientes:ver" },
    async (ctx, _, __, recursos) => {
      const params = await recursos?.params;
      const base = escopo(ctx, params);
      const [pessoa, conversa] = params!.caminho!;
      const selecao = { ...base, pessoaId: id(pessoa) };
      if (!conversa) return listarConversasApmail(selecao);
      const dados = await obterConversaApmail({ ...selecao, conversaId: id(conversa) });
      return { ...dados, mensagens: dados.mensagens.map((mensagem) => ({
        ...mensagem, corpoHtml: limparCorpoApmail(mensagem.corpoHtml),
      })) };
    },
  );
  const abrirConversa = rota<undefined, Params>(
    { resolverSessao, permissao: "pessoas.clientes:ver" },
    async (ctx, _, __, recursos) => {
      const params = await recursos?.params;
      const base = escopo(ctx, params);
      const [pessoa, conversa] = params!.caminho!;
      await obterConversaApmail({ ...base, pessoaId: id(pessoa), conversaId: id(conversa) });
      return solicitar(ctx, "mensagem", pessoa + "/" + conversa);
    },
  );
  const atualizarEnvelope = rota<typeof envelope, Params>(
    { permissao: null, resolverSessao, entrada: envelope }, async (ctx, { fresco }, _, recursos) => {
      await exigirVinculo(escopo(ctx, await recursos?.params));
      return solicitar(ctx, "envelope", "", fresco);
    },
  );
  const abrirCaixa = rota<undefined, Params>({ permissao: null, resolverSessao }, async (ctx, _, __, recursos) => {
    const params = await recursos?.params;
    await exigirVinculo(escopo(ctx, params));
    const caixa = z.uuid().safeParse(params!.caminho![0]);
    if (!caixa.success) throw naoEncontrado();
    return solicitar(ctx, "caixa", caixa.data.toLowerCase());
  });
  const lerAdmin = rota<undefined, Params>({ permissao: null, resolverSessao }, async (ctx, _, __, recursos) => {
    exigirAdmin(ctx);
    const params = await recursos?.params;
    const { db, escritorioId } = escopo(ctx, params);
    if (params!.recurso === "usuarios") return usuariosApmail(db, escritorioId);
    const dados = await configuracaoApmail(db, escritorioId);
    return { baseUrl: dados?.baseUrl, emailIntegracao: dados?.emailIntegracao, tokenSalvo: Boolean(dados) };
  });
  const editarConfig = rota<typeof configuracao, Params>({ permissao: null, resolverSessao, entrada: configuracao }, async (ctx, dados, _, recursos) => {
    exigirAdmin(ctx);
    const { db, escritorioId } = escopo(ctx, await recursos?.params);
    return salvarConfiguracaoApmail(db, escritorioId, dados);
  });
  const editarVinculos = rota<typeof vinculos, Params>({ permissao: null, resolverSessao, entrada: vinculos }, async (ctx, dados, _, recursos) => {
    exigirAdmin(ctx);
    escopo(ctx, await recursos?.params);
    return salvarUsuariosApmail(ctx, dados.usuarios.map((usuario) => ({ ...usuario, id: id(usuario.id) })));
  });
  const acaoAdmin = rota<undefined, Params>({ permissao: null, resolverSessao }, async (ctx, _, __, recursos) => {
    exigirAdmin(ctx);
    const params = await recursos?.params;
    escopo(ctx, params);
    const [acao] = params!.caminho!;
    return solicitar(ctx, acao === "ligar" ? "ligar" : acao === "conferir" ? "conferir" : "teste");
  });
  const ausente = rota({ permissao: null, resolverSessao }, async () => { throw naoEncontrado(); });
  return async (request: Request, recursos: { params: Promise<Params> }) => {
    const { recurso, caminho = [] } = await recursos.params;
    const metodo = request.method;
    if (recurso === "historico") {
      if (metodo === "GET" && [1, 2].includes(caminho.length)) return lerHistorico(request, recursos);
      if (metodo === "POST" && caminho.length === 3 && caminho[2] === "abrir") return abrirConversa(request, recursos);
    }
    if (recurso === "envelope" && metodo === "POST" && !caminho.length) return atualizarEnvelope(request, recursos);
    if (recurso === "caixas" && metodo === "POST" && caminho.length === 1) return abrirCaixa(request, recursos);
    if (recurso === "configuracao" || recurso === "usuarios") {
      if (metodo === "GET" && !caminho.length) return lerAdmin(request, recursos);
      if (metodo === "PUT" && !caminho.length)
        return (recurso === "configuracao" ? editarConfig : editarVinculos)(request, recursos);
      if (metodo === "POST" && caminho.length === 1 &&
        (recurso === "configuracao" ? caminho[0] === "teste" : ["ligar", "conferir"].includes(caminho[0])))
        return acaoAdmin(request, recursos);
    }
    return ausente(request);
  };
}

export const apiApmail = criarApiApmail();
