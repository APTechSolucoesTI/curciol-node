import { apiSincronizacao } from "../../../../lib/api/publicacoes";

export function GET(request: Request) {
  return apiSincronizacao.GET(request);
}
