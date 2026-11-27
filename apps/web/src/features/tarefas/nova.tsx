"use client";

import { Button } from "@curciol/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormularioTarefa } from "./formulario";

export function NovaTarefaPagina({
  andamentoId,
  processoId,
}: {
  andamentoId?: string;
  processoId?: string;
}) {
  const router = useRouter();
  return (
    <div className="grid gap-4">
      <section className="rounded-lg border border-border bg-card p-4">
        <FormularioTarefa
          origem={{ andamentoId, processoId }}
          salvo={(id) => router.push("/tarefas/" + id)}
        />
      </section>
      <div>
        <Button variant="outline" asChild>
          <Link href="/tarefas/lista">Voltar à lista</Link>
        </Button>
      </div>
    </div>
  );
}
