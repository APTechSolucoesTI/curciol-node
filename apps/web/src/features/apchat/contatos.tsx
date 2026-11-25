"use client";

import {
  Button,
  ConfigurableTable,
  ConfirmDialog,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Input,
  Label,
  PageContainer,
  PageHeader,
  SearchInput,
  StatusBadge,
  type ColunaDef,
  type TableQuery,
} from "@curciol/ui";
import { Link2, RefreshCw } from "lucide-react";
import { useId, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { requisitar } from "../../lib/api-cliente";
import {
  apiApchat,
  consultaInicial,
  enviarApchat,
  erroApchat,
  EstadoApchat,
  queryApchat,
  usarApchat,
  type ListaApchat,
} from "./dados";

type Contato = {
  id: number;
  name?: string | null;
  number?: string | null;
  ultima_mensagem?: string | null;
  atendente?: string | null;
  fila?: string | null;
};
type Pessoa = {
  id: string;
  nome: string;
  telefone?: string | null;
  idapchat?: string | null;
};
const select =
  "h-10 w-full rounded-md border border-input bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

function FormularioVinculo({
  url,
  contato,
  fechar,
  onSalvo,
}: {
  url: string;
  contato: Contato;
  fechar: () => void;
  onSalvo: () => void;
}) {
  const [busca, setBusca] = useState("");
  const [erro, setErro] = useState("");
  const prefixo = useId();
  const { register, formState, handleSubmit, setValue } = useForm<{
    pessoaId: string;
    nome: string;
    principal: boolean;
  }>();
  const pessoas = usarApchat<Pessoa[]>(
    busca.trim().length >= 2
      ? url + "/pessoas?q=" + encodeURIComponent(busca.trim())
      : null,
  );
  async function concluir(dados: {
    pessoaId: string;
    nome: string;
    principal: boolean;
  }) {
    setErro("");
    try {
      await enviarApchat(url + "/" + contato.id + "/vincular", "POST", {
        pessoaId: dados.pessoaId,
        nome: dados.nome || undefined,
        principal: dados.principal,
      });
      onSalvo();
    } catch (falha) {
      setErro(erroApchat(falha));
    }
  }
  return (
    <form className="space-y-3" onSubmit={handleSubmit(concluir)}>
      <SearchInput
        label="Buscar cadastro"
        placeholder="Buscar por nome ou telefone…"
        onSearch={(valor) => {
          setBusca(valor);
          setValue("pessoaId", "");
        }}
      />
      <div className="space-y-1">
        <Label htmlFor={prefixo + "pessoa"}>Pessoa</Label>
        <select
          id={prefixo + "pessoa"}
          className={select}
          required
          disabled={pessoas.carregando}
          {...register("pessoaId")}
        >
          <option value="">Selecione a pessoa</option>
          {busca.trim().length >= 2 &&
            pessoas.dados?.map(({ id, nome, telefone }) => (
              <option key={id} value={id}>
                {nome}
                {telefone ? " · " + telefone : ""}
              </option>
            ))}
        </select>
      </div>
      <EstadoApchat {...pessoas} />
      {busca.trim().length >= 2 &&
        !pessoas.carregando &&
        pessoas.dados?.length === 0 && (
          <p className="text-sm text-muted-foreground">
            Nenhuma pessoa encontrada.
          </p>
        )}
      <div className="space-y-1">
        <Label htmlFor={prefixo + "nome"}>Nome do contato</Label>
        <Input id={prefixo + "nome"} maxLength={180} {...register("nome")} />
      </div>
      <label className="flex min-h-10 items-center gap-2 text-sm">
        <input type="checkbox" {...register("principal")} /> Usar como telefone
        principal
      </label>
      {erro && (
        <p role="alert" className="text-sm text-destructive">
          {erro}
        </p>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={fechar}>
          Cancelar
        </Button>
        <Button disabled={formState.isSubmitting} type="submit">
          Vincular contato
        </Button>
      </DialogFooter>
    </form>
  );
}

export function PaginaContatosApchat({
  escritorioId,
  editar,
}: {
  escritorioId: number;
  editar: boolean;
}) {
  const url = apiApchat(escritorioId, "contatos");
  const [consulta, setConsulta] = useState<TableQuery>(consultaInicial);
  const [q, setBusca] = useState("");
  const [situacao, setSituacao] = useState("SEM_VINCULO");
  const [contato, setContato] = useState<Contato>();
  const [mensagem, setMensagem] = useState("");
  const [erroAcao, setErroAcao] = useState("");
  const [mutacao, setMutacao] = useState<number>();
  const ocupado = useRef(false);
  const estado = usarApchat<ListaApchat<Contato>>(
    url +
      queryApchat(consulta, {
        situacao,
        q: /^[\d()+ .-]+$/u.test(q) ? undefined : q,
        numero: /^[\d()+ .-]+$/u.test(q) ? q : undefined,
      }),
  );
  async function ignorar(id: number, restaurar: boolean) {
    if (ocupado.current) return;
    ocupado.current = true;
    setMutacao(id);
    setErroAcao("");
    try {
      await enviarApchat(
        url + "/" + id + "/ignorar",
        restaurar ? "DELETE" : "POST",
      );
      setMensagem(restaurar ? "Contato restaurado." : "Contato ignorado.");
      estado.atualizar();
    } catch (falha) {
      setErroAcao(erroApchat(falha));
    } finally {
      ocupado.current = false;
      setMutacao(undefined);
    }
  }
  const colunas: ColunaDef<Contato>[] = [
    {
      id: "acoes",
      header: "Ações",
      enableSorting: false,
      cell: ({ row }) =>
        editar && (
          <div className="flex flex-wrap items-center gap-1">
            {situacao !== "IGNORADOS" && (
              <Button
                variant="ghost"
                size="icon"
                aria-label={"Vincular " + (row.original.name ?? "contato")}
                onClick={() => setContato(row.original)}
              >
                <Link2 aria-hidden="true" />
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              className="whitespace-nowrap"
              disabled={mutacao != null}
              onClick={() =>
                void ignorar(row.original.id, situacao === "IGNORADOS")
              }
            >
              {mutacao === row.original.id
                ? "Salvando…"
                : situacao === "IGNORADOS"
                  ? "Restaurar"
                  : "Ignorar"}
            </Button>
          </div>
        ),
    },
    {
      id: "name",
      header: "Contato",
      accessorKey: "name",
      identificadora: true,
    },
    { id: "number", header: "Telefone", accessorKey: "number" },
    {
      id: "ultima_mensagem",
      header: "Última mensagem",
      accessorKey: "ultima_mensagem",
    },
    { id: "atendente", header: "Atendente", accessorKey: "atendente" },
    { id: "fila", header: "Fila", accessorKey: "fila" },
  ];
  return (
    <PageContainer>
      <PageHeader title="Contatos do APChat" />
      {mensagem && (
        <p role="status" className="text-sm">
          {mensagem}
        </p>
      )}
      {erroAcao && (
        <p role="alert" className="text-sm text-destructive">
          {erroAcao}
        </p>
      )}
      {estado.erro ? (
        <EstadoApchat {...estado} />
      ) : (
        <ConfigurableTable
          listKey="apchat-contatos"
          columns={colunas}
          data={estado.dados ?? { ...consulta, itens: [], total: 0 }}
          onChange={setConsulta}
          loading={estado.carregando}
          getRowId={({ id }) => String(id)}
          ariaLabel="Contatos do APChat"
          empty={
            <EmptyState
              title={
                q
                  ? "Nenhum contato para a busca"
                  : "Nenhum contato nesta situação"
              }
            />
          }
          toolbar={
            <div className="flex flex-wrap gap-2">
              <SearchInput
                label="Buscar contato"
                placeholder="Buscar contato ou telefone…"
                onSearch={(valor) => {
                  setBusca(valor);
                  setConsulta((atual) => ({ ...atual, page: 1 }));
                }}
              />
              <select
                className={select + " w-auto"}
                aria-label="Situação do vínculo"
                value={situacao}
                onChange={(e) => {
                  setSituacao(e.target.value);
                  setConsulta(consultaInicial);
                }}
              >
                <option value="SEM_VINCULO">Sem vínculo</option>
                <option value="VINCULADOS">Vinculados</option>
                <option value="IGNORADOS">Ignorados</option>
              </select>
            </div>
          }
        />
      )}
      <Dialog
        open={Boolean(contato)}
        onOpenChange={(aberto) => {
          if (!aberto) setContato(undefined);
        }}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Vincular contato</DialogTitle>
            <DialogDescription>
              {[contato?.name, contato?.number].filter(Boolean).join(" · ")}
            </DialogDescription>
          </DialogHeader>
          {contato && (
            <FormularioVinculo
              contato={contato}
              url={url}
              fechar={() => setContato(undefined)}
              onSalvo={() => {
                setContato(undefined);
                estado.atualizar();
                setMensagem("Contato vinculado.");
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}

export function PaginaSincronizacaoApchat({
  escritorioId,
  editar,
}: {
  escritorioId: number;
  editar: boolean;
}) {
  const url = apiApchat(escritorioId, "sincronizacao");
  const [consulta, setConsulta] = useState<TableQuery>(consultaInicial);
  const [busca, setBusca] = useState("");
  const [progresso, setProgresso] = useState<string>();
  const [falha, setFalha] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const emCurso = useRef(false);
  const estado = usarApchat<ListaApchat<Pessoa>>(
    url + queryApchat(consulta, { q: busca }),
  );
  async function sincronizar(unico?: string) {
    if (emCurso.current) return;
    emCurso.current = true;
    setOcupado(true);
    setFalha("");
    try {
      let processados = 0;
      let problemas = 0;
      let total = 1;
      for (let page = 1; (page - 1) * 100 < total; page++) {
        const registros = unico
          ? { itens: [{ id: unico }], total: 1 }
          : await requisitar<ListaApchat<Pessoa>>(
              url + queryApchat({ page, pageSize: 100 }, {}),
            );
        total = registros.total;
        if (!registros.itens.length) break;
        const respostas = await enviarApchat<({ situacao: string } | null)[]>(
          url,
          "POST",
          { ids: registros.itens.map(({ id }) => id) },
        );
        processados += registros.itens.length;
        problemas += respostas.filter(
          (item) => item?.situacao === "ERRO" || item?.situacao === "PENDENTE",
        ).length;
        setProgresso(
          processados +
            " de " +
            total +
            " cadastros processados. " +
            problemas +
            " com pendências.",
        );
      }
      if (!processados)
        setProgresso("Nenhum cadastro com telefone para sincronizar.");
      estado.atualizar();
    } catch (erro) {
      setFalha(erroApchat(erro));
    } finally {
      emCurso.current = false;
      setOcupado(false);
    }
  }
  const colunas: ColunaDef<Pessoa>[] = [
    {
      id: "acoes",
      header: "Ações",
      enableSorting: false,
      cell: ({ row }) =>
        editar && (
          <Button
            size="icon"
            variant="ghost"
            aria-label={"Sincronizar " + row.original.nome}
            disabled={ocupado}
            onClick={() => void sincronizar(row.original.id)}
          >
            <RefreshCw aria-hidden="true" />
          </Button>
        ),
    },
    { id: "nome", header: "Pessoa", accessorKey: "nome", identificadora: true },
    { id: "telefone", header: "Telefone", accessorKey: "telefone" },
    {
      id: "idapchat",
      header: "APChat",
      enableSorting: false,
      cell: ({ row }) => (
        <StatusBadge
          label={row.original.idapchat ? "Vinculado" : "Sem vínculo"}
          status={row.original.idapchat ? "success" : "default"}
        />
      ),
    },
  ];
  return (
    <PageContainer>
      <PageHeader
        title="Integração de contatos"
        actions={
          editar && (
            <ConfirmDialog
              trigger={
                <Button disabled={ocupado}>
                  <RefreshCw aria-hidden="true" /> Sincronizar todos
                </Button>
              }
              title="Sincronizar todos os contatos?"
              description="Os cadastros com telefone válido deste escritório serão processados em lotes."
              confirmLabel="Sincronizar"
              onConfirm={() => sincronizar()}
            />
          )
        }
      />
      {ocupado && (
        <p role="status" className="text-sm">
          Sincronização em andamento.
        </p>
      )}
      {progresso && (
        <p role="status" className="text-sm">
          {progresso}
        </p>
      )}
      {falha && (
        <p role="alert" className="text-sm text-destructive">
          {falha}
        </p>
      )}
      {estado.erro ? (
        <EstadoApchat {...estado} />
      ) : (
        <ConfigurableTable
          listKey="apchat-sincronizacao"
          columns={colunas}
          data={estado.dados ?? { ...consulta, itens: [], total: 0 }}
          onChange={setConsulta}
          loading={estado.carregando}
          getRowId={({ id }) => id}
          ariaLabel="Cadastros para sincronização"
          empty={
            <EmptyState
              title={
                busca
                  ? "Nenhum cadastro para a busca"
                  : "Nenhum cadastro elegível"
              }
            />
          }
          toolbar={
            <SearchInput
              label="Buscar cadastro"
              placeholder="Buscar nome ou telefone…"
              onSearch={(valor) => {
                setBusca(valor);
                setConsulta((atual) => ({ ...atual, page: 1 }));
              }}
            />
          }
        />
      )}
    </PageContainer>
  );
}
