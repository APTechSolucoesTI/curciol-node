import {
  componentesTemplateMeta,
  type TemplateMetaApchat,
} from "@curciol/integrations/apchat";

const nomes = new Set([
  "cliente",
  "data_inicial",
  "profissional",
  "profissional_foto",
  "agenda_nome",
  "estado",
  "id",
  "observacao",
  "escritorio",
  "endereco_escritorio",
  "telefone_escritorio",
  "email_escritorio",
  "link_confirmacao",
  "link_cancelamento",
  "botoes",
  "link_detalhe",
  "link_atendimento_online",
  "link_primeiro_acesso",
]);

type Componente = TemplateMetaApchat["components"][number];

export function partesMeta(componentes: readonly Componente[]) {
  const titulo =
    componentes
      .find((parte) => parte.type === "HEADER" && parte.format === "TEXT")
      ?.text?.trim() || null;
  const corpo =
    componentes.find((parte) => parte.type === "BODY")?.text?.trim() || null;
  const rodape =
    componentes.find((parte) => parte.type === "FOOTER")?.text?.trim() || null;
  const botoes =
    componentes
      .find((parte) => parte.type === "BUTTONS")
      ?.buttons?.map(({ text }) => text?.trim())
      .filter((texto): texto is string => Boolean(texto)) ?? [];
  return { titulo, corpo, rodape, botoes };
}

export function marcacoesMeta(texto?: string | null): string[] {
  return [
    ...new Set(
      Array.from(
        (texto ?? "").matchAll(/\{\{([^{}]*)\}\}/gu),
        ([, nome]) => nome,
      ),
    ),
  ];
}

export function problemaTemplateMeta(
  partes: Pick<ReturnType<typeof partesMeta>, "titulo" | "corpo" | "rodape">,
) {
  if (!partes.corpo) return "O template da Meta não tem corpo de texto.";
  const marcacoes = [partes.titulo, partes.corpo, partes.rodape].flatMap(
    marcacoesMeta,
  );
  if (marcacoes.some((nome) => /^\d+$/u.test(nome)))
    return "Use variáveis por nome na Meta, como {{cliente}}.";
  if (marcacoes.some((nome) => !/^[a-z][a-z0-9_]*$/u.test(nome)))
    return "O template da Meta tem marcações de variáveis inválidas.";
  const desconhecidas = marcacoes.filter((nome) => !nomes.has(nome));
  if (desconhecidas.length)
    return (
      "Variáveis que a Curciol não conhece: " +
      desconhecidas.map((nome) => "{{" + nome + "}}").join(", ") +
      "."
    );
  return null;
}

export function problemaComponentesMeta(componentes: unknown): string | null {
  const resultado = componentesTemplateMeta.safeParse(componentes);
  return resultado.success
    ? problemaTemplateMeta(partesMeta(resultado.data))
    : "Importe novamente os componentes do template da Meta.";
}
