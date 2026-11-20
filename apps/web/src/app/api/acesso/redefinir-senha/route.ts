import { criarAcessoApi } from "../../../../lib/api/acesso";

const { redefinirSenha } = criarAcessoApi();

export function POST(request: Request) {
  return redefinirSenha(request);
}
