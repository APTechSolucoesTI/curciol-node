import { exigir, temPermissao } from "@curciol/core/autorizacao";
import type { Contexto, ResolverSessao } from "@curciol/core/contexto";
import {
  adicionarPapelPessoa,
  analisarTelefonePessoa,
  baixarArquivoPessoa,
  buscarHomonimo,
  ConfirmacaoContato,
  ConfirmacaoRetiradaConsentimento,
  consultarCepCadastro,
  consultarCnpjCadastro,
  detalharPessoa,
  enviarArquivoPessoa,
  inativarPessoa,
  verificarPessoaAtiva,
  lerPessoaNoPapel,
  listarPessoas,
  opcoesPessoa,
  pessoaJaTemPapel,
  salvarPessoa,
  type DadosPessoa,
} from "@curciol/core/pessoas";
import {
  criarBrasilApiFake,
  criarBrasilApiHttp,
  type BrasilApi,
} from "@curciol/integrations/brasilapi";
import { ErroNegocio } from "@curciol/shared/erros";
import {
  arquivoPessoa,
  consultaPessoa,
  idPessoa,
  papeisPessoa,
  schemaPessoa,
  secaoPessoa,
} from "@curciol/shared/pessoas";
import { z } from "zod";
import { lerArquivoFormulario } from "./arquivos";
import { responder } from "./respostas";
import { paginacao, rota } from "./rota";

type Params = { papel: string; id?: string };
type Recursos = { params: Promise<Params> } | undefined;
type Acao = "ver" | "criar" | "editar" | "excluir";
type Papel = DadosPessoa["papel"] & string;

const filtroTexto = z.string().trim().max(120).optional();
const filtros = paginacao(
  z.object({
    codigo: idPessoa.optional(),
    nome: filtroTexto,
    cpfCnpj: filtroTexto,
    telefone: filtroTexto,
    email: filtroTexto,
    tipo: z.enum(["PF", "PJ"]).optional(),
  }),
  ["id", "nome", "cpfCnpj", "telefone", "email", "tipo"],
).refine((f) => !f.q || f.q.length <= 120, {
  path: ["q"],
  message: "Busca muito longa.",
});
const opcoes = z.strictObject({
  modo: z.enum(["cadastro", "cidades", "representantes"]).default("cadastro"),
  q: z.string().trim().max(120).default(""),
});
const arquivo = z.strictObject({ tipo: arquivoPessoa });
const numero = (valor: string | null | undefined) =>
  valor ? BigInt(valor) : valor === undefined ? undefined : null;

async function autorizar(
  ctx: Contexto,
  recursos: Recursos,
  acao: Acao | "gravar",
) {
  const params = await recursos?.params;
  if (!secaoPessoa(params?.papel))
    throw new ErroNegocio(
      "secao_nao_encontrada",
      "Cadastro não encontrado.",
      404,
    );
  const papel = papeisPessoa[params.papel];
  if (acao === "gravar") {
    if (!temPermissao(ctx, papel.programa + ":criar"))
      exigir(ctx, papel.programa + ":editar");
  } else exigir(ctx, papel.programa + ":" + acao);
  return { ...papel, id: params.id };
}

function identificador(entrada?: string) {
  const id = idPessoa.safeParse(entrada);
  if (!id.success)
    throw new ErroNegocio(
      "pessoa_nao_encontrada",
      "Pessoa não encontrada.",
      404,
    );
  return BigInt(id.data);
}

function dadosPessoa(
  entrada: z.output<typeof schemaPessoa>,
  papel: Papel,
  id?: bigint,
): DadosPessoa {
  const { enderecos, representantes, contatos, contatoDigitado, ...dados } =
    entrada;
  const paraContato = ({
    id,
    ...contato
  }: NonNullable<typeof contatoDigitado>) => ({
    ...contato,
    id: id ? BigInt(id) : undefined,
  });
  return {
    ...dados,
    papel,
    id,
    enderecos: enderecos?.map((e) => ({
      ...e,
      id: numero(e.id) ?? undefined,
      cidadeId: BigInt(e.cidadeId),
    })),
    representantes: representantes?.map((r) => ({
      ...r,
      representanteId: BigInt(r.representanteId),
    })),
    contatos: contatos?.map(paraContato),
    contatoDigitado: contatoDigitado ? paraContato(contatoDigitado) : undefined,
    usuarioId: numero(dados.usuarioId) ?? undefined,
    tipoProfissionalId: numero(dados.tipoProfissionalId),
    situacaoProfissionalId: numero(dados.situacaoProfissionalId),
    nacionalidadeId: numero(dados.nacionalidadeId),
    sexoId: numero(dados.sexoId),
    estadoCivilId: numero(dados.estadoCivilId),
    classificacoesIds: dados.classificacoesIds?.map(BigInt),
    especialidadesIds: dados.especialidadesIds?.map(BigInt),
    dtNascimentoAbertura:
      dados.dtNascimentoAbertura === "" ? null : dados.dtNascimentoAbertura,
    dtFalecimento: dados.dtFalecimento === "" ? null : dados.dtFalecimento,
  };
}

async function gravar(ctx: Contexto, dados: DadosPessoa, papel: Papel) {
  try {
    const resultado = await salvarPessoa(ctx, dados);
    if ("conflito" in resultado)
      return {
        ...resultado,
        jaTemPapel: await pessoaJaTemPapel(ctx, resultado.pessoaId, papel),
      };
    return responder(
      resultado,
      ctx.requestId,
      dados.id === undefined ? 201 : 200,
    );
  } catch (erro) {
    if (
      erro instanceof ConfirmacaoContato ||
      erro instanceof ConfirmacaoRetiradaConsentimento
    )
      return responder(
        {
          erro: {
            codigo: erro.codigo,
            mensagem: erro.message,
            dados:
              erro instanceof ConfirmacaoContato
                ? erro.dados
                : { quantidade: erro.quantidade },
          },
        },
        ctx.requestId,
        409,
      );
    throw erro;
  }
}

function dadosArquivo(request: Request, papel: Papel) {
  const tipo = arquivo.safeParse(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  if (
    !tipo.success ||
    (tipo.data.tipo === "assinatura" && papel !== "profissional")
  )
    throw new ErroNegocio("arquivo_invalido", "Tipo de arquivo inválido.", 400);
  return tipo.data.tipo;
}

export function criarApiPessoas(
  resolverSessao?: ResolverSessao,
  integracao?: BrasilApi,
) {
  const api =
    integracao ??
    (process.env.APP_ENV === "producao"
      ? criarBrasilApiHttp()
      : criarBrasilApiFake());
  return {
    listar: rota<typeof filtros, Params>(
      { permissao: null, resolverSessao, entrada: filtros },
      async (ctx, q, _, recursos) => {
        const { papel, programa } = await autorizar(ctx, recursos, "ver");
        return {
          ...(await listarPessoas(ctx, papel, q)),
          acoes: {
            criar: temPermissao(ctx, programa + ":criar"),
            editar: temPermissao(ctx, programa + ":editar"),
            excluir: temPermissao(ctx, programa + ":excluir"),
          },
        };
      },
    ),
    criar: rota<typeof schemaPessoa, Params>(
      { permissao: null, resolverSessao, entrada: schemaPessoa },
      async (ctx, entrada, _, recursos) => {
        const { papel } = await autorizar(ctx, recursos, "criar");
        return gravar(ctx, dadosPessoa(entrada, papel), papel);
      },
    ),
    ler: rota<undefined, Params>(
      { permissao: null, resolverSessao },
      async (ctx, _, __, recursos) => {
        const { papel, id } = await autorizar(ctx, recursos, "ver");
        return detalharPessoa(ctx, identificador(id), papel);
      },
    ),
    editar: rota<typeof schemaPessoa, Params>(
      { permissao: null, resolverSessao, entrada: schemaPessoa },
      async (ctx, entrada, _, recursos) => {
        const { papel, id } = await autorizar(ctx, recursos, "editar");
        return gravar(
          ctx,
          {
            ...dadosPessoa(entrada, papel, identificador(id)),
            exigirPapelExistente: true,
          },
          papel,
        );
      },
    ),
    inativar: rota<undefined, Params>(
      { permissao: null, resolverSessao },
      async (ctx, _, __, recursos) => {
        const { papel, id } = await autorizar(ctx, recursos, "excluir");
        return inativarPessoa(ctx, identificador(id), papel);
      },
    ),
    adicionar: rota<undefined, Params>(
      { permissao: null, resolverSessao },
      async (ctx, _, request, recursos) => {
        const { papel, id } = await autorizar(ctx, recursos, "criar");
        const codigo = identificador(id);
        if (papel === "profissional") {
          await verificarPessoaAtiva(ctx, codigo);
          const entrada = schemaPessoa.safeParse(
            await request.json().catch(() => null),
          );
          if (!entrada.success)
            throw new ErroNegocio(
              "entrada_invalida",
              "Confira os campos do profissional.",
              400,
            );
          return gravar(ctx, dadosPessoa(entrada.data, papel, codigo), papel);
        }
        return adicionarPapelPessoa(ctx, codigo, papel);
      },
    ),
    opcoes: rota<typeof opcoes, Params>(
      { permissao: null, resolverSessao, entrada: opcoes },
      async (ctx, q, _, recursos) => {
        const { papel } = await autorizar(ctx, recursos, "ver");
        if (q.modo !== "cadastro" && q.q.length < 3) return [];
        return opcoesPessoa(ctx, papel, q.modo, q.q);
      },
    ),
    consultar: rota<typeof consultaPessoa, Params>(
      { permissao: null, resolverSessao, entrada: consultaPessoa },
      async (ctx, entrada, _, recursos) => {
        const { papel } = await autorizar(ctx, recursos, "gravar");
        const id = entrada.id ? identificador(entrada.id) : undefined;
        if (id) await lerPessoaNoPapel(ctx, id, papel);
        switch (entrada.tipo) {
          case "cep":
            return consultarCepCadastro(ctx.db, api, entrada.valor);
          case "cnpj":
            return consultarCnpjCadastro(ctx.db, api, entrada.valor);
          case "telefone":
            return analisarTelefonePessoa(ctx, entrada.valor, id);
          case "homonimo": {
            const registro = await buscarHomonimo(ctx, entrada.valor);
            if (!registro) return null;
            const candidatas = Object.entries(papeisPessoa).filter(([, item]) =>
              temPermissao(ctx, item.programa + ":ver"),
            );
            const correspondencias = await Promise.all(
              candidatas.map(async ([secao, item]) => ({
                secao,
                preferida: item.papel === papel,
                temPapel: await pessoaJaTemPapel(ctx, registro.id, item.papel),
              })),
            );
            const acessivel =
              correspondencias.find(
                (item) => item.preferida && item.temPapel,
              ) ?? correspondencias.find((item) => item.temPapel);
            return { ...registro, secaoAcessivel: acessivel?.secao ?? null };
          }
        }
      },
    ),
    enviarArquivo: rota<undefined, Params>(
      { permissao: null, resolverSessao },
      async (ctx, _, request, recursos) => {
        const { id, papel } = await autorizar(ctx, recursos, "editar");
        const codigo = identificador(id);
        await lerPessoaNoPapel(ctx, codigo, papel);
        return enviarArquivoPessoa(
          ctx,
          codigo,
          papel,
          dadosArquivo(request, papel),
          await lerArquivoFormulario(request),
        );
      },
    ),
    baixarArquivo: rota<undefined, Params>(
      { permissao: null, resolverSessao },
      async (ctx, _, request, recursos) => {
        const { id, papel } = await autorizar(ctx, recursos, "ver");
        return baixarArquivoPessoa(
          ctx,
          identificador(id),
          papel,
          dadosArquivo(request, papel),
        );
      },
    ),
  };
}

export const apiPessoas = criarApiPessoas();
