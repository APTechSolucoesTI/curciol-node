import { criarTopo } from "../../../lib/api/topo";

const topo = criarTopo();

export function GET(request: Request) {
  return topo(request);
}
