import { apiSincronizacao } from "../../../../lib/api/publicacoes";

export function POST(request: Request) {
  return apiSincronizacao.POST(request);
}
