import { portalTokenSchema } from "@curciol/shared/portal";
import { notFound } from "next/navigation";
import { AcessoPortal } from "./acesso";
import {
  codigoNoLink,
  MolduraAcessoPortal,
  type BuscaEscritorioPortal,
} from "./moldura-acesso";

export type PropsLinkPortal = {
  params: Promise<{ token: string }>;
  searchParams: BuscaEscritorioPortal;
};

export async function LinkAcessoPortal({
  modo,
  params,
  searchParams,
}: PropsLinkPortal & {
  modo: "primeiro-acesso" | "redefinir-senha" | "representar";
}) {
  const token = portalTokenSchema.safeParse((await params).token);
  if (!token.success) notFound();
  const titulos = {
    "primeiro-acesso": "Primeiro acesso",
    "redefinir-senha": "Redefinir senha",
    representar: "Acesso do representante",
  };
  return (
    <MolduraAcessoPortal
      titulo={titulos[modo]}
      descricao={
        modo === "representar"
          ? "Use este link para acompanhar os registros do cliente que você representa."
          : "Escolha uma senha com pelo menos 12 caracteres."
      }
    >
      <AcessoPortal
        modo={modo}
        token={token.data}
        escritorio={await codigoNoLink(searchParams)}
      />
    </MolduraAcessoPortal>
  );
}
