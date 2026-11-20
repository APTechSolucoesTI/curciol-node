import { criarAcessoApi } from "../../../../lib/api/acesso";

const { entrar } = criarAcessoApi();

export function POST(request: Request) {
  return entrar(request);
}
