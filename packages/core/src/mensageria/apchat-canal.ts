import {
  ApchatBancoPostgres,
  variantesNumeroApchat,
  type ApchatBanco,
  type WabaApchat,
} from "@curciol/integrations/apchat";
import { ErroNegocio } from "@curciol/shared/erros";
import type { ConfiguracaoApchat } from "@curciol/shared/mensageria";

export type LeituraCanal = Pick<
  ApchatBanco,
  "wabaDaIntegracao" | "ultimoTicket" | "mensagemClienteRecente"
>;
const diaEmMs = 24 * 60 * 60 * 1000;

export function idIntegracaoApchat(urlApi: string) {
  const id = new URL(urlApi).pathname.split("/").filter(Boolean).at(-1);
  return id && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu.test(id)
    ? id
    : null;
}

export function criarBancoApchat(config: ConfiguracaoApchat | null) {
  const integracaoId = config && idIntegracaoApchat(config.urlApi);
  if (!config?.urlBanco || !integracaoId)
    throw new ErroNegocio(
      "whatsapp_configuracao",
      "Confira a configuração do banco do APChat deste escritório.",
      422,
    );
  return new ApchatBancoPostgres({ integracaoId, urlBanco: config.urlBanco });
}

export async function exigirCanalWaba(banco: LeituraCanal) {
  const canal = await banco.wabaDaIntegracao();
  if (
    !canal ||
    canal.tipo !== "waba" ||
    !Number.isSafeInteger(canal.canal_id) ||
    canal.canal_id <= 0
  )
    throw new ErroNegocio(
      "whatsapp_waba",
      "Template com botões ou da Meta exige um canal oficial do WhatsApp (WABA).",
      422,
    );
  return canal;
}

export async function ticketParaBotoes(
  banco: LeituraCanal,
  destino: string,
  agora: Date,
  canalVerificado?: WabaApchat,
) {
  const canal = canalVerificado ?? (await exigirCanalWaba(banco));
  const variantes = variantesNumeroApchat(destino);
  const ticketId = await banco.ultimoTicket(variantes, canal.canal_id);
  if (ticketId == null) return null;
  const desde = new Date(agora.getTime() - diaEmMs).toISOString();
  return (await banco.mensagemClienteRecente(
    variantes,
    canal.canal_id,
    desde,
    agora.toISOString(),
  ))
    ? ticketId
    : null;
}
