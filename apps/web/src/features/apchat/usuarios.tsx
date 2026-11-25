"use client";

import {
  Button,
  EmptyState,
  Label,
  PageContainer,
  PageHeader,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@curciol/ui";
import { Link2 } from "lucide-react";
import { useRef, useState } from "react";
import {
  apiApchat,
  enviarApchat,
  erroApchat,
  EstadoApchat,
  usarApchat,
} from "./dados";

type Dados = {
  membros: {
    id: string;
    nome: string;
    email?: string | null;
    atendente?: string | null;
  }[];
  atendentes: { id: number; nome: string }[];
};

export function PaginaUsuariosApchat({
  escritorioId,
}: {
  escritorioId: number;
}) {
  const url = apiApchat(escritorioId, "usuarios");
  const estado = usarApchat<Dados>(url);
  const [mutacao, setMutacao] = useState<string>();
  const [aviso, setAviso] = useState("");
  const [erro, setErro] = useState("");
  const ocupado = useRef(false);
  async function executar(usuarioId?: string, atendente?: string) {
    if (ocupado.current) return;
    ocupado.current = true;
    setMutacao(usuarioId ?? "automatico");
    setAviso("");
    setErro("");
    try {
      if (usuarioId) {
        await enviarApchat(url + "/" + usuarioId, "PUT", {
          atendenteId: atendente ? Number(atendente) : null,
        });
        setAviso("Vínculo atualizado.");
      } else {
        const { vinculados } = await enviarApchat<{ vinculados: number }>(
          url + "/automatico",
          "POST",
        );
        setAviso(
          vinculados +
            (vinculados === 1 ? " vínculo criado." : " vínculos criados."),
        );
      }
      estado.atualizar();
    } catch (falha) {
      setErro(erroApchat(falha));
    } finally {
      setMutacao(undefined);
      ocupado.current = false;
    }
  }
  return (
    <PageContainer>
      <PageHeader
        title="Usuários das integrações"
        actions={
          <Button
            disabled={Boolean(mutacao) || !estado.dados}
            onClick={() => void executar()}
          >
            <Link2 aria-hidden="true" />
            {mutacao === "automatico"
              ? "Vinculando…"
              : "Vincular automaticamente"}
          </Button>
        }
      />
      {aviso && (
        <p role="status" className="text-sm">
          {aviso}
        </p>
      )}
      {erro && (
        <p role="alert" className="text-sm text-destructive">
          {erro}
        </p>
      )}
      {!estado.dados || estado.erro ? (
        <EstadoApchat {...estado} />
      ) : estado.dados.membros.length === 0 ? (
        <EmptyState title="Nenhum usuário ativo neste escritório" />
      ) : (
        <div className="overflow-auto rounded-md border">
          <Table aria-label="Usuários e atendentes do APChat">
            <TableHeader>
              <TableRow>
                <TableHead>Usuário</TableHead>
                <TableHead>E-mail</TableHead>
                <TableHead>Atendente do APChat</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {estado.dados.membros.map((usuario) => (
                <TableRow key={usuario.id}>
                  <TableCell className="font-medium">{usuario.nome}</TableCell>
                  <TableCell>{usuario.email ?? "—"}</TableCell>
                  <TableCell>
                    <Label
                      htmlFor={"vinculo-" + usuario.id}
                      className="sr-only"
                    >
                      Atendente de {usuario.nome}
                    </Label>
                    <select
                      id={"vinculo-" + usuario.id}
                      value={usuario.atendente ?? ""}
                      className="h-10 min-w-44 rounded-md border border-input bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      disabled={Boolean(mutacao) || estado.carregando}
                      onChange={(e) =>
                        void executar(usuario.id, e.target.value)
                      }
                    >
                      <option value="">Sem vínculo</option>
                      {estado.dados?.atendentes.map(({ id, nome }) => (
                        <option value={id} key={id}>
                          {nome}
                        </option>
                      ))}
                    </select>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </PageContainer>
  );
}
