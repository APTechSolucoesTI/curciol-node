"use client";

import type { EscritorioDetalhe } from "@curciol/core/escritorio";
import {
  Button,
  ConfirmDialog,
  DialogFooter,
  FormSection,
  Input,
  Label,
} from "@curciol/ui";
import {
  useId,
  useRef,
  useState,
  type FormEvent,
  type HTMLInputTypeAttribute,
} from "react";
import { useForm } from "react-hook-form";
import { formatarCnpj, schemaEscritorio } from "@curciol/shared/escritorio";
import { api, ErroEscritorio, requisitar } from "./dados";
import { ConfiguracaoApchat } from "../apchat/configuracao";
import { ConfiguracaoApmail, ConfiguracaoSmtp } from "../email/configuracao";

type Campo = {
  nome: keyof typeof schemaEscritorio.shape;
  rotulo: string;
  tipo?: HTMLInputTypeAttribute;
  opcional?: true;
};
type Valores = Record<Campo["nome"], string>;
const cadastro: Campo[] = [
  { nome: "nome", rotulo: "Nome" },
  { nome: "codigo", rotulo: "Código do escritório" },
  { nome: "cnpj", rotulo: "CNPJ" },
  { nome: "telefone", rotulo: "Telefone", tipo: "tel" },
  { nome: "email", rotulo: "E-mail", tipo: "email" },
];
const endereco: Campo[] = [
  { nome: "cep", rotulo: "CEP" },
  { nome: "cidadeId", rotulo: "Código da cidade" },
  { nome: "bairro", rotulo: "Bairro" },
  { nome: "endereco", rotulo: "Endereço" },
  { nome: "numero", rotulo: "Número", opcional: true },
  { nome: "complemento", rotulo: "Complemento", opcional: true },
];
const sistema: Campo[] = [
  { nome: "urlSistema", rotulo: "URL do sistema", tipo: "url", opcional: true },
  {
    nome: "cronAvisoWhatsapp",
    rotulo: "WhatsApp para avisos do cron",
    tipo: "tel",
    opcional: true,
  },
];
const campos = [...cadastro, ...endereco, ...sistema];
const integracoes = {
  apchat: "APChat",
  apmail: "APMail",
  smtp: "SMTP",
} as const;

type Props = {
  registro?: EscritorioDetalhe;
  podeEditar: boolean;
  podeInativar: boolean;
  podeConfigurarApchat?: boolean;
  onSalvo: (mensagem: string) => void;
  onFechar: () => void;
  onMutacao: (ativa: boolean) => void;
};

export function FormularioEscritorio({
  registro,
  podeEditar,
  podeInativar,
  podeConfigurarApchat,
  onSalvo,
  onFechar,
  onMutacao,
}: Props) {
  const baseId = useId();
  const [erroGeral, setErroGeral] = useState("");
  const [erroLogo, setErroLogo] = useState("");
  const [enviandoLogo, setEnviandoLogo] = useState(false);
  const [temLogo, setTemLogo] = useState(registro?.temLogo ?? false);
  const [logoAtualizado, setLogoAtualizado] = useState(false);
  const emCurso = useRef(false);
  const {
    register,
    handleSubmit,
    clearErrors,
    setError,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<Valores>({
    defaultValues: Object.fromEntries(
      campos.map(({ nome }) => {
        const valor = registro?.[nome] ?? "";
        return [nome, nome === "cnpj" ? formatarCnpj(valor) : valor];
      }),
    ),
  });
  const url = registro ? api + "/" + registro.id : api;
  const ocupado = isSubmitting || enviandoLogo;

  async function salvar(valores: Valores) {
    if (emCurso.current) return;
    clearErrors();
    setErroGeral("");
    const entrada = {
      ...valores,
      cronAvisoWhatsapp: registro
        ? valores.cronAvisoWhatsapp
        : valores.cronAvisoWhatsapp || undefined,
    };
    const validacao = schemaEscritorio.safeParse(entrada);
    if (!validacao.success) {
      validacao.error.issues.forEach(({ path, message }, indice) =>
        setError(
          path[0] as keyof Valores,
          { message },
          { shouldFocus: indice === 0 },
        ),
      );
      return;
    }

    emCurso.current = true;
    onMutacao(true);
    try {
      await requisitar(url, {
        method: registro ? "PUT" : "POST",
        body: JSON.stringify(entrada),
      });
      onSalvo(registro ? "Escritório atualizado." : "Escritório cadastrado.");
    } catch (erro) {
      if (erro instanceof ErroEscritorio && erro.campos) {
        for (const [indice, [nome, mensagens]] of Object.entries(
          erro.campos,
        ).entries())
          setError(
            nome as keyof Valores,
            { message: mensagens[0] },
            { shouldFocus: indice === 0 },
          );
      } else {
        setErroGeral(
          erro instanceof ErroEscritorio
            ? erro.message
            : "Não foi possível salvar o escritório.",
        );
      }
    } finally {
      emCurso.current = false;
      onMutacao(false);
    }
  }

  async function enviarLogo(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (emCurso.current) return;
    const formulario = evento.currentTarget;
    emCurso.current = true;
    onMutacao(true);
    setEnviandoLogo(true);
    setLogoAtualizado(false);
    setErroLogo("");
    try {
      await requisitar(url + "/logo", {
        method: "POST",
        body: new FormData(formulario),
      });
      setTemLogo(true);
      setLogoAtualizado(true);
      formulario.reset();
    } catch (erro) {
      setErroLogo(
        erro instanceof ErroEscritorio
          ? erro.message
          : "Não foi possível enviar o logo.",
      );
    } finally {
      setEnviandoLogo(false);
      emCurso.current = false;
      onMutacao(false);
    }
  }

  function exibirCampos(grupo: Campo[]) {
    return grupo.map(({ nome, rotulo, tipo, opcional }) => {
      const id = baseId + "-" + nome;
      const mensagem = errors[nome]?.message;
      const descricao =
        nome === "cronAvisoWhatsapp" && !registro ? id + "-ajuda" : undefined;
      return (
        <div key={nome} className="min-w-0 space-y-2">
          <Label htmlFor={id}>{rotulo}</Label>
          <Input
            id={id}
            type={tipo}
            inputMode={
              ["cnpj", "cep", "cidadeId"].includes(nome) ? "numeric" : undefined
            }
            required={!opcional && podeEditar}
            readOnly={!podeEditar}
            disabled={ocupado}
            aria-invalid={Boolean(mensagem)}
            aria-describedby={mensagem ? id + "-erro" : descricao}
            {...register(nome, {
              onBlur: (evento) => {
                if (nome === "cnpj")
                  setValue(nome, formatarCnpj(evento.target.value));
              },
            })}
          />
          {descricao && (
            <p id={descricao} className="text-xs text-muted-foreground">
              Se vazio, será usado o número padrão.
            </p>
          )}
          {mensagem && (
            <p
              id={id + "-erro"}
              role="alert"
              className="text-xs text-destructive"
            >
              {mensagem}
            </p>
          )}
        </div>
      );
    });
  }

  return (
    <div className="grid gap-4">
      <form
        id={baseId + "-form"}
        onSubmit={handleSubmit(salvar)}
        noValidate
        className="grid gap-4"
      >
        <FormSection title="Dados cadastrais">
          {exibirCampos(cadastro)}
        </FormSection>
        <FormSection title="Endereço">{exibirCampos(endereco)}</FormSection>
        <FormSection title="Sistema e avisos">
          {exibirCampos(sistema)}
        </FormSection>
        {erroGeral && (
          <p role="alert" className="text-sm text-destructive">
            {erroGeral}
          </p>
        )}
      </form>
      {registro && (
        <>
          <FormSection title="Logo para documentos">
            {temLogo ? (
              <Button variant="outline" asChild className="w-fit">
                <a href={url + "/logo"} download>
                  Baixar logo atual
                </a>
              </Button>
            ) : (
              <p className="text-sm text-muted-foreground">
                Nenhum logo cadastrado.
              </p>
            )}
            {podeEditar && (
              <form
                onSubmit={enviarLogo}
                className="grid gap-2 sm:col-span-2"
                aria-label="Enviar logo"
              >
                <Label htmlFor={baseId + "-logo"}>
                  Imagem do logo (PNG ou JPG)
                </Label>
                <Input
                  id={baseId + "-logo"}
                  name="arquivo"
                  type="file"
                  accept=".png,.jpg,.jpeg"
                  disabled={ocupado}
                  required
                />
                <Button
                  type="submit"
                  variant="outline"
                  disabled={ocupado}
                  className="w-fit"
                >
                  {enviandoLogo ? "Enviando…" : "Enviar logo"}
                </Button>
                {erroLogo && (
                  <p role="alert" className="text-sm text-destructive">
                    {erroLogo}
                  </p>
                )}
                {logoAtualizado && (
                  <p role="status" className="text-sm">
                    Logo atualizado.
                  </p>
                )}
              </form>
            )}
          </FormSection>
          <FormSection title="Integrações">
            {Object.entries(integracoes).filter(([tipo]) => !podeConfigurarApchat || tipo !== "apchat").map(([tipo, rotulo]) => (
              <div
                key={tipo}
                className="flex flex-wrap items-center gap-2 text-sm"
              >
                <span>{rotulo}</span>
                <span className="rounded-sm border bg-muted px-2 py-1 text-xs text-foreground">
                  {registro.integracoes[tipo as keyof typeof integracoes]
                    ? "Configurado"
                    : "Não configurado"}
                </span>
              </div>
            ))}
          </FormSection>
          {podeConfigurarApchat && <ConfiguracaoApchat escritorioId={registro.id} inicial={registro.integracoes.apchat} />}
          {podeConfigurarApchat && <ConfiguracaoApmail escritorioId={registro.id} />}
          {podeEditar && <ConfiguracaoSmtp escritorioId={registro.id} admin={Boolean(podeConfigurarApchat)} />}
        </>
      )}
      <DialogFooter className="mt-0 justify-between">
        {acaoInativar()}
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          <Button variant="outline" disabled={ocupado} onClick={onFechar}>
            {podeEditar ? "Cancelar" : "Fechar"}
          </Button>
          {podeEditar && (
            <Button disabled={ocupado} type="submit" form={baseId + "-form"}>
              {isSubmitting ? "Salvando…" : "Salvar"}
            </Button>
          )}
        </div>
      </DialogFooter>
    </div>
  );

  function acaoInativar() {
    if (!registro || !podeInativar) return null;
    return (
      <ConfirmDialog
        trigger={
          <Button variant="outline" disabled={ocupado}>
            Inativar escritório
          </Button>
        }
        title="Inativar escritório?"
        description="O escritório deixará de aparecer na listagem de ativos. Os dados cadastrados serão preservados."
        confirmLabel="Inativar"
        destructive
        onConfirm={async () => {
          if (emCurso.current) return;
          emCurso.current = true;
          onMutacao(true);
          try {
            await requisitar(url, { method: "DELETE" });
            onSalvo("Escritório inativado.");
          } finally {
            emCurso.current = false;
            onMutacao(false);
          }
        }}
      />
    );
  }
}
