import { AcessoPortal } from "../../../features/portal/acesso";
import {
  codigoNoLink,
  MolduraAcessoPortal,
  type BuscaEscritorioPortal,
} from "../../../features/portal/moldura-acesso";

export default async function LoginPortal({
  searchParams,
}: {
  searchParams: BuscaEscritorioPortal;
}) {
  return (
    <MolduraAcessoPortal
      login
      titulo="Portal do cliente"
      descricao="Entre para acompanhar seus processos, agendamentos e documentos."
    >
      <AcessoPortal
        modo="login"
        escritorio={await codigoNoLink(searchParams)}
      />
    </MolduraAcessoPortal>
  );
}
