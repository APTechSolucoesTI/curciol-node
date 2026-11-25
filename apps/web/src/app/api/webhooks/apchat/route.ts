import { criarWebhookApchat } from "../../../../lib/api/apchat-webhook";

export const POST = criarWebhookApchat();
export {
  POST as GET,
  POST as PUT,
  POST as PATCH,
  POST as DELETE,
  POST as OPTIONS,
};
