export type Intimacao = {
  jornal: {
    nomeJornal: string;
    dataTratamento: string | null;
    dataDisponibilizacao_Publicacao: string | null;
    termoReferenciaData: string | null;
  };
  numeroUnicoProcesso: string;
  textoPublicacao: string;
  titulo: string | null;
  numeroPublicacao: string;
  numeroArquivo: string;
  cabecalho: string | null;
  rodape: string | null;
  codigoRelacionamento: string | null;
};

export type ClientePublicacoes = {
  buscar(chave: string, dia: string): Promise<Intimacao[]>;
};

function objeto(valor: unknown): Record<string, unknown> {
  if (valor === null || typeof valor !== "object" || Array.isArray(valor))
    throw new Error("Resposta de publicações inválida.");
  return valor as Record<string, unknown>;
}

function texto(valor: unknown): string | null {
  if (valor === null || valor === undefined) return null;
  if (typeof valor === "string") return valor;
  if (typeof valor === "number" && Number.isSafeInteger(valor))
    return String(valor);
  throw new Error("Campo de publicação inválido.");
}

function obrigatorio(valor: unknown) {
  const campo = texto(valor)?.trim();
  if (!campo) throw new Error("Identificação de publicação inválida.");
  return campo;
}

function intimacao(valor: unknown): Intimacao {
  const item = objeto(valor);
  const jornal = objeto(item.jornal);
  return {
    jornal: {
      nomeJornal: obrigatorio(jornal.nomeJornal),
      dataTratamento: texto(jornal.dataTratamento),
      dataDisponibilizacao_Publicacao: texto(
        jornal.dataDisponibilizacao_Publicacao,
      ),
      termoReferenciaData: texto(jornal.termoReferenciaData),
    },
    numeroUnicoProcesso: texto(item.numeroUnicoProcesso) ?? "",
    textoPublicacao: texto(item.textoPublicacao) ?? "",
    titulo: texto(item.titulo),
    numeroPublicacao: obrigatorio(item.numeroPublicacao),
    numeroArquivo: obrigatorio(item.numeroArquivo),
    cabecalho: texto(item.cabecalho),
    rodape: texto(item.rodape),
    codigoRelacionamento: texto(item.codigoRelacionamento),
  };
}

async function lerResposta(resposta: Response): Promise<Intimacao[]> {
  const limite = 16 * 1024 * 1024;
  if (!resposta.ok || Number(resposta.headers.get("content-length")) > limite) {
    await resposta.body?.cancel();
    throw new Error("Resposta de publicações indisponível.");
  }
  if (!resposta.body) throw new Error("Resposta de publicações vazia.");
  const leitor = resposta.body.getReader();
  const decoder = new TextDecoder();
  let tamanho = 0;
  let corpo = "";
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    tamanho += value.byteLength;
    if (tamanho > limite) {
      await leitor.cancel();
      throw new Error("Resposta de publicações excedeu o limite.");
    }
    corpo += decoder.decode(value, { stream: true });
  }
  const dados = objeto(JSON.parse(corpo + decoder.decode()));
  if (!Array.isArray(dados.intimacoes))
    throw new Error("A resposta não contém a lista de intimações.");
  return dados.intimacoes.map(intimacao);
}

export function criarClienteAasp(
  transporte: typeof fetch = fetch,
): ClientePublicacoes {
  return {
    async buscar(chave, dia) {
      const partes = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(dia);
      if (!partes) throw new Error("Data de consulta inválida.");
      const [, ano, mes, diaDoMes] = partes;
      const url = new URL(
        "https://intimacaoapi.aasp.org.br/api/Associado/intimacao/json",
      );
      url.searchParams.set("chave", chave);
      url.searchParams.set("data", `${diaDoMes}/${mes}/${ano}`);
      const opcoes: RequestInit = {
        redirect: "error",
        cache: "no-store",
        headers: { accept: "application/json" },
      };
      for (let tentativa = 0; tentativa < 2; tentativa++) {
        let resposta: Response;
        try {
          resposta = await transporte(url, {
            ...opcoes,
            signal: AbortSignal.timeout(12_000),
          });
        } catch {
          continue;
        }
        if (
          tentativa === 0 &&
          (resposta.status === 429 || resposta.status >= 500)
        ) {
          await resposta.body?.cancel();
          continue;
        }
        try {
          return await lerResposta(resposta);
        } catch {
          break;
        }
      }
      throw new Error("Não foi possível consultar a origem de publicações.");
    },
  };
}
