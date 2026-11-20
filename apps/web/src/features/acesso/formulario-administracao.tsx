"use client";

import { schemaAdministracao } from "@curciol/shared/administracao";
import {
  Button,
  Checkbox,
  FormSection,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from "@curciol/ui";
import { useId, useState } from "react";
import { useForm } from "react-hook-form";
import { requisitar } from "../../lib/api-cliente";
import { ErroFormulario } from "./formularios";
import {
  MatrizPermissoes,
  type Concessao,
  type Programa,
} from "./matriz-permissoes";

type Opcao = { id: string; nome: string };
export type OpcoesAdmin = {
  escritorios: Opcao[];
  grupos: Opcao[];
  programas: Programa[];
  registro?: {
    id: string;
    nome: string;
    login?: string;
    email?: string;
    descricao?: string;
  };
  unidades?: { id: string; padrao?: boolean }[];
  papeis?: { id: string }[];
  permissoes?: { programaId: string; acoes: string[] }[];
};
type Campos = {
  nome: string;
  descricao: string;
  login: string;
  email: string;
  senha: string;
  confirmacao: string;
};

export function FormularioAdmin({
  secao,
  opcoes,
  escritorioId,
  alterarPermissoes,
  onSalvar,
}: {
  secao: "usuarios" | "grupos";
  opcoes: OpcoesAdmin;
  escritorioId: number;
  alterarPermissoes: boolean;
  onSalvar: () => void;
}) {
  const prefixo = useId();
  const usuario = secao === "usuarios";
  const [unidades, setUnidades] = useState(
    (opcoes.unidades ?? [{ id: String(escritorioId) }]).map(({ id }) =>
      Number(id),
    ),
  );
  const [grupos, setGrupos] = useState(
    (opcoes.papeis ?? []).map(({ id }) => Number(id)),
  );
  const [padrao, setPadrao] = useState(
    opcoes.unidades?.find((o) => o.padrao)?.id ?? "automatico",
  );
  const [permissoes, setPermissoes] = useState<Concessao[]>(
    (opcoes.permissoes ?? []).map((p) => ({
      ...p,
      programaId: Number(p.programaId),
    })),
  );
  const [erro, setErro] = useState("");
  const {
    register,
    handleSubmit,
    formState: { isSubmitting },
  } = useForm<Campos>({
    defaultValues: {
      nome: opcoes.registro?.nome ?? "",
      login: opcoes.registro?.login ?? "",
      email: opcoes.registro?.email ?? "",
      descricao: opcoes.registro?.descricao ?? "",
      senha: "",
      confirmacao: "",
    },
  });
  async function salvar(entrada: Campos) {
    setErro("");
    if (usuario && entrada.senha !== entrada.confirmacao) {
      setErro("As senhas não conferem.");
      return;
    }
    const id = opcoes.registro ? Number(opcoes.registro.id) : undefined;
    const dados = usuario
      ? {
          operacao: "usuario",
          id,
          nome: entrada.nome,
          login: entrada.login,
          email: entrada.email,
          senha: entrada.senha,
          escritorios: unidades,
          escritorioPadrao: unidades.includes(Number(padrao))
            ? Number(padrao)
            : undefined,
          grupos,
          permissoes,
        }
      : {
          operacao: "grupo",
          id,
          nome: entrada.nome,
          descricao: entrada.descricao,
          permissoes,
        };
    const validado = schemaAdministracao.safeParse(dados);
    if (!validado.success) {
      setErro("Confira os campos obrigatórios e os dados informados.");
      return;
    }
    try {
      await requisitar("/api/administracao/acoes", {
        method: "POST",
        body: JSON.stringify(validado.data),
      });
      onSalvar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar.");
    }
  }
  function marcar(
    opcoes: Opcao[],
    selecionados: number[],
    definir: (v: number[]) => void,
    tipo: string,
  ) {
    return opcoes.map((o) => {
      const id = Number(o.id);
      const campo = prefixo + "-" + tipo + "-" + o.id;
      return (
        <div key={o.id} className="flex min-h-11 items-center gap-2 lg:min-h-8">
          <Checkbox
            id={campo}
            disabled={tipo === "office" && id === escritorioId}
            checked={selecionados.includes(id)}
            onCheckedChange={(v) =>
              definir(
                v === true
                  ? [...selecionados, id]
                  : selecionados.filter((n) => n !== id),
              )
            }
          />
          <Label htmlFor={campo}>{o.nome}</Label>
        </div>
      );
    });
  }
  return (
    <form className="grid gap-4" onSubmit={handleSubmit(salvar)}>
      <FormSection title="Dados do cadastro">
        <div className="grid gap-2">
          <Label htmlFor={prefixo + "nome"}>Nome</Label>
          <Input
            id={prefixo + "nome"}
            required
            maxLength={160}
            {...register("nome")}
          />
        </div>
        {usuario ? (
          <>
            <div className="grid gap-2">
              <Label htmlFor={prefixo + "login"}>Usuário</Label>
              <Input
                id={prefixo + "login"}
                required
                autoComplete="off"
                {...register("login")}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={prefixo + "email"}>E-mail</Label>
              <Input
                id={prefixo + "email"}
                type="email"
                {...register("email")}
              />
            </div>
            {alterarPermissoes && (
              <>
                <div className="grid gap-2">
                  <Label htmlFor={prefixo + "senha"}>
                    Senha{opcoes.registro ? " nova" : ""}
                  </Label>
                  <Input
                    id={prefixo + "senha"}
                    type="password"
                    autoComplete="new-password"
                    required={!opcoes.registro}
                    {...register("senha")}
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor={prefixo + "confirmacao"}>
                    Confirmar senha
                  </Label>
                  <Input
                    id={prefixo + "confirmacao"}
                    type="password"
                    autoComplete="new-password"
                    required={!opcoes.registro}
                    {...register("confirmacao")}
                  />
                </div>
              </>
            )}
          </>
        ) : (
          <div className="grid gap-2">
            <Label htmlFor={prefixo + "descricao"}>Descrição</Label>
            <Textarea
              id={prefixo + "descricao"}
              maxLength={1000}
              {...register("descricao")}
            />
          </div>
        )}
      </FormSection>
      {usuario && alterarPermissoes && (
        <>
          <FormSection title="Escritórios">
            {marcar(opcoes.escritorios, unidades, setUnidades, "office")}
            <div className="grid gap-2">
              <Label htmlFor={prefixo + "padrao"}>Escritório padrão</Label>
              <Select
                value={
                  unidades.includes(Number(padrao)) ? padrao : "automatico"
                }
                onValueChange={setPadrao}
              >
                <SelectTrigger id={prefixo + "padrao"}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="automatico">
                    Manter seleção automática
                  </SelectItem>
                  {opcoes.escritorios
                    .filter((o) => unidades.includes(Number(o.id)))
                    .map((o) => (
                      <SelectItem key={o.id} value={o.id}>
                        {o.nome}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
          </FormSection>
          <FormSection title="Grupos">
            {marcar(opcoes.grupos, grupos, setGrupos, "grupo")}
          </FormSection>
        </>
      )}
      {alterarPermissoes && (
        <section className="grid gap-3">
          <h3 className="text-base font-semibold">
            {usuario ? "Permissões diretas" : "Permissões por tela"}
          </h3>
          <MatrizPermissoes
            programas={opcoes.programas}
            valor={permissoes}
            onChange={setPermissoes}
          />
        </section>
      )}
      <ErroFormulario mensagem={erro} />
      <Button
        type="submit"
        disabled={isSubmitting}
        className="justify-self-end"
      >
        {isSubmitting ? "Salvando…" : "Salvar"}
      </Button>
    </form>
  );
}
