import { criarMarcacaoDeLeitura } from "../../../../../lib/api/topo";

const marcar = criarMarcacaoDeLeitura();

export function PATCH(
  request: Request,
  recursos: { params: Promise<{ id: string }> },
) {
  return marcar(request, recursos);
}
