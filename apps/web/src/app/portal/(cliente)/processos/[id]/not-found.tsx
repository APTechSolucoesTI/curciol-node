import { Button, NoPermissionState, PageHeader } from "@curciol/ui";
import Link from "next/link";

export default function ProcessoIndisponivelPortal() {
  return (
    <>
      <PageHeader title="Processo indisponível" />
      <NoPermissionState
        title="Acesso restrito"
        description="Este processo não está disponível para acompanhamento."
        action={
          <Button asChild variant="outline">
            <Link href="/portal/processos">Voltar aos processos</Link>
          </Button>
        }
      />
    </>
  );
}
