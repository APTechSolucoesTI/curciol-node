import { exigir, temPermissao } from "@curciol/core/autorizacao";
import { lerDetalheAgendamento } from "@curciol/core/agenda/leitura";
import type { Contexto, ResolverSessao } from "@curciol/core/contexto";
import {
  baixarAnexoEmail, carregarConfiguracaoSmtp, consultarAssinaturaSmtp, consultarEmailAgendamento, consultarExtrasTemplateEmail,
  consultarHistoricoEmail, enfileirarEmailAgendamento, enfileirarTesteSmtp, preverEmailAgendamento,
  removerAssinaturaSmtp, salvarAnexoEmail, salvarAssinaturaEmail, salvarSmtpComAssinatura,
} from "@curciol/core/email";
import { editarSmtp, enviarEmail, idEmail } from "@curciol/shared/email";
import { ErroNegocio } from "@curciol/shared/erros";
import { z } from "zod";
import { lerArquivoFormulario, lerFormulario } from "./arquivos";
import { rota } from "./rota";

type Params = { escritorio: string; recurso: string; caminho?: string[] };
type RotaEmail = { params: Promise<Params> };
const naoEncontrada = () => new ErroNegocio("email_recurso", "Recurso não encontrado.", 404);

function escopo(ctx: Contexto, params: Params | undefined) {
  if (!params || params.escritorio !== String(ctx.escritorioId)) throw naoEncontrada();
  return params.caminho ?? [];
}

function id(valor: string | undefined) {
  const resultado = idEmail.safeParse(valor);
  if (!resultado.success) throw naoEncontrada();
  const numero = BigInt(resultado.data);
  if (numero > 9223372036854775807n) throw naoEncontrada();
  return numero;
}

function temAgenda(ctx: Contexto, acao: "ver" | "editar") {
  return temPermissao(ctx, "agendamentos:" + acao) || temPermissao(ctx, "agenda:" + acao);
}

async function autorizarAgendamento(ctx: Contexto, params: Params | undefined, acao: "ver" | "editar") {
  if (!temAgenda(ctx, acao)) exigir(ctx, "agendamentos:" + acao);
  const [agendamento, ...caminho] = escopo(ctx, params);
  const agendamentoId = id(agendamento);
  const detalhe = await lerDetalheAgendamento(ctx, agendamentoId);
  if (acao === "editar" && !detalhe.podeEditarAgenda)
    throw new ErroNegocio("sem_permissao", "Você não pode editar este agendamento.", 403);
  return { agendamentoId, caminho, podeEditar: detalhe.podeEditarAgenda && temAgenda(ctx, "editar") };
}

async function configuracaoSalva(ctx: Contexto) {
  try {
    return await carregarConfiguracaoSmtp(ctx.db, BigInt(ctx.escritorioId));
  } catch (erro) {
    if (erro instanceof ErroNegocio && erro.codigo === "smtp_nao_configurado") return null;
    throw erro;
  }
}

export function criarApiEmail(resolverSessao?: ResolverSessao) {
  const consultar = rota<undefined, Params>(
    { permissao: null, resolverSessao },
    async (ctx, _, __, recursos) => {
      const { agendamentoId, podeEditar } = await autorizarAgendamento(ctx, await recursos?.params, "ver");
      return { ...await consultarEmailAgendamento(ctx, agendamentoId), podeEditar };
    },
  );
  const enviar = rota<typeof enviarEmail, Params>(
    { permissao: null, resolverSessao, entrada: enviarEmail },
    async (ctx, dados, _, recursos) => {
      const { agendamentoId, caminho: [acao] } = await autorizarAgendamento(ctx, await recursos?.params, "editar");
      const entrada = {
        ...dados, agendamentoId, templateId: dados.templateId ? id(dados.templateId) : undefined,
        manual: dados.manual ? {
          ...dados.manual,
          assinaturaVersaoId: dados.manual.assinaturaVersaoId ? id(dados.manual.assinaturaVersaoId) : undefined,
        } : undefined,
        usuarioId: BigInt(ctx.usuario.id),
        enviarEm: dados.enviarEm ? new Date(dados.enviarEm) : undefined,
      };
      if (acao === "previa") return preverEmailAgendamento(ctx, entrada);
      const saidaId = await enfileirarEmailAgendamento(ctx.db, BigInt(ctx.escritorioId), entrada, ctx.agora);
      return { id: saidaId };
    },
  );
  const anexar = rota<undefined, Params>(
    { permissao: null, resolverSessao },
    async (ctx, _, request, recursos) => {
      const { caminho: [tipo] } = await autorizarAgendamento(ctx, await recursos?.params, "editar");
      if (tipo === "assinatura") {
        const config = await carregarConfiguracaoSmtp(ctx.db, BigInt(ctx.escritorioId));
        const versao = await salvarAssinaturaEmail(ctx, config.emailRemetente, await lerArquivoFormulario(request), "avulsa");
        return { id: versao.id };
      }
      return salvarAnexoEmail(ctx, await lerArquivoFormulario(request));
    },
  );
  const baixar = rota<undefined, Params>(
    { permissao: null, resolverSessao },
    async (ctx, _, __, recursos) => {
      const { agendamentoId, caminho: [, mensagemId, arquivoId] } = await autorizarAgendamento(ctx, await recursos?.params, "ver");
      if (!z.uuid().safeParse(arquivoId).success) throw naoEncontrada();
      return baixarAnexoEmail(ctx, agendamentoId, id(mensagemId), arquivoId!);
    },
  );
  const lerHistorico = rota<undefined, Params>(
    { permissao: null, resolverSessao },
    async (ctx, _, __, recursos) => {
      const { agendamentoId, caminho: [, mensagemId] } = await autorizarAgendamento(ctx, await recursos?.params, "ver");
      return consultarHistoricoEmail(ctx, agendamentoId, id(mensagemId));
    },
  );
  const lerSmtp = rota<undefined, Params>(
    { resolverSessao, permissao: "escritorios:ver" },
    async (ctx, _, __, recursos) => {
      escopo(ctx, await recursos?.params);
      const dados = await configuracaoSalva(ctx);
      if (!dados) return { smtp: null };
      const { senha, ...smtp } = dados;
      return { smtp, senhaSalva: Boolean(senha), assinatura: await consultarAssinaturaSmtp(ctx, smtp.emailRemetente) };
    },
  );
  const editar = rota<undefined, Params>(
    { resolverSessao, permissao: "escritorios:editar" },
    async (ctx, _, request, recursos) => {
      escopo(ctx, await recursos?.params);
      let dados: unknown;
      let anexo: File | undefined;
      try {
        if (request.headers.get("content-type")?.toLowerCase().startsWith("multipart/form-data;")) {
          const campos = [...(await lerFormulario(request)).entries()];
          const config = campos.find(([campo]) => campo === "config")?.[1];
          const arquivo = campos.find(([campo]) => campo === "assinatura")?.[1];
          if (campos.length !== 2 || typeof config !== "string" || !(arquivo instanceof File))
            throw new ErroNegocio("smtp_formulario", "Envie a configuração e um arquivo de assinatura.", 400);
          dados = JSON.parse(config);
          anexo = arquivo;
        } else {
          dados = await request.json();
        }
      } catch (erro) {
        if (erro instanceof ErroNegocio) throw erro;
        throw new ErroNegocio("entrada_invalida", "Configuração SMTP inválida.", 400);
      }
      const entrada = editarSmtp.safeParse(dados);
      if (!entrada.success) throw new ErroNegocio("entrada_invalida", "Confira os dados da configuração SMTP.", 400);
      const senha = entrada.data.senha || (await configuracaoSalva(ctx))?.senha;
      if (!senha) throw new ErroNegocio("smtp_senha", "Informe a senha do SMTP.", 422);
      const upload = anexo ? { nome: anexo.name, bytes: new Uint8Array(await anexo.arrayBuffer()) } : undefined;
      await salvarSmtpComAssinatura(ctx, { ...entrada.data, senha }, upload);
    },
  );
  const testeSchema = z.strictObject({ destino: z.email().max(255).optional() });
  const testar = rota<typeof testeSchema, Params>(
    { resolverSessao, permissao: "escritorios:editar", entrada: testeSchema },
    async (ctx, { destino }, _, recursos) => {
      escopo(ctx, await recursos?.params);
      const id = await enfileirarTesteSmtp(ctx, destino);
      return { id };
    },
  );
  const consultarExtras = rota<undefined, Params>(
    { resolverSessao, permissao: "configuracoes-apchat-templates:ver" },
    async (ctx, _, __, recursos) => {
      const [template] = escopo(ctx, await recursos?.params);
      return consultarExtrasTemplateEmail(ctx, id(template));
    },
  );
  const anexarTemplate = rota<undefined, Params>(
    { permissao: null, resolverSessao },
    async (ctx, _, request, recursos) => {
      if (!temPermissao(ctx, "configuracoes-apchat-templates:criar") &&
          !temPermissao(ctx, "configuracoes-apchat-templates:editar"))
        throw new ErroNegocio("sem_permissao", "Você não tem permissão para esta ação.", 403);
      const [tipo] = escopo(ctx, await recursos?.params);
      if (tipo === "anexos") return salvarAnexoEmail(ctx, await lerArquivoFormulario(request));
      const config = await carregarConfiguracaoSmtp(ctx.db, BigInt(ctx.escritorioId));
      const versao = await salvarAssinaturaEmail(ctx, config.emailRemetente, await lerArquivoFormulario(request), "avulsa");
      return { id: versao.id };
    },
  );
  const assinatura = rota<undefined, Params>(
    { resolverSessao, permissao: "escritorios:editar" },
    async (ctx, _, request, recursos) => {
      escopo(ctx, await recursos?.params);
      if (!ctx.usuario.isAdmin)
        throw new ErroNegocio("email_assinatura_permissao", "Somente o administrador pode alterar a assinatura.", 403);
      const smtp = await carregarConfiguracaoSmtp(ctx.db, BigInt(ctx.escritorioId));
      if (request.method === "DELETE") return removerAssinaturaSmtp(ctx, smtp.emailRemetente);
      await salvarAssinaturaEmail(ctx, smtp.emailRemetente, await lerArquivoFormulario(request));
    },
  );
  const ausente = rota({ permissao: null, resolverSessao }, async () => { throw naoEncontrada(); });

  return async (request: Request, recursos: RotaEmail) => {
    const { recurso, caminho = [] } = await recursos.params;
    const metodo = request.method;
    if (recurso === "agendamentos") {
      if (caminho.length === 1 && metodo === "GET") return consultar(request, recursos);
      if (metodo === "POST") {
        if (caminho.length === 1 || (caminho.length === 2 && caminho[1] === "previa"))
          return enviar(request, recursos);
        if (caminho.length === 2 && ["anexos", "assinatura"].includes(caminho[1])) return anexar(request, recursos);
      }
      if (metodo === "GET" && caminho.length === 4 && caminho[1] === "anexos")
        return baixar(request, recursos);
      if (metodo === "GET" && caminho.length === 3 && caminho[1] === "historico")
        return lerHistorico(request, recursos);
    }
    if (recurso === "smtp") {
      if (!caminho.length && metodo === "GET") return lerSmtp(request, recursos);
      if (!caminho.length && metodo === "PUT") return editar(request, recursos);
      if (caminho.length === 1 && caminho[0] === "teste" && metodo === "POST")
        return testar(request, recursos);
      if (caminho.length === 1 && caminho[0] === "assinatura" && ["POST", "DELETE"].includes(metodo))
        return assinatura(request, recursos);
    }
    if (recurso === "templates" && caminho.length === 1) {
      if (metodo === "GET") return consultarExtras(request, recursos);
      if (metodo === "POST" && ["anexos", "assinatura"].includes(caminho[0])) return anexarTemplate(request, recursos);
    }
    return ausente(request);
  };
}

export const apiEmail = criarApiEmail();
