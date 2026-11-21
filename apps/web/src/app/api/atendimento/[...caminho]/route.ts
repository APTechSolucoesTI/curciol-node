import { criarApiAtendimento } from "../../../../lib/api/atendimento";

// PENDENCIA PEND-038: ligar os provedores de contratos e documentos na fase 08.
const api = criarApiAtendimento();
type Contexto = { params: Promise<{ caminho: string[] }> };

export function GET(request: Request, ctx: Contexto) {
  return api.GET(request, ctx);
}
export function POST(request: Request, ctx: Contexto) {
  return api.POST(request, ctx);
}
export function DELETE(request: Request, ctx: Contexto) {
  return api.DELETE(request, ctx);
}
