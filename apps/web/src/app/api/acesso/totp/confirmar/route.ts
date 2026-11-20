import { criarAcessoApi } from "../../../../../lib/api/acesso";

const { totpConfirmar } = criarAcessoApi();

export function POST(request: Request) {
  return totpConfirmar(request);
}
