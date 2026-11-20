import {
  criarApiEscritorios,
  type RotaEscritorio,
} from "../../../../../lib/api/escritorios";

const api = criarApiEscritorios();
export const GET: RotaEscritorio = api.baixarLogo;
export const POST: RotaEscritorio = api.enviarLogo;
