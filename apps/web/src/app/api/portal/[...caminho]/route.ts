import { criarApiPortalConteudo } from "../../../../lib/api/portal-conteudo";

const api = criarApiPortalConteudo();

export function GET(
  request: Request,
  recursos: { params: Promise<{ caminho: string[] }> },
) {
  return api.GET(request, recursos);
}
