export type EnderecoCep = {
  cep: string;
  codigoIbge: string;
  cidade: string;
  uf: string;
  rua: string | null;
  bairro: string | null;
};

export type EmpresaCnpj = {
  cnpj: string;
  nome: string;
  telefone: string | null;
  endereco: Omit<EnderecoCep, "cep" | "codigoIbge"> & {
    cep: string | null;
    codigoIbge: string | null;
    numero: string | null;
    complemento: string | null;
  };
};

export type BrasilApi = {
  consultarCep(cep: string): Promise<EnderecoCep | null>;
  consultarCnpj(cnpj: string): Promise<EmpresaCnpj | null>;
};

export class CepNaoEncontrado extends Error {
  constructor() {
    super("CEP não encontrado.");
  }
}

type Transporte = (url: string, init: RequestInit) => Promise<Response>;

const LIMITE_BYTES = 256 * 1024;

async function lerResposta(transporte: Transporte, url: string) {
  try {
    const resposta = await transporte(url, {
      signal: AbortSignal.timeout(10_000),
      redirect: "error",
      headers: { accept: "application/json" },
    });
    if (
      !resposta.ok ||
      Number(resposta.headers.get("content-length")) > LIMITE_BYTES
    ) {
      await resposta.body?.cancel();
      return null;
    }
    if (!resposta.body) return null;
    const leitor = resposta.body.getReader();
    const decoder = new TextDecoder();
    let bytes = 0;
    let texto = "";
    for (;;) {
      const { done, value } = await leitor.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > LIMITE_BYTES) {
        await leitor.cancel();
        return null;
      }
      texto += decoder.decode(value, { stream: true });
    }
    const dados: unknown = JSON.parse(texto + decoder.decode());
    return dados && typeof dados === "object" && !Array.isArray(dados)
      ? (dados as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function texto(valor: unknown, maximo = 255) {
  return typeof valor === "string"
    ? valor.trim().slice(0, maximo) || null
    : null;
}

function digitos(valor: unknown, tamanho: number) {
  const valorTexto =
    typeof valor === "string" || typeof valor === "number" ? String(valor) : "";
  const numero = valorTexto.replace(/\D/g, "");
  return numero.length === tamanho ? numero : null;
}

export function criarBrasilApiHttp(transporte: Transporte = fetch): BrasilApi {
  return {
    async consultarCep(cep) {
      if (!/^\d{8}$/.test(cep)) return null;
      const dados = await lerResposta(
        transporte,
        "https://viacep.com.br/ws/" + cep + "/json/",
      );
      if (dados?.erro === true || dados?.erro === "true")
        throw new CepNaoEncontrado();
      if (!dados || digitos(dados.cep, 8) !== cep) return null;
      const codigoIbge = digitos(dados.ibge, 7);
      const cidade = texto(dados.localidade);
      const uf = texto(dados.uf, 2);
      if (!codigoIbge || !cidade || !uf || !/^[A-Z]{2}$/.test(uf)) return null;
      return {
        cep,
        codigoIbge,
        cidade,
        uf,
        rua: texto(dados.logradouro, 500),
        bairro: texto(dados.bairro, 500),
      };
    },
    async consultarCnpj(cnpj) {
      if (!/^\d{14}$/.test(cnpj)) return null;
      const dados = await lerResposta(
        transporte,
        "https://brasilapi.com.br/api/cnpj/v1/" + cnpj,
      );
      if (!dados || digitos(dados.cnpj, 14) !== cnpj) return null;
      const nome = texto(dados.razao_social);
      if (!nome) return null;
      return {
        cnpj,
        nome,
        telefone: texto(dados.ddd_telefone_1, 30),
        endereco: {
          cep: digitos(dados.cep, 8),
          codigoIbge: digitos(dados.codigo_municipio_ibge, 7),
          cidade: texto(dados.municipio) ?? "",
          uf: texto(dados.uf, 2) ?? "",
          rua: texto(dados.logradouro, 500),
          bairro: texto(dados.bairro, 500),
          numero: texto(dados.numero, 100),
          complemento: texto(dados.complemento, 500),
        },
      };
    },
  };
}

export function criarBrasilApiFake(
  dados: {
    ceps?: Readonly<Record<string, EnderecoCep>>;
    empresas?: Readonly<Record<string, EmpresaCnpj>>;
  } = {},
): BrasilApi {
  return {
    async consultarCep(cep) {
      return dados.ceps?.[cep] ?? null;
    },
    async consultarCnpj(cnpj) {
      return dados.empresas?.[cnpj] ?? null;
    },
  };
}
