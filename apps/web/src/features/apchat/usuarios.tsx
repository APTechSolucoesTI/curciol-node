"use client";

import {
  Button,
  ConfigurableTable,
  SearchInput,
  useEstadoListagem,
  type ColunaDef,
  type TableQuery,
  EmptyState,
  Input,
  Label,
  PageContainer,
  PageHeader,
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
  id: string;
  emailApmail: string | null;
  avisos: boolean;
  situacao: boolean | null;
  conferidoEm: string | null;
};
type Usuario = Dados["membros"][number];
const comparar = new Intl.Collator("pt-BR", {
  sensitivity: "base",
  numeric: true,
});
const normalizar = (valor: string) =>
  valor.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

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
  const [busca, setBusca] = useEstadoListagem("busca", "", true);
  const [consulta, setConsulta] = useEstadoListagem<TableQuery>("consulta", {
    page: 1,
    pageSize: 20,
  });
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
          body: JSON.stringify({
            usuarios: Object.entries(edicoes).map(([id, dados]) => ({
              id,
              ...dados,
            })),
          }),
        });
        setEdicoes({});
        setAviso("Usuários do APMail salvos.");
      } else {
        const dados = await requisitar<{
          situacao: string;
          reconhecidos?: number;
          total?: number;
        }>(urlApmail + "/" + acao, { method: "POST" });
        if (dados.situacao !== "ok")
          throw new Error("O APMail não confirmou a verificação.");
        setAviso(
          "APMail · " +
            dados.reconhecidos +
            " reconhecido(s), " +
            ((dados.total ?? 0) - (dados.reconhecidos ?? 0)) +
            " não reconhecido(s).",
        );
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
  const registrosApmail = new Map(
    apmail.dados?.map((registro) => [registro.id, registro]),
  );
  const atendentes = estado.dados?.atendentes ?? [];
  const valor = (usuario: Usuario, campo: string) => {
    const registro = registrosApmail.get(usuario.id);
    const edicao = edicoes[usuario.id];
    switch (campo) {
      case "nome":
        return usuario.nome;
      case "email":
        return usuario.email ?? "";
      case "atendente":
        return (
          atendentes.find(({ id }) => String(id) === usuario.atendente)?.nome ??
          "Sem vínculo"
        );
      case "emailApmail":
        return edicao?.email ?? registro?.emailApmail ?? "";
      case "avisos":
        return (edicao?.avisos ?? registro?.avisos !== false)
          ? "Ligadas"
          : "Desligadas";
      case "situacao":
        return registro?.situacao === true
          ? "Reconhecido"
          : registro?.situacao === false
            ? "Não reconhecido"
            : "—";
      default:
        return "";
    }
  };
  const colunas: ColunaDef<Usuario>[] = [
    {
      id: "nome",
      header: "Usuário",
      accessorKey: "nome",
      identificadora: true,
      filtro: { tipo: "texto" },
    },
    {
      id: "email",
      header: "E-mail",
      accessorFn: (usuario) => valor(usuario, "email") || "—",
      filtro: { tipo: "texto" },
    },
    {
      id: "atendente",
      header: "Atendente do APChat",
      accessorFn: (usuario) => valor(usuario, "atendente"),
      filtro: {
        tipo: "opcoes",
        opcoes: [
          { valor: "sem-vinculo", rotulo: "Sem vínculo" },
          ...atendentes.map(({ id, nome }) => ({
            valor: String(id),
            rotulo: nome,
          })),
        ],
      },
      cell: ({ row: { original: usuario } }) => (
        <>
          <Label htmlFor={"vinculo-" + usuario.id} className="sr-only">
            Atendente de {usuario.nome}
          </Label>
          <select
            id={"vinculo-" + usuario.id}
            value={usuario.atendente ?? ""}
            className="h-10 min-w-44 rounded-md border border-input bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            disabled={Boolean(mutacao) || estado.carregando}
            onChange={(e) => void executar(usuario.id, e.target.value)}
          >
            <option value="">Sem vínculo</option>
            {atendentes.map(({ id, nome }) => (
              <option value={id} key={id}>
                {nome}
              </option>
            ))}
          </select>
        </>
      ),
    },
  ];
  if (apmail.dados) {
    colunas.push(
      {
        id: "emailApmail",
        header: "E-mail de usuário do APMail",
        accessorFn: (u) => valor(u, "emailApmail"),
        filtro: { tipo: "texto" },
        cell: ({ row: { original: usuario } }) => (
          <Input
            type="email"
            className="min-w-48"
            aria-label={"E-mail do APMail de " + usuario.nome}
            placeholder={usuario.email ?? "E-mail do APMail"}
            value={valor(usuario, "emailApmail")}
            disabled={Boolean(mutacao)}
            onChange={(e) =>
              setEdicoes((atual) => ({
                ...atual,
                [usuario.id]: {
                  email: e.target.value,
                  avisos: valor(usuario, "avisos") === "Ligadas",
                },
              }))
            }
          />
        ),
      },
      {
        id: "avisos",
        header: "Notificações do APMail",
        accessorFn: (u) => valor(u, "avisos"),
        filtro: {
          tipo: "opcoes",
          opcoes: ["Ligadas", "Desligadas"].map((rotulo) => ({
            valor: rotulo,
            rotulo,
          })),
        },
        cell: ({ row: { original: usuario } }) => (
          <label className="flex min-h-10 items-center justify-center gap-2">
            <input
              type="checkbox"
              aria-label={"Notificações APMail de " + usuario.nome}
              checked={valor(usuario, "avisos") === "Ligadas"}
              disabled={Boolean(mutacao)}
              onChange={(e) =>
                setEdicoes((atual) => ({
                  ...atual,
                  [usuario.id]: {
                    email: valor(usuario, "emailApmail"),
                    avisos: e.target.checked,
                  },
                }))
              }
            />
            {valor(usuario, "avisos")}
          </label>
        ),
      },
      {
        id: "situacao",
        header: "Verificação do APMail",
        accessorFn: (u) => valor(u, "situacao"),
        filtro: {
          tipo: "opcoes",
          opcoes: ["Reconhecido", "Não reconhecido", "—"].map((rotulo) => ({
            valor: rotulo,
            rotulo,
          })),
        },
        cell: ({ row: { original: usuario } }) => {
          const conferidoEm = registrosApmail.get(usuario.id)?.conferidoEm;
          return (
            <>
              {valor(usuario, "situacao")}
              {conferidoEm && (
                <span className="block text-muted-foreground">
                  {new Date(conferidoEm).toLocaleString("pt-BR", {
                    timeZone: "America/Sao_Paulo",
                  })}
                </span>
              )}
            </>
          );
        },
      },
    );
  }
  const filtros = Object.entries(consulta.filters ?? {});
  const resultado = (estado.dados?.membros ?? []).filter(
    (usuario) =>
      normalizar(
        [usuario.nome, usuario.email, valor(usuario, "emailApmail")].join(" "),
      ).includes(normalizar(busca.trim())) &&
      filtros.every(([campo, filtro]) => {
        if (campo === "atendente")
          return filtro.split(",").includes(usuario.atendente || "sem-vinculo");
        const conteudo = valor(usuario, campo);
        return ["avisos", "situacao"].includes(campo)
          ? filtro.split(",").includes(conteudo)
          : normalizar(conteudo).includes(normalizar(filtro.trim()));
      }),
  );
  if (consulta.sort) {
    const campo = consulta.sort;
    const direcao = consulta.dir === "desc" ? -1 : 1;
    resultado.sort(
      (a, b) => direcao * comparar.compare(valor(a, campo), valor(b, campo)),
    );
  }
  const pagina = Math.min(
    consulta.page,
    Math.max(1, Math.ceil(resultado.length / consulta.pageSize)),
  );
  const inicio = (pagina - 1) * consulta.pageSize;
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
      {apmail.dados && (
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={Boolean(mutacao) || !Object.keys(edicoes).length}
            onClick={() => void alterarApmail("salvar")}
          >
            Salvar vínculos do APMail
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={Boolean(mutacao)}
            onClick={() => void alterarApmail("conferir")}
          >
            Conferir no APMail
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={Boolean(mutacao)}
            onClick={() => void alterarApmail("ligar")}
          >
            Vincular no APMail automaticamente
          </Button>
        </div>
      )}
      {!estado.dados || estado.erro ? (
        <EstadoApchat {...estado} />
      ) : (
        <ConfigurableTable
          listKey="integracoes-usuarios"
          ariaLabel="Usuários das integrações"
          columns={colunas}
          consultaInicial={consulta}
          data={{
            itens: resultado.slice(inicio, inicio + consulta.pageSize),
            total: resultado.length,
            page: pagina,
            pageSize: consulta.pageSize,
          }}
          getRowId={({ id }) => id}
          onChange={setConsulta}
          loading={estado.carregando}
          toolbar={
            <SearchInput
              label="Buscar usuários"
              placeholder="Buscar por nome ou e-mail…"
              defaultValue={busca}
              onSearch={(texto) => {
                setBusca(texto);
                setConsulta((anterior) => ({ ...anterior, page: 1 }));
              }}
            />
          }
          empty={
            <EmptyState
              title={
                busca || filtros.length
                  ? "Nenhum resultado para os filtros"
                  : "Nenhum usuário ativo neste escritório"
              }
            />
          }
        />
      )}
    </PageContainer>
  );
}
