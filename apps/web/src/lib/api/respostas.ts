import type { ZodError } from "zod";

export function responder(
  valor: unknown,
  requestId: string,
  status = 200,
): Response {
  const headers = new Headers({
    "x-request-id": requestId,
    "cache-control": "no-store",
  });

  if (valor instanceof Response) {
    const resposta = new Response(valor.body, {
      status: valor.status,
      statusText: valor.statusText,
      headers: valor.headers,
    });
    for (const [nome, conteudo] of headers)
      resposta.headers.set(nome, conteudo);
    return resposta;
  }

  if (valor === undefined) return new Response(null, { status: 204, headers });

  headers.set("content-type", "application/json; charset=utf-8");
  const json = JSON.stringify(valor, (_, item: unknown) =>
    typeof item === "bigint" ? item.toString() : item,
  );
  return new Response(json, { status, headers });
}

export function camposInvalidos(erro: ZodError): Record<string, string[]> {
  const campos = new Map<string, string[]>();
  for (const problema of erro.issues) {
    const caminho = problema.path.map(String);
    const nomes =
      problema.code === "unrecognized_keys"
        ? problema.keys.map((chave) => [...caminho, chave].join("."))
        : [caminho.join(".") || "_"];
    for (const nome of nomes) {
      campos.set(nome, [...(campos.get(nome) ?? []), problema.message]);
    }
  }
  return Object.fromEntries(campos);
}
