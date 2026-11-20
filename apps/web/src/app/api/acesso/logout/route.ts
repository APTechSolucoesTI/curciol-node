import { criarAcessoApi } from "../../../../lib/api/acesso";

const { sair } = criarAcessoApi();

export function POST(request: Request) {
  return sair(request);
}
