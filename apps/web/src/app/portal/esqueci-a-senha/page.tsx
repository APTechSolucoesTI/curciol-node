import { AcessoPortal } from "../../../features/portal/acesso";
import {
  codigoNoLink,
  MolduraAcessoPortal,
  type BuscaEscritorioPortal,
} from "../../../features/portal/moldura-acesso";

export default async function EsqueciSenhaPortal({
  searchParams,
}: {
  searchParams: BuscaEscritorioPortal;
}) {
  return (
    <MolduraAcessoPortal
      titulo="Recuperar senha"
      descricao="Informe seu escritório e documento para solicitar um link de redefinição."
    >
      <AcessoPortal
        modo="recuperar"
        escritorio={await codigoNoLink(searchParams)}
      />
    </MolduraAcessoPortal>
  );
}
