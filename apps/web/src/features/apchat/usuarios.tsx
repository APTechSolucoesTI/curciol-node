"use client";

import {
  Button,
  EmptyState,
  Input,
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
import { apiApmail, useDadosEmail } from "../email/apmail";
import { requisitar } from "../../lib/api-cliente";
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

type VinculoApmail = {
  id: string; emailApmail: string | null; avisos: boolean;
  situacao: boolean | null; conferidoEm: string | null;
};
type EdicaoApmail = { email: string; avisos: boolean };

export function PaginaUsuariosApchat({
  escritorioId,
}: {
  escritorioId: number;
}) {
  const url = apiApchat(escritorioId, "usuarios");
  const estado = usarApchat<Dados>(url);
  const urlApmail = apiApmail(escritorioId, "usuarios");
  const apmail = useDadosEmail<VinculoApmail[]>(urlApmail);
  const [edicoes, setEdicoes] = useState<Record<string, EdicaoApmail>>({});
  const [mutacao, setMutacao] = useState<string>();
  const [aviso, setAviso] = useState("");
  const [erro, setErro] = useState("");
  const ocupado = useRef(false);
  async function alterarApmail(acao: "salvar" | "ligar" | "conferir") {
    if (ocupado.current) return;
    ocupado.current = true;
    setMutacao("apmail");
    setErro("");
    setAviso("");
    try {
      if (acao === "salvar") {
        await requisitar(urlApmail, {
          method: "PUT",
          body: JSON.stringify({ usuarios: Object.entries(edicoes).map(([id, dados]) => ({ id, ...dados })) }),
        });
        setEdicoes({});
        setAviso("Usuários do APMail salvos.");
      } else {
        const dados = await requisitar<{ situacao: string; reconhecidos?: number; total?: number }>(
          urlApmail + "/" + acao, { method: "POST" },
        );
        if (dados.situacao !== "ok") throw new Error("O APMail não confirmou a verificação.");
        setAviso("APMail · " + dados.reconhecidos + " reconhecido(s), " + ((dados.total ?? 0) - (dados.reconhecidos ?? 0)) + " não reconhecido(s).");
      }
      apmail.atualizar();
    } catch (falha) {
      setErro(erroApchat(falha));
    } finally {
      setMutacao(undefined);
      ocupado.current = false;
    }
  }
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
      {apmail.dados && <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" disabled={Boolean(mutacao) || !Object.keys(edicoes).length}
          onClick={() => void alterarApmail("salvar")}>Salvar vínculos do APMail</Button>
        <Button type="button" variant="outline" disabled={Boolean(mutacao)}
          onClick={() => void alterarApmail("conferir")}>Conferir no APMail</Button>
        <Button type="button" variant="outline" disabled={Boolean(mutacao)}
          onClick={() => void alterarApmail("ligar")}>Vincular no APMail automaticamente</Button>
      </div>}
      {!estado.dados || estado.erro ? (
        <EstadoApchat {...estado} />
      ) : estado.dados.membros.length === 0 ? (
        <EmptyState title="Nenhum usuário ativo neste escritório" />
      ) : (
        <div className="overflow-auto rounded-md border">
          <Table aria-label="Usuários das integrações">
            <TableHeader>
              <TableRow>
                <TableHead>Usuário</TableHead>
                <TableHead>E-mail</TableHead>
                <TableHead>Atendente do APChat</TableHead>
                {apmail.dados && <>
                  <TableHead>E-mail de usuário do APMail</TableHead>
                  <TableHead>Notificações APMail</TableHead>
                  <TableHead>Verificação APMail</TableHead>
                </>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {estado.dados.membros.map((usuario) => {
                const registro = apmail.dados?.find(({ id }) => id === usuario.id);
                const edicao = edicoes[usuario.id] ?? { email: registro?.emailApmail ?? "", avisos: registro?.avisos !== false };
                return (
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
                  {apmail.dados && <>
                    <TableCell>
                      <Input type="email" className="min-w-48" aria-label={"E-mail do APMail de " + usuario.nome}
                        placeholder={usuario.email ?? "E-mail do APMail"} value={edicao.email} disabled={Boolean(mutacao)}
                        onChange={(e) => setEdicoes({ ...edicoes, [usuario.id]: { ...edicao, email: e.target.value } })} />
                    </TableCell>
                    <TableCell>
                      <label className="flex min-h-10 items-center gap-2">
                        <input type="checkbox" aria-label={"Notificações APMail de " + usuario.nome} checked={edicao.avisos} disabled={Boolean(mutacao)}
                          onChange={(e) => setEdicoes({ ...edicoes, [usuario.id]: { ...edicao, avisos: e.target.checked } })} />
                        {edicao.avisos ? "Ligadas" : "Desligadas"}
                      </label>
                    </TableCell>
                    <TableCell>
                      {registro?.situacao === true ? "Reconhecido" : registro?.situacao === false ? "Não reconhecido" : "—"}
                      {registro?.conferidoEm && <span className="block text-muted-foreground">{new Date(registro.conferidoEm).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}</span>}
                    </TableCell>
                  </>}
                </TableRow>
              );})}
            </TableBody>
          </Table>
        </div>
      )}
    </PageContainer>
  );
}
