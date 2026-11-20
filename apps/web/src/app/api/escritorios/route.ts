import { criarApiEscritorios } from "../../../lib/api/escritorios";

const api = criarApiEscritorios();

export function GET(request: Request) {
  return api.listar(request);
}

export function POST(request: Request) {
  return api.criar(request);
}
