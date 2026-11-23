import Docxtemplater from "docxtemplater";
import PizZip from "pizzip";

const blocoPhpWord = /^CLONE\d+(?:_PF|_PJ)?$/u;

export function preencherDocx(
  modelo: Buffer,
  dados: Record<string, unknown>,
  clones: Record<string, unknown[]>,
): Buffer {
  const documento = new Docxtemplater(new PizZip(modelo), {
    delimiters: { start: "${", end: "}" },
    paragraphLoop: true,
    linebreaks: true,
    errorLogging: false,
    modules: [
      {
        name: "ClonesPhpWord",
        parse(tag: string) {
          if (!blocoPhpWord.test(tag)) return null;
          return {
            type: "placeholder",
            module: "loop",
            value: tag,
            location: "start",
            expandTo: "auto",
            inverted: false,
          };
        },
      },
    ],
    parser(tag) {
      const chave = tag.trim();
      return {
        get(escopo: unknown, { meta }: Docxtemplater.DXT.ParserContext) {
          if (meta.part.module === "rawxml") return undefined;
          if (meta.part.module === "loop" && blocoPhpWord.test(chave))
            return Object.hasOwn(clones, chave) ? clones[chave] : [];
          if (
            !escopo ||
            typeof escopo !== "object" ||
            !Object.hasOwn(escopo, chave)
          )
            return undefined;
          const valor = (escopo as Record<string, unknown>)[chave];
          if (
            valor == null ||
            typeof valor === "string" ||
            typeof valor === "number" ||
            typeof valor === "boolean" ||
            typeof valor === "bigint"
          )
            return valor;
          return undefined;
        },
      };
    },
    nullGetter(parte, escopo) {
      if (parte.module || escopo.scopePath.length) return "";
      return "${" + parte.value + "}";
    },
  });
  return documento.render(dados).toBuffer({ compression: "DEFLATE" });
}
