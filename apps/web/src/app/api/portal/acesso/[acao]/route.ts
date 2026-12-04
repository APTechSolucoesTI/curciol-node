import { ErroNegocio } from "@curciol/shared/erros";
import { criarApiAcessoPortal } from "../../../../../lib/api/portal-acesso";
import { rota } from "../../../../../lib/api/rota";

const api = criarApiAcessoPortal();
const indisponivel = rota({ permissao: null, publica: true }, async () => {
  throw new ErroNegocio(
    "portal_recurso_indisponivel",
    "Recurso do portal não encontrado.",
    404,
  );
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ acao: string }> },
) {
  switch ((await params).acao) {
    case "login":
      return api.entrar(request);
    case "recuperar":
      return api.solicitar(request);
    case "definir-senha":
      return api.definir(request);
    case "representar":
      return api.representar(request);
    case "logout":
      return api.sair(request);
    default:
      return indisponivel(request);
  }
}
