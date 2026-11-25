import { ApchatApiHttp } from "./api.ts";
import {
  ApchatBancoPostgres,
  type LinhaApchat,
  type OperacaoBancoApchat,
  type ValorConsultaApchat,
} from "./banco.ts";
import type { RespostaApchatHttp } from "./transporte.ts";

type RequisicaoFake = { caminho: string; dados: Record<string, unknown> };
const base = "https://apchat.example.test/integracao";

export class ApchatApiFake extends ApchatApiHttp {
  readonly requisicoes: RequisicaoFake[];
  readonly #respostas: (RespostaApchatHttp | Error)[];

  constructor() {
    const requisicoes: RequisicaoFake[] = [];
    const respostas: (RespostaApchatHttp | Error)[] = [];
    super({
      url: base,
      token: "token-ficticio",
      pausar: async () => {},
      async transporte(url, pedido) {
        requisicoes.push({
          caminho: url.href.slice(base.length),
          dados: JSON.parse(pedido.corpo),
        });
        const resposta = respostas.shift();
        if (resposta instanceof Error) throw resposta;
        return (
          resposta ?? {
            status: 200,
            corpo: JSON.stringify({
              success: true,
              data: { id: requisicoes.length },
            }),
          }
        );
      },
    });
    this.requisicoes = requisicoes;
    this.#respostas = respostas;
  }

  programar(resposta: RespostaApchatHttp | Error) {
    this.#respostas.push(resposta);
  }
}

export class ApchatBancoFake extends ApchatBancoPostgres {
  readonly consultas: {
    operacao: OperacaoBancoApchat;
    parametros: readonly ValorConsultaApchat[];
  }[];
  readonly #respostas: Map<OperacaoBancoApchat, LinhaApchat[] | Error>;

  constructor() {
    const consultas: ApchatBancoFake["consultas"] = [];
    const respostas = new Map<OperacaoBancoApchat, LinhaApchat[] | Error>();
    super({
      integracaoId: "a9877070-5d29-4ab9-8239-50699d6637d5",
      executar: (acao) =>
        acao(async (operacao, _sql, parametros = []) => {
          consultas.push({ operacao, parametros });
          const resposta = respostas.get(operacao);
          if (resposta instanceof Error) throw resposta;
          return resposta
            ? structuredClone(resposta)
            : operacao === "integracaoDaEmpresa"
              ? [{ ativa: true }]
              : [];
        }),
    });
    this.consultas = consultas;
    this.#respostas = respostas;
  }

  programar(operacao: OperacaoBancoApchat, resposta: LinhaApchat[] | Error) {
    this.#respostas.set(operacao, resposta);
  }
}
