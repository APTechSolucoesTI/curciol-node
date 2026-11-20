import { criarAcessoApi } from "../../../../lib/api/acesso";

const { solicitarRedefinicao } = criarAcessoApi();

export function POST(request: Request) {
  return solicitarRedefinicao(request);
}
