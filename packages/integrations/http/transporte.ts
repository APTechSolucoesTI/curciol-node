import { request as requisitarHttp } from "node:http";
import { request as requisitarHttps } from "node:https";

export type PedidoHttp = {
  metodo: "POST" | "GET";
  cabecalhos: Record<string, string>;
  corpo: string;
  tempoConexaoMs: number;
  tempoTotalMs: number;
};

export type RespostaHttp = {
  status: number;
  corpo: string;
  retryAfter?: string;
};
export type TransporteHttp = (
  url: URL,
  pedido: PedidoHttp,
) => Promise<RespostaHttp>;

export const transporteHttp: TransporteHttp = (url, pedido) => {
  const https = url.protocol === "https:";
  const requisitar = https ? requisitarHttps : requisitarHttp;
  return new Promise((resolver, rejeitar) => {
    const requisicao = requisitar(url, {
      method: pedido.metodo,
      headers: {
        ...pedido.cabecalhos,
        ...(pedido.metodo === "POST" && {
          "Content-Length": String(Buffer.byteLength(pedido.corpo)),
        }),
      },
    });
    const conexao = setTimeout(
      () => requisicao.destroy(new Error("Tempo de conexão excedido.")),
      pedido.tempoConexaoMs,
    );
    const total = setTimeout(
      () => requisicao.destroy(new Error("Tempo da requisição excedido.")),
      pedido.tempoTotalMs,
    );
    const limpar = () => {
      clearTimeout(conexao);
      clearTimeout(total);
    };
    const falhou = (erro: Error) => {
      limpar();
      rejeitar(erro);
    };
    requisicao.once("socket", (socket) => {
      if (!socket.connecting) clearTimeout(conexao);
      else
        socket.once(https ? "secureConnect" : "connect", () =>
          clearTimeout(conexao),
        );
    });
    requisicao.once("error", falhou);
    requisicao.once("response", (resposta) => {
      clearTimeout(conexao);
      const partes: Buffer[] = [];
      let tamanho = 0;
      resposta.once("error", falhou);
      resposta.on("data", (parte: Buffer) => {
        tamanho += parte.length;
        if (tamanho > 8 * 1024 * 1024) {
          resposta.destroy(new Error("Resposta HTTP excede o limite."));
          return;
        }
        partes.push(parte);
      });
      resposta.once("end", () => {
        limpar();
        const retryAfter = resposta.headers["retry-after"];
        resolver({
          status: resposta.statusCode ?? 0,
          corpo: Buffer.concat(partes).toString("utf8"),
          ...(retryAfter ? { retryAfter } : {}),
        });
      });
    });
    requisicao.end(pedido.corpo);
  });
};
