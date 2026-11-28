import { Button, NoPermissionState } from "@curciol/ui";
import Link from "next/link";
import { MolduraAcessoPortal } from "../../features/portal/moldura-acesso";

export default function LinkPortalIndisponivel() {
  return (
    <MolduraAcessoPortal titulo="Página indisponível">
      <NoPermissionState
        title="Acesso restrito"
        description="Este link está inválido ou a página saiu do ar."
        action={
          <Button asChild>
            <Link href="/portal">Voltar ao portal</Link>
          </Button>
        }
      />
    </MolduraAcessoPortal>
  );
}
