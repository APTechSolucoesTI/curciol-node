import DOMPurify from "isomorphic-dompurify";

const tags = "p br div span b strong i em u s strike small sub sup blockquote pre code ul ol li dl dt dd table thead tbody tfoot tr td th caption col colgroup hr h1 h2 h3 h4 h5 h6 a img font center button style".split(" ");
const atributos = "style align valign width height colspan rowspan border cellpadding cellspacing color face size dir bgcolor title alt class src".split(" ");
const bloqueados = "script iframe object embed form input select option textarea link meta base svg math title noscript template frame frameset applet audio video canvas head source track".split(" ");
const cssPerigoso = /url\s*\(|expression|@import|behavior|javascript\s*:|-moz-binding|\\/iu;
const imagemEmDados = /^data:image\/(?:png|jpe?g|gif|webp);base64,[a-z0-9+/]+={0,2}$/iu;

export function limparCorpoApmail(bruto: string | null) {
  if (!bruto) return "";
  const conteudo = DOMPurify.sanitize(bruto, {
    ALLOWED_TAGS: tags,
    ALLOWED_ATTR: atributos,
    ADD_FORBID_CONTENTS: bloqueados,
    ADD_URI_SAFE_ATTR: ["src"],
    ALLOW_ARIA_ATTR: false,
    ALLOW_DATA_ATTR: false,
    FORCE_BODY: true,
    RETURN_DOM_FRAGMENT: true,
  });
  const documento = conteudo.ownerDocument;
  for (const estilo of conteudo.querySelectorAll("style")) {
    const css = (estilo.textContent ?? "")
      .replace(/\/\*[\s\S]*?\*\//gu, "")
      .replace(/[<\\]/gu, "")
      .replace(/@import\b[^;{}]*(?:;|$)/giu, "")
      .replace(/url\s*\([^)]*\)/giu, "none");
    if (cssPerigoso.test(css)) estilo.remove();
    else estilo.textContent = css;
  }
  for (const elemento of conteudo.querySelectorAll("[style], [class], [src]")) {
    const classe = elemento.getAttribute("class");
    if (classe && !/^[\w -]{1,200}$/u.test(classe)) elemento.removeAttribute("class");
    const estilo = elemento.getAttribute("style");
    if (estilo && cssPerigoso.test(estilo)) elemento.removeAttribute("style");
    if (elemento.localName !== "img") elemento.removeAttribute("src");
  }
  for (const img of conteudo.querySelectorAll("img")) {
    const src = img.getAttribute("src")?.trim() ?? "";
    if (imagemEmDados.test(src)) continue;
    img.replaceWith(documento.createTextNode(/^https?:\/\/|^\/\//iu.test(src) ? "[imagem externa]" : "[imagem do e-mail]"));
  }
  for (const botao of conteudo.querySelectorAll("button")) {
    const texto = documento.createElement("span");
    for (const atributo of botao.attributes) texto.setAttribute(atributo.name, atributo.value);
    texto.append(...botao.childNodes);
    botao.replaceWith(texto);
  }
  const caixa = documento.createElement("div");
  caixa.append(conteudo);
  const texto = [...caixa.childNodes].filter((no) => no.nodeName !== "STYLE").some((no) => no.textContent?.trim());
  return texto || caixa.querySelector("img") ? caixa.innerHTML : "";
}

export function caminhoCaixaApmail(url: string | null | undefined) {
  if (!url || !/^\/(?!\/)/u.test(url) || /[\\\s\u0000-\u001f\u007f]/u.test(url)) return "/";
  return url;
}
