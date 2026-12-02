import { ErroEtl } from "../erro.ts";
import { cadastros } from "./cadastros.ts";
import { financeiro } from "./financeiro.ts";
import type { EntradaMapa } from "./tipos.ts";

export const mapas = { ...cadastros, ...financeiro };

function normalizar(nome: string) {
  return nome.trim().normalize("NFC").toLocaleLowerCase("pt-BR");
}

export function mapearLookup(
  tabela: string,
  id: bigint,
  nome: string,
  entradas: readonly EntradaMapa[],
): string | null {
  const fixos = entradas.filter(([idLegado]) => idLegado === id);
  const nomeNormalizado = normalizar(nome);
  const confirmaNome = ([, nomes]: EntradaMapa) =>
    nomes === null ||
    (typeof nomes === "string" ? [nomes] : nomes).some(
      (esperado) => normalizar(esperado) === nomeNormalizado,
    );
  const entrada = fixos.length
    ? fixos.find(confirmaNome)
    : entradas.find((item) => item[0] === null && confirmaNome(item));
  if (!entrada) {
    throw new ErroEtl(`Mapeamento incompatível ou ausente em ${tabela}/${id}.`);
  }
  return entrada[2];
}
