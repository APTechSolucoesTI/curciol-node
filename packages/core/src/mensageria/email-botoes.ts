import { ErroNegocio } from "@curciol/shared/erros";

type Botao = { url: string; texto?: string | null; cor?: string | null };
export type BotoesEmail = { confirmar?: Botao; cancelar?: Botao };
type BotaoDefinido = { url: string; texto: string; cor: string };

function normalizar(botao: Botao, texto: string, cor: string): BotaoDefinido {
  const url = URL.parse(botao.url);
  if (
    !url ||
    !["https:", "http:"].includes(url.protocol) ||
    url.username ||
    url.password
  )
    throw new ErroNegocio(
      "email_link",
      "O link do agendamento é inválido.",
      422,
    );
  return {
    url: url.href,
    texto: [...(botao.texto?.trim() || texto)].slice(0, 60).join(""),
    cor:
      botao.cor && /^#[a-f0-9]{6}$/iu.test(botao.cor)
        ? botao.cor.toLowerCase()
        : cor,
  };
}

function tabela(documento: Document, botoes: BotaoDefinido[]) {
  const elemento = documento.createElement("table");
  elemento.setAttribute("role", "presentation");
  elemento.setAttribute("border", "0");
  elemento.setAttribute("cellpadding", "0");
  elemento.setAttribute("cellspacing", "0");
  elemento.setAttribute("style", "margin:16px 0;border-collapse:separate;");
  const linha = elemento.insertRow();
  for (const [indice, { cor, texto, url }] of botoes.entries()) {
    if (indice > 0) {
      const espaco = linha.insertCell();
      espaco.setAttribute("style", "width:12px;font-size:0;line-height:0;");
      espaco.textContent = "\u00A0";
    }
    const [r, g, b] = [1, 3, 5].map((posicao) =>
      parseInt(cor.slice(posicao, posicao + 2), 16),
    );
    const letra =
      (r * 299 + g * 587 + b * 114) / 1000 >= 128 ? "#000000" : "#ffffff";
    const celula = linha.insertCell();
    celula.setAttribute("align", "center");
    celula.setAttribute("valign", "middle");
    celula.setAttribute("bgcolor", cor);
    celula.setAttribute(
      "style",
      "border-radius:6px;background-color:" +
        cor +
        ";mso-padding-alt:12px 24px;",
    );
    const link = documento.createElement("a");
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.setAttribute(
      "style",
      "display:inline-block;padding:12px 24px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:18px;font-weight:bold;color:" +
        letra +
        ";text-decoration:none;border-radius:6px;",
    );
    const rotulo = documento.createElement("span");
    rotulo.setAttribute("style", "color:" + letra + ";text-decoration:none;");
    rotulo.textContent = texto;
    link.append(rotulo);
    celula.append(link);
  }
  return elemento;
}

export function inserirBotoesEmail(
  resultado: HTMLElement,
  prefixo: string,
  botoes: BotoesEmail,
) {
  const documento = resultado.ownerDocument;
  const confirmar =
    botoes.confirmar &&
    normalizar(botoes.confirmar, "Confirmar presença", "#2e7d32");
  const cancelar =
    botoes.cancelar &&
    normalizar(botoes.cancelar, "Cancelar agendamento", "#c62828");
  const marcas = new RegExp("(" + prefixo + "[012])", "gu");
  const daMarca = (marca: string) =>
    (marca.endsWith("0")
      ? [confirmar, cancelar]
      : [marca.endsWith("1") ? confirmar : cancelar]
    ).filter((botao) => botao !== undefined);
  const criar = (marcas: string[]) => {
    const itens = marcas.flatMap(daMarca);
    return itens.length
      ? tabela(documento, itens)
      : documento.createTextNode("");
  };
  for (const elemento of resultado.querySelectorAll("*")) {
    for (const atributo of elemento.getAttributeNames())
      if (elemento.getAttribute(atributo)?.includes(prefixo))
        elemento.removeAttribute(atributo);
  }
  for (const paragrafo of resultado.querySelectorAll("p")) {
    if ([...paragrafo.children].some((filho) => filho.tagName !== "BR"))
      continue;
    const texto = paragrafo.textContent ?? "";
    const correspondencias = texto.match(marcas);
    if (correspondencias && !texto.replace(marcas, "").trim())
      paragrafo.replaceWith(criar(correspondencias));
  }
  const walker = documento.createTreeWalker(resultado, 4);
  const nos: ChildNode[] = [];
  for (let no = walker.nextNode(); no; no = walker.nextNode())
    if (no.textContent?.includes(prefixo)) nos.push(no as ChildNode);
  for (const no of nos)
    no.replaceWith(
      ...(no.textContent ?? "")
        .split(marcas)
        .map((parte, indice) =>
          indice % 2 ? criar([parte]) : documento.createTextNode(parte),
        ),
    );
}
