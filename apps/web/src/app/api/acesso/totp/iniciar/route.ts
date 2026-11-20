import { criarAcessoApi } from "../../../../../lib/api/acesso";

const { totpIniciar } = criarAcessoApi();

export function POST(request: Request) {
  return totpIniciar(request);
}
