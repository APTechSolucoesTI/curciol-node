import {
  criarApiEscritorios,
  type RotaEscritorio,
} from "../../../../lib/api/escritorios";

const api = criarApiEscritorios();
export const GET: RotaEscritorio = api.ler;
export const PUT: RotaEscritorio = api.editar;
export const DELETE: RotaEscritorio = api.inativar;
