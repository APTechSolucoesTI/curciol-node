import { existsSync } from "node:fs";
import { buscarDestinatariosAdmin } from "@curciol/core/acesso/destinatarios-admin";
import { criarAdaptadorWhatsapp } from "@curciol/core/apchat";
import { log } from "@curciol/core/log";
import { criarDb } from "@curciol/db";
import { criarAgendador } from "./agendador.ts";
import { registrarJobs } from "./jobs/registro.ts";

const envLocal = new URL("../../../.env", import.meta.url);
if (process.env.NODE_ENV !== "production" && existsSync(envLocal)) {
  process.loadEnvFile(envLocal);
}

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL é obrigatória para iniciar o worker.");

const db = criarDb(url);

const agendador = criarAgendador({
  db,
  buscarAdmins: () => buscarDestinatariosAdmin(db),
});
// PENDENCIA PEND-011: a fase 11 acrescenta a saída de e-mail.
registrarJobs(agendador, { whatsapp: criarAdaptadorWhatsapp(db) });

function encerrar() {
  void agendador
    .parar()
    .then(() => db.$client.end({ timeout: 10 }))
    .catch(() => {
      process.exitCode = 1;
      log.error("Falha ao encerrar o worker");
    });
}

process.once("SIGTERM", encerrar);
process.once("SIGINT", encerrar);
