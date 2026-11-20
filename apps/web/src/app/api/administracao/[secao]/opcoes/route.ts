import { criarAdministracaoApi } from "../../../../../lib/api/administracao";
const api = criarAdministracaoApi();
export function GET(
  request: Request,
  contexto: { params: Promise<{ secao: string }> },
) {
  return api.opcoes(request, contexto);
}
