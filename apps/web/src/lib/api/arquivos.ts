import {
  abrirArquivo,
  MAX_ARQUIVO,
  salvarArquivo,
  TIPOS_DOCUMENTO,
} from "@curciol/core/arquivos";
import type { ResolverSessao } from "@curciol/core/contexto";
import { ErroNegocio } from "@curciol/shared/erros";
import { rota } from "./rota";

const limiteMultipart = MAX_ARQUIVO + 64 * 1024;

export async function lerFormulario(request: Request): Promise<FormData> {
  const tipo = request.headers.get("content-type");
  if (
    !tipo?.toLowerCase().startsWith("multipart/form-data;") ||
    !request.body
  ) {
    throw new ErroNegocio(
      "upload_invalido",
      "Envie um arquivo no formulário",
      400,
    );
  }

  const rechacarTamanho = () =>
    new ErroNegocio(
      "tamanho_arquivo",
      "O tamanho do arquivo está fora do limite",
      422,
    );
  if (Number(request.headers.get("content-length")) > limiteMultipart)
    throw rechacarTamanho();

  const reader = request.body.getReader();
  const partes: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limiteMultipart) {
        await reader.cancel();
        throw rechacarTamanho();
      }
      partes.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  try {
    return await new Response(new Uint8Array(Buffer.concat(partes)).buffer, {
      headers: { "content-type": tipo },
    }).formData();
  } catch {
    throw new ErroNegocio("upload_invalido", "Formulário inválido", 400);
  }
}

export async function lerArquivoFormulario(request: Request) {
  const campos = Array.from((await lerFormulario(request)).entries());
  const [nome, anexo] = campos[0] ?? [];
  if (campos.length !== 1 || nome !== "arquivo" || !(anexo instanceof File)) {
    throw new ErroNegocio("upload_invalido", "Selecione um arquivo", 400);
  }
  return { nome: anexo.name, bytes: new Uint8Array(await anexo.arrayBuffer()) };
}

export function criarUploadArquivo(resolverSessao?: ResolverSessao) {
  return rota(
    { permissao: "arquivos:enviar", resolverSessao },
    async (ctx, _, request) => {
      const resultado = await salvarArquivo(ctx, {
        ...(await lerArquivoFormulario(request)),
        permitidos: TIPOS_DOCUMENTO,
        maxBytes: MAX_ARQUIVO,
      });
      return Response.json(resultado, { status: 201 });
    },
  );
}

export function criarDownloadArquivo(resolverSessao?: ResolverSessao) {
  return rota<undefined, { id: string }>(
    { permissao: "arquivos:baixar", resolverSessao },
    async (ctx, _, __, recursos) => {
      const { id } = (await recursos?.params) ?? { id: "" };
      return abrirArquivo(
        ctx,
        id,
        async (registro) =>
          ctx.usuario.isAdmin || registro.criadoPor === BigInt(ctx.usuario.id),
      );
    },
  );
}
