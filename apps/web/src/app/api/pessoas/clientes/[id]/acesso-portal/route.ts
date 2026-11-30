import { criarEnvioAcessoPortal } from "../../../../../../lib/api/portal-acesso";

const enviar = criarEnvioAcessoPortal();

export function POST(
  request: Request,
  recursos: { params: Promise<{ id: string }> },
) {
  return enviar(request, recursos);
}
