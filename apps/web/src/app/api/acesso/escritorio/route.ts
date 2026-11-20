import { criarAcessoApi } from "../../../../lib/api/acesso";

const { escritorio } = criarAcessoApi();

export function POST(request: Request) {
  return escritorio(request);
}
