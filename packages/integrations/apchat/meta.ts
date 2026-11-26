import { z } from "zod";
import type { WabaApchat } from "./banco.ts";
import { transporteApchat, type TransporteApchat } from "./transporte.ts";

const componente = z.object({
  type: z.string(),
  format: z.string().optional(),
  text: z.string().optional(),
  buttons: z.array(z.object({ text: z.string().optional() })).optional(),
});
export const componentesTemplateMeta = z.array(componente);
const templateMeta = z.object({
  id: z.string().max(64),
  name: z.string().min(1).max(512),
  status: z.string().min(1).max(30),
  language: z.string().min(1).max(20),
  category: z.string().max(30).optional(),
  parameter_format: z.enum(["NAMED", "POSITIONAL"]).optional(),
  components: componentesTemplateMeta,
});
const paginaMeta = z.object({
  data: z.array(templateMeta),
  paging: z.object({ next: z.string().optional() }).optional(),
});
export type TemplateMetaApchat = z.infer<typeof templateMeta>;

export function contaWaba(canal: WabaApchat | null) {
  if (
    !canal ||
    canal.tipo !== "waba" ||
    canal.canal_id <= 0 ||
    !canal.waba_id ||
    !/^\d{1,64}$/u.test(canal.waba_id) ||
    !canal.token?.trim() ||
    /[\r\n]/u.test(canal.token)
  )
    throw new Error(
      "A integração precisa de um canal oficial WABA com conta da Meta.",
    );
  return { ...canal, waba_id: canal.waba_id, token: canal.token };
}

export async function listarTemplatesMeta(
  canal: WabaApchat | null,
  transportar: TransporteApchat = transporteApchat,
) {
  const conta = contaWaba(canal);
  const versao =
    conta.versao && /^\d+(\.\d+)?$/u.test(conta.versao) ? conta.versao : "21.0";
  const origem = "https://graph.facebook.com";
  const primeira = new URL(
    "/v" + versao + "/" + conta.waba_id + "/message_templates",
    origem,
  );
  primeira.searchParams.set(
    "fields",
    "id,name,status,language,category,parameter_format,components",
  );
  primeira.searchParams.set("limit", "100");
  let url: URL | null = primeira;
  const templates: TemplateMetaApchat[] = [];
  for (let pagina = 0; url && pagina < 20; pagina++) {
    if (url.origin !== origem || url.username || url.password)
      throw new Error("A Meta retornou um endereço de paginação inválido.");
    let resposta;
    try {
      resposta = await transportar(url, {
        metodo: "GET",
        corpo: "",
        cabecalhos: { Authorization: "Bearer " + conta.token },
        tempoConexaoMs: 5000,
        tempoTotalMs: 20000,
      });
    } catch {
      throw new Error("A Meta não respondeu à consulta de templates.");
    }
    if (resposta.status !== 200)
      throw new Error(
        "A Meta não listou os templates: HTTP " + resposta.status + ".",
      );
    let paginaRecebida: z.infer<typeof paginaMeta>;
    try {
      paginaRecebida = paginaMeta.parse(JSON.parse(resposta.corpo));
      url = paginaRecebida.paging?.next
        ? new URL(paginaRecebida.paging.next)
        : null;
    } catch {
      throw new Error("A Meta retornou uma página de templates inválida.");
    }
    templates.push(...paginaRecebida.data);
  }
  if (url)
    throw new Error("A consulta de templates da Meta excedeu 20 páginas.");
  return templates;
}
