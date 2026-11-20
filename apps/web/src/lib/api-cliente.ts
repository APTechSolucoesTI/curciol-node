import { cabecalhoCsrf } from "./csrf-cliente";

export class ErroApi extends Error {
  constructor(
    readonly status: number,
    mensagem: string,
    readonly campos?: Record<string, string[]>,
    readonly codigo?: string,
    readonly detalhes?: unknown,
  ) {
    super(mensagem);
  }
}

export async function requisitar<T>(
  url: string,
  opcoes?: RequestInit,
): Promise<T> {
  const metodo = opcoes?.method ?? "GET";
  const resposta = await fetch(url, {
    ...opcoes,
    cache: "no-store",
    headers: {
      ...(metodo === "GET" ? {} : cabecalhoCsrf()),
      ...(typeof opcoes?.body === "string"
        ? { "content-type": "application/json" }
        : {}),
    },
  });
  if (!resposta.ok) {
    const dados = await resposta.json().catch(() => undefined);
    throw new ErroApi(
      resposta.status,
      dados?.erro?.mensagem ?? "Não foi possível concluir a ação.",
      dados?.erro?.campos,
      dados?.erro?.codigo,
      dados?.erro?.dados,
    );
  }
  return resposta.status === 204 ? (undefined as T) : resposta.json();
}
