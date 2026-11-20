"use client";

import { secoesAdmin, type SecaoAdmin } from "@curciol/shared/administracao";
import {
  Button,
  ConfigurableTable,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Input,
  Label,
  LoadingState,
  NoPermissionState,
  PageContainer,
  PageHeader,
  SearchInput,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  StatusBadge,
  type ColunaDef,
  type TableQuery,
} from "@curciol/ui";
import { Eye, Pencil, Plus, Power, KeyRound, ShieldOff } from "lucide-react";
import { useEffect, useState } from "react";
import { ErroApi, requisitar } from "../../lib/api-cliente";
import { FormularioAdmin, type OpcoesAdmin } from "./formulario-administracao";
import { ErroFormulario } from "./formularios";

type Linha = { id: string; [chave: string]: unknown };
type Lista = { itens: Linha[]; total: number; page: number; pageSize: number };
const nomes: Record<string, string> = {
  nome: "Nome",
  login: "Usuário",
  email: "E-mail",
  ativo: "Status",
  totpAtivo: "2FA",
  descricao: "Descrição",
  ultimoUsoEm: "Última atividade",
  ip: "IP",
  loginEm: "Entrada",
  logoutEm: "Saída",
  entidade: "Entidade",
  entidadeId: "Registro",
  acao: "Operação",
  criadoEm: "Data e hora",
  job: "Tarefa",
  inicio: "Início",
  fim: "Fim",
  status: "Status",
  mensagem: "Mensagem",
};
const datas = new Set([
  "ultimoUsoEm",
  "loginEm",
  "logoutEm",
  "criadoEm",
  "inicio",
  "fim",
]);
const formatador = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Sao_Paulo",
});
const inicial: Lista = { itens: [], total: 0, page: 1, pageSize: 10 };

function mostrar(coluna: string, linha: Linha) {
  const valor = linha[coluna];
  if (valor === null || valor === undefined) return "—";
  if (coluna === "ativo" || coluna === "totpAtivo")
    return (
      <StatusBadge
        label={
          valor
            ? coluna === "ativo"
              ? "Ativo"
              : "Ativado"
            : coluna === "ativo"
              ? "Inativo"
              : "Desativado"
        }
        status={valor ? "success" : "default"}
      />
    );
  if (coluna === "status")
    return (
      <StatusBadge
        label={
          valor === "ok"
            ? "Concluído"
            : valor === "erro"
              ? "Falhou"
              : "Em execução"
        }
        status={
          valor === "ok"
            ? "success"
            : valor === "erro"
              ? "destructive"
              : "progress"
        }
      />
    );
  if (datas.has(coluna)) return formatador.format(new Date(String(valor)));
  return (
    <span
      className={
        coluna === "ip" || coluna === "entidadeId" ? "font-mono" : undefined
      }
    >
      {String(valor)}
    </span>
  );
}

type Props = {
  secao: SecaoAdmin;
  escritorioId: number;
  usuarioId: number;
  admin: boolean;
  permissoes: { criar: boolean; editar: boolean };
};
type Escolhido =
  { tipo: "criar" } | { tipo: "editar" | "detalhe"; linha: Linha };

export function ListaAdministracao({
  secao,
  escritorioId,
  usuarioId,
  admin,
  permissoes,
}: Props) {
  const info = secoesAdmin[secao];
  const [dados, setDados] = useState<Lista>(inicial);
  const [consulta, setConsulta] = useState<TableQuery>({
    page: 1,
    pageSize: 10,
  });
  const [filtros, setFiltros] = useState({
    q: "",
    de: "",
    ate: "",
    entidade: "",
    usuarioId: "",
    ativo: "",
  });
  const [erro, setErro] = useState<ErroApi | Error | null>(null);
  const [erroAcao, setErroAcao] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [versao, atualizar] = useState(0);
  const [escolhido, setEscolhido] = useState<Escolhido>();
  const [aviso, setAviso] = useState("");
  const editavel = secao === "usuarios" || secao === "grupos";
  const url = "/api/administracao/" + secao;

  useEffect(() => {
    const controller = new AbortController();
    setCarregando(true);
    setErro(null);
    const q = new URLSearchParams();
    for (const [chave, valor] of Object.entries({ ...consulta, ...filtros }))
      if (valor) q.set(chave, String(valor));
    requisitar<Lista>(url + "?" + q, { signal: controller.signal })
      .then((n) => {
        if (!controller.signal.aborted) setDados(n);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setErro(e);
      })
      .finally(() => {
        if (!controller.signal.aborted) setCarregando(false);
      });
    return () => controller.abort();
  }, [consulta, filtros, url, versao]);

  function filtrar(chave: keyof typeof filtros, valor: string) {
    setFiltros((f) => ({ ...f, [chave]: valor }));
    setConsulta((q) => ({ ...q, page: 1 }));
  }
  async function acao(operacao: string, id: string, ativo?: boolean) {
    setErroAcao("");
    setAviso("");
    try {
      await requisitar("/api/administracao/acoes", {
        method: "POST",
        body: JSON.stringify({ operacao, id: Number(id), ativo }),
      });
      setAviso("Operação concluída.");
      atualizar((v) => v + 1);
    } catch (e) {
      const texto =
        e instanceof Error
          ? e.message
          : "Não foi possível concluir a operação.";
      setErroAcao(texto);
      throw e;
    }
  }

  const colunas: ColunaDef<Linha>[] = [
    ...info.colunas,
    ...(secao === "usuarios" ? ["totpAtivo"] : []),
  ].map((id, index) => ({
    id,
    header: nomes[id],
    accessorKey: id,
    identificadora: index === 0,
    enableSorting: id !== "totpAtivo",
    cell: ({ row }) => mostrar(id, row.original),
  }));
  const comAcoes =
    editavel ||
    secao === "logs-de-alteracao" ||
    (secao === "usuarios-on-line" && permissoes.editar);
  if (comAcoes)
    colunas.push({
      id: "acoes",
      header: "Ações",
      enableSorting: false,
      cell: ({ row }) => {
        const item = row.original;
        const falar = String(item.nome ?? item.entidade ?? "registro");
        return (
          <div className="flex gap-1">
            {editavel && permissoes.editar && (admin || !item.isAdmin) && (
              <Button
                variant="ghost"
                size="icon"
                aria-label={"Editar " + falar}
                onClick={() => setEscolhido({ tipo: "editar", linha: item })}
              >
                <Pencil aria-hidden="true" />
              </Button>
            )}
            {secao === "logs-de-alteracao" && (
              <Button
                variant="ghost"
                size="icon"
                aria-label="Ver detalhes da alteração"
                onClick={() => setEscolhido({ tipo: "detalhe", linha: item })}
              >
                <Eye aria-hidden="true" />
              </Button>
            )}
            {secao === "usuarios-on-line" && item.id && (
              <ConfirmDialog
                trigger={
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={"Derrubar sessão de " + falar}
                  >
                    <Power aria-hidden="true" />
                  </Button>
                }
                title="Derrubar sessão?"
                description="O usuário precisará entrar novamente nesta sessão."
                confirmLabel="Derrubar sessão"
                destructive
                onConfirm={() => acao("derrubar_sessao", item.id)}
              />
            )}
            {secao === "usuarios" &&
              permissoes.editar &&
              Number(item.id) !== usuarioId && (
                <>
                  <ConfirmDialog
                    trigger={
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={
                          (item.ativo ? "Inativar " : "Ativar ") + falar
                        }
                      >
                        <Power aria-hidden="true" />
                      </Button>
                    }
                    title={item.ativo ? "Inativar usuário?" : "Ativar usuário?"}
                    description={
                      item.ativo
                        ? "As sessões abertas serão encerradas."
                        : "O usuário poderá entrar novamente."
                    }
                    confirmLabel={item.ativo ? "Inativar" : "Ativar"}
                    destructive={Boolean(item.ativo)}
                    onConfirm={() =>
                      acao("estado_usuario", item.id, !item.ativo)
                    }
                  />
                  <ConfirmDialog
                    trigger={
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={"Redefinir senha de " + falar}
                      >
                        <KeyRound aria-hidden="true" />
                      </Button>
                    }
                    title="Enviar link de redefinição?"
                    description="O link será enviado ao e-mail cadastrado e terá validade de uma hora."
                    confirmLabel="Enviar link"
                    onConfirm={() => acao("redefinir_usuario", item.id)}
                  />
                  {admin && item.totpAtivo && (
                    <ConfirmDialog
                      trigger={
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={"Desativar 2FA de " + falar}
                        >
                          <ShieldOff aria-hidden="true" />
                        </Button>
                      }
                      title="Desativar autenticação em dois fatores?"
                      description="As sessões abertas serão encerradas."
                      confirmLabel="Desativar"
                      destructive
                      onConfirm={() => acao("desativar_totp", item.id)}
                    />
                  )}
                </>
              )}
          </div>
        );
      },
    });
  const acessoNegado =
    erro instanceof ErroApi && (erro.status === 401 || erro.status === 403);
  const temData =
    secao.startsWith("logs-") || secao === "log-de-tarefas-agendadas";
  return (
    <PageContainer>
      <PageHeader
        title={info.titulo}
        actions={
          editavel &&
          permissoes.criar &&
          !acessoNegado && (
            <Button onClick={() => setEscolhido({ tipo: "criar" })}>
              <Plus aria-hidden="true" />
              {secao === "grupos" ? "Novo grupo" : "Novo usuário"}
            </Button>
          )
        }
      />
      {aviso && (
        <p role="status" className="text-sm">
          {aviso}
        </p>
      )}
      <ErroFormulario mensagem={erroAcao} />
      {acessoNegado ? (
        <NoPermissionState />
      ) : (
        <ConfigurableTable
          listKey={"administracao-" + secao}
          ariaLabel={info.titulo}
          columns={colunas}
          data={dados}
          getRowId={(l) => l.id}
          loading={carregando}
          error={erro}
          onChange={setConsulta}
          onRetry={() => atualizar((v) => v + 1)}
          empty={
            <EmptyState
              title={
                Object.values(filtros).some(Boolean)
                  ? "Nenhum resultado para os filtros"
                  : "Nenhum registro"
              }
            />
          }
          toolbar={
            <>
              <SearchInput
                label="Buscar registros"
                placeholder={
                  secao === "usuarios"
                    ? "Nome, usuário ou e-mail"
                    : "Buscar registros"
                }
                onSearch={(q) => filtrar("q", q)}
                loading={carregando}
              />
              {secao === "usuarios" && (
                <Select
                  value={filtros.ativo || "todos"}
                  onValueChange={(v) =>
                    filtrar("ativo", v === "todos" ? "" : v)
                  }
                >
                  <SelectTrigger aria-label="Status do usuário">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todos">Todos</SelectItem>
                    <SelectItem value="sim">Ativos</SelectItem>
                    <SelectItem value="nao">Inativos</SelectItem>
                  </SelectContent>
                </Select>
              )}
              {temData && (
                <>
                  <Label htmlFor="filtro-de">De</Label>
                  <Input
                    className="w-auto"
                    type="date"
                    id="filtro-de"
                    value={filtros.de}
                    onChange={(e) => filtrar("de", e.target.value)}
                  />
                  <Label htmlFor="filtro-ate">Até</Label>
                  <Input
                    className="w-auto"
                    type="date"
                    id="filtro-ate"
                    value={filtros.ate}
                    onChange={(e) => filtrar("ate", e.target.value)}
                  />
                </>
              )}
              {secao === "logs-de-alteracao" && (
                <>
                  <Label htmlFor="filtro-entidade">Entidade</Label>
                  <Input
                    className="w-36"
                    id="filtro-entidade"
                    value={filtros.entidade}
                    onChange={(e) => filtrar("entidade", e.target.value)}
                  />
                  <Label htmlFor="filtro-usuario">ID do usuário</Label>
                  <Input
                    className="w-24"
                    id="filtro-usuario"
                    inputMode="numeric"
                    value={filtros.usuarioId}
                    onChange={(e) =>
                      filtrar("usuarioId", e.target.value.replace(/\D/g, ""))
                    }
                  />
                </>
              )}
              {Object.values(filtros).some(Boolean) && (
                <Button
                  variant="ghost"
                  onClick={() => {
                    setFiltros({
                      q: "",
                      de: "",
                      ate: "",
                      entidade: "",
                      usuarioId: "",
                      ativo: "",
                    });
                    setConsulta((q) => ({ ...q, page: 1 }));
                  }}
                >
                  Limpar filtros
                </Button>
              )}
            </>
          }
        />
      )}
      <Sheet
        open={Boolean(escolhido)}
        onOpenChange={(aberto) => {
          if (!aberto) setEscolhido(undefined);
        }}
      >
        <SheetContent side="right" className="w-full sm:w-[70vw]">
          <SheetHeader>
            <SheetTitle>
              {escolhido?.tipo === "detalhe"
                ? "Detalhes da alteração"
                : (escolhido?.tipo === "criar" ? "Novo " : "Editar ") +
                  (secao === "grupos" ? "grupo" : "usuário")}
            </SheetTitle>
            <SheetDescription className="sr-only">
              {info.titulo}
            </SheetDescription>
          </SheetHeader>
          {escolhido?.tipo === "detalhe" && (
            <div className="grid gap-4">
              {["antes", "depois"].map((chave) => (
                <section key={chave} className="grid gap-2">
                  <h3 className="capitalize text-sm font-semibold">{chave}</h3>
                  <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-all rounded-md border bg-muted p-3 text-xs">
                    {JSON.stringify(escolhido.linha[chave], null, 2) ?? "—"}
                  </pre>
                </section>
              ))}
            </div>
          )}
          {escolhido &&
            escolhido.tipo !== "detalhe" &&
            (secao === "usuarios" || secao === "grupos") && (
              <PainelEditar
                key={escolhido.tipo === "criar" ? "novo" : escolhido.linha.id}
                secao={secao}
                url={
                  url +
                  "/opcoes" +
                  (escolhido.tipo === "editar"
                    ? "?id=" + escolhido.linha.id
                    : "")
                }
                escritorioId={escritorioId}
                alterarPermissoes={
                  admin &&
                  (escolhido.tipo === "criar" ||
                    Number(escolhido.linha.id) !== usuarioId)
                }
                onSalvar={() => {
                  setEscolhido(undefined);
                  setAviso("Cadastro salvo.");
                  atualizar((v) => v + 1);
                }}
              />
            )}
        </SheetContent>
      </Sheet>
    </PageContainer>
  );
}

function PainelEditar({
  url,
  ...props
}: { url: string } & Omit<Parameters<typeof FormularioAdmin>[0], "opcoes">) {
  const [opcoes, setOpcoes] = useState<OpcoesAdmin>();
  const [erro, setErro] = useState<ErroApi | Error>();
  const [versao, atualizar] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    setErro(undefined);
    requisitar<OpcoesAdmin>(url, { signal: c.signal })
      .then((item) => {
        if (!c.signal.aborted) setOpcoes(item);
      })
      .catch((e) => {
        if (!c.signal.aborted) setErro(e);
      });
    return () => c.abort();
  }, [url, versao]);
  if (erro instanceof ErroApi && erro.status === 403)
    return <NoPermissionState />;
  if (erro) return <ErrorState onRetry={() => atualizar((v) => v + 1)} />;
  return opcoes ? (
    <FormularioAdmin opcoes={opcoes} {...props} />
  ) : (
    <LoadingState />
  );
}
