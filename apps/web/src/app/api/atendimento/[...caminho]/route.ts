import { contratosDoCliente } from "@curciol/core/contratos/vinculos-processuais";
import { criarApiAtendimento } from "../../../../lib/api/atendimento";
import { documentosDaFicha } from "../../../../lib/api/documentos-atendimento";

const api = criarApiAtendimento(undefined, {
  documentos: documentosDaFicha,
  contratos: {
    listar: (db, escopo, ctx) => contratosDoCliente(db, ctx, escopo),
    existe: async (tx, escopo, ctx) =>
      Boolean(
        (await contratosDoCliente(tx, ctx, escopo, escopo.contratoId))[0],
      ),
  },
});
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
