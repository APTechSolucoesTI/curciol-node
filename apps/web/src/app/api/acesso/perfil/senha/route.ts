import { criarAdministracaoApi } from "../../../../../lib/api/administracao";
const api = criarAdministracaoApi();
export function POST(request: Request) {
  return api.trocarSenha(request);
}
