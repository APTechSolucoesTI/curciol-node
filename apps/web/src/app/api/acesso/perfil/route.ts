import { criarAdministracaoApi } from "../../../../lib/api/administracao";
const api = criarAdministracaoApi();
export function GET(request: Request) {
  return api.perfil(request);
}
export function PATCH(request: Request) {
  return api.editarPerfil(request);
}
