import { principalDistinto } from "./publicacao-vinculo.service.ts";

function normalizarNumero(valor: string) {
  const [numero, sufixo] = valor.trim().split(/\/(.*)/su);
  if (sufixo && /^\d+$/u.test(sufixo.trim()))
    return numero.trim() + "/" + sufixo.trim();
  return numero.trim();
}

export function extrairNumerosPublicacao(numero: string, texto: string) {
  const n = numero.trim();
  let unico = n;
  let principal: string | null = null;
  const barra = n ? texto.indexOf(n + "/") : -1;
  if (barra >= 0) {
    const apos = texto.slice(barra + n.length + 1);
    if (!apos.startsWith("50000")) {
      const fim = apos.search(/\s/u);
      unico = n + "/" + (fim === -1 ? apos.slice(0, 2) : apos.slice(0, fim));
      principal = n;
    }
  } else {
    principal =
      /\(processo principal ([^)]+)\)/u.exec(texto)?.[1] ??
      /Nº origem: ([^;]+);/u.exec(texto)?.[1] ??
      null;
    if (principal === null && n.endsWith(".0500")) {
      const origem = /Processo de origem: ([^/]+)\/\s*(\d+)/u.exec(texto);
      if (origem)
        principal =
          origem[1].trim() +
          "/" +
          origem[2].replace(/^0+(?=\d)/u, "").padStart(2, "0");
    }
  }
  unico = normalizarNumero(unico);
  if (!unico)
    unico = normalizarNumero(/\((\d{4}\/\d{7}-\d)\)/u.exec(texto)?.[1] ?? "");
  unico = unico.replace(
    /^(\d{7})(\d{2})(\d{4})(\d)(\d{2})(\d{4})$/u,
    "$1-$2.$3.$4.$5.$6",
  );
  return {
    unico: unico || null,
    principal: principalDistinto(principal, unico),
  };
}

export function textoPublicacaoSimples(texto: string) {
  return texto.replace(/<[^<>]*>/gu, "");
}

export function limparTextoImportado(texto: string) {
  const semMarcador = texto.replaceAll('a target="_blank" href="', "");
  const corte = semMarcador.lastIndexOf('"https://');
  return textoPublicacaoSimples(
    corte < 0 ? semMarcador : semMarcador.slice(0, corte),
  );
}

export function asciiMinusculo(texto: string) {
  return texto.replace(/[A-Z]/gu, (letra) => letra.toLowerCase());
}

export function normalizarClassificacao(texto: string, palavra = false) {
  const ascii = texto.normalize("NFKD").replace(/\p{M}/gu, "");
  const limpo = ascii
    .replace(palavra ? /[^a-zA-Z\d _-]/gu : /[^a-zA-Z\d\s_-]/gu, "")
    .toLowerCase();
  return (palavra ? limpo : limpo.replace(/\s+/gu, " ")).trim();
}
