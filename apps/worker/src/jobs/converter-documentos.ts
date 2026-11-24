import {
  expurgarConversoesPdf,
  processarConversaoPdf,
} from "@curciol/core/contratos/conversao-documentos";
import { docxParaPdf } from "@curciol/documents/pdf";
import type { ContextoJob } from "../agendador.ts";

export const jobConverterDocumentos = {
  nome: "converter-documentos",
  cron: "*/3 * * * * *",
  sobDemanda: true,
  executar({ db, agora }: ContextoJob) {
    return processarConversaoPdf(db, docxParaPdf, agora);
  },
};

export const jobExpurgarConversoes = {
  nome: "expurgar-conversoes-pdf",
  cron: "0 * * * *",
  async executar({ db, agora }: ContextoJob) {
    await expurgarConversoesPdf(db, agora);
  },
};
