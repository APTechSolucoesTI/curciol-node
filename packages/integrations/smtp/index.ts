import nodemailer from "nodemailer";
import { z } from "zod";

export const configuracaoSmtp = z.strictObject({
  host: z
    .string()
    .trim()
    .min(1)
    .max(253)
    .regex(/^[a-z0-9.-]+$/iu),
  porta: z.number().int().min(1).max(65535),
  usuario: z.string().trim().min(1).max(320),
  senha: z.string().min(1).max(2000),
  emailRemetente: z.email().transform((email) => email.toLowerCase()),
  nomeRemetente: z
    .string()
    .trim()
    .min(1)
    .max(255)
    .regex(/^[^\r\n]+$/u),
});
export type ConfiguracaoSmtp = z.output<typeof configuracaoSmtp>;

export type MensagemSmtp = {
  destino: string;
  assunto: string;
  texto: string;
  html?: string;
  chave: string;
  anexos?: {
    filename: string;
    content: Buffer;
    contentType: string;
    cid?: string;
  }[];
};

export interface Smtp {
  enviar(configuracao: ConfiguracaoSmtp, mensagem: MensagemSmtp): Promise<void>;
}

export class EmailRejeitado extends Error {}

export class SmtpNodemailer implements Smtp {
  readonly #criarTransporte: typeof nodemailer.createTransport;

  constructor(criarTransporte = nodemailer.createTransport) {
    this.#criarTransporte = criarTransporte;
  }

  async enviar(configuracao: ConfiguracaoSmtp, mensagem: MensagemSmtp) {
    const config = configuracaoSmtp.parse(configuracao);
    const transporte = this.#criarTransporte({
      host: config.host,
      port: config.porta,
      secure: config.porta === 465,
      requireTLS: config.porta !== 465,
      auth: { user: config.usuario, pass: config.senha },
      tls: { rejectUnauthorized: true },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
      disableFileAccess: true,
      disableUrlAccess: true,
    });
    try {
      const resultado = await transporte.sendMail({
        from: { name: config.nomeRemetente, address: config.emailRemetente },
        to: mensagem.destino,
        subject: mensagem.assunto,
        text: mensagem.texto,
        html: mensagem.html,
        // PENDENCIA PEND-078: manter o identificador mesmo quando o SMTP não deduplica.
        messageId:
          "<" +
          mensagem.chave +
          "@" +
          config.emailRemetente.split("@")[1] +
          ">",
        attachments: mensagem.anexos,
      });
      if (resultado.rejected.length || !resultado.accepted.length)
        throw new EmailRejeitado("O servidor SMTP rejeitou o destinatário.");
    } catch (erro) {
      if (erro instanceof EmailRejeitado) throw erro;
      if (
        erro &&
        typeof erro === "object" &&
        "responseCode" in erro &&
        typeof erro.responseCode === "number" &&
        erro.responseCode >= 500
      )
        throw new EmailRejeitado("O servidor SMTP rejeitou a mensagem.");
      throw new Error("Falha no envio SMTP.");
    } finally {
      transporte.close();
    }
  }
}

export class SmtpFake implements Smtp {
  readonly envios: MensagemSmtp[] = [];
  falhar = false;

  async enviar(_configuracao: ConfiguracaoSmtp, mensagem: MensagemSmtp) {
    this.envios.push(mensagem);
    if (this.falhar) throw new Error("Falha SMTP fictícia.");
  }
}
