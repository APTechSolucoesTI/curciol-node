import type { MensagemBancoApchat } from "@curciol/integrations/apchat";
import { linhasTemplate, respostaComparavel } from "./template.service.ts";

type OpcoesResposta = {
  respostasConfirmar: string | null;
  respostasCancelar: string | null;
  ignorarMaiusculas: boolean;
};
type Envio = {
  id?: string | null;
  texto?: string | null;
  templateMeta?: string | null;
};
type Conversa = OpcoesResposta & {
  numero: string;
  mensagens: readonly MensagemBancoApchat[];
  envios: readonly Envio[];
};
type Decisao = {
  numero: string;
  idExterno: string;
  tipo: "SIM" | "NAO" | "ATENDENTE";
  texto: string;
  instante: Date;
};

function semAssinatura(texto: string) {
  return texto.replace(/^\s*\*[^*\r\n]{1,80}\*:\s*/u, "").trim();
}

export function classificarRespostaWhatsapp(
  texto: string,
  opcoes: OpcoesResposta,
  tipoMensagem?: unknown,
): "SIM" | "NAO" | null {
  const ignorar =
    opcoes.ignorarMaiusculas ||
    tipoMensagem === "button" ||
    tipoMensagem === "interactive";
  const recebido = respostaComparavel(semAssinatura(texto), ignorar);
  if (!recebido) return null;
  const corresponde = (respostas: string | null) =>
    linhasTemplate(respostas).some(
      (resposta) => respostaComparavel(resposta, ignorar) === recebido,
    );
  if (corresponde(opcoes.respostasConfirmar)) return "SIM";
  return corresponde(opcoes.respostasCancelar) ? "NAO" : null;
}

function normalizarTextoEnviado(texto: string) {
  return semAssinatura(texto)
    .replace(/^Body:\s*([\s\S]*),\s*Btn1:.*$/u, "$1")
    .replace(/\n\n(?:\[[^\]\n]+\]\s*)+$/u, "")
    .trim();
}

function pertenceACurciol(
  mensagem: MensagemBancoApchat,
  texto: string,
  envios: readonly Envio[],
) {
  if (
    envios.some(
      (envio) =>
        envio.id &&
        (envio.id === String(mensagem.id) || envio.id === mensagem.messageId),
    )
  )
    return true;
  const corpo = normalizarTextoEnviado(texto);
  if (!corpo) return false;
  return envios.some(
    (envio) =>
      (envio.texto && normalizarTextoEnviado(envio.texto) === corpo) ||
      (mensagem.mediaType === "templates" &&
        envio.templateMeta &&
        envio.templateMeta.trim() === corpo),
  );
}

function compararId(a: string, b: string) {
  return a.localeCompare(b, "en", { numeric: true });
}

export function decidirConversaWhatsapp(conversa: Conversa): Decisao | null {
  const linhaDoTempo = conversa.mensagens
    .map((mensagem) => ({
      mensagem,
      instante: new Date(mensagem.createdAt),
      idExterno: String(mensagem.id),
    }))
    .filter(({ instante }) => Number.isFinite(instante.getTime()))
    .sort(
      (a, b) =>
        a.instante.getTime() - b.instante.getTime() ||
        compararId(a.idExterno, b.idExterno),
    );
  const respostas: string[] = [];
  for (const { mensagem, instante, idExterno } of linhaDoTempo) {
    const texto = semAssinatura(mensagem.body ?? "");
    const base = { numero: conversa.numero, idExterno, instante };
    if (mensagem.fromMe) {
      if (!pertenceACurciol(mensagem, texto, conversa.envios))
        return { ...base, tipo: "ATENDENTE", texto: respostas.join(" / ") };
      continue;
    }
    const tipo = classificarRespostaWhatsapp(
      texto,
      conversa,
      mensagem.mediaType,
    );
    if (tipo) return { ...base, tipo, texto };
    if (texto) respostas.push(texto);
  }
  return null;
}

export function primeiraDecisaoWhatsapp(conversas: readonly Conversa[]) {
  const decisoes = conversas
    .map(decidirConversaWhatsapp)
    .filter((decisao): decisao is Decisao => decisao !== null)
    .sort(
      (a, b) =>
        a.instante.getTime() - b.instante.getTime() ||
        compararId(a.idExterno, b.idExterno) ||
        a.numero.localeCompare(b.numero),
    );
  return (
    decisoes.find((decisao) => decisao.tipo !== "ATENDENTE") ??
    decisoes[0] ??
    null
  );
}
