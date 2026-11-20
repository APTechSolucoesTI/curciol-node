"use client";

import {
  schemaCadastroGeral,
  type SecaoCadastro,
} from "@curciol/shared/cadastros-gerais";
import { Button, ConfirmDialog, FormSection, Input, Label } from "@curciol/ui";
import { useEffect, useId, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { ErroApi, requisitar } from "../../lib/api-cliente";
import { BuscaReferencia } from "../pessoas/campos";
import { json, type Opcao } from "../pessoas/dados";
import {
  campos,
  rotulos,
  urlCadastro,
  type Campo,
  type Campos,
  type Linha,
} from "./dados";

export function FormularioCadastro({
  secao,
  registro,
  podeEditar,
  podeExcluir,
  onMutacao,
  onSalvo,
}: {
  secao: SecaoCadastro;
  registro?: Linha;
  podeEditar: boolean;
  podeExcluir: boolean;
  onMutacao: (ocupado: boolean) => void;
  onSalvo: (mensagem: string) => void;
}) {
  const chaves = campos[secao];
  const form = useForm<Campos>({
    defaultValues: Object.fromEntries(
      chaves.map((chave) => [
        chave,
        registro?.[chave] ?? (chave === "exigeRegistro" ? false : ""),
      ]),
    ),
  });
  const baseId = useId();
  const base = urlCadastro(secao);
  const url = registro ? base + "/" + registro.id : base;
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [referencia, setReferencia] = useState(registro?.referenciaNome);
  const [estados, setEstados] = useState<Opcao[]>();
  const [erroEstados, setErroEstados] = useState(false);
  const [tentativaEstados, setTentativaEstados] = useState(0);
  const trava = useRef(false);

  useEffect(() => {
    if (secao !== "cidades") return;
    const ctrl = new AbortController();
    setErroEstados(false);
    requisitar<Opcao[]>(base + "/opcoes", { signal: ctrl.signal })
      .then((lista) => {
        if (!ctrl.signal.aborted) setEstados(lista);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setErroEstados(true);
      });
    return () => ctrl.abort();
  }, [base, secao, tentativaEstados]);

  async function enviar(metodo: "POST" | "PUT" | "DELETE", valores?: Campos) {
    if (trava.current) return;
    setErro("");
    form.clearErrors();
    const dados =
      metodo === "DELETE"
        ? undefined
        : schemaCadastroGeral.safeParse({ ...valores, secao });
    if (dados && !dados.success) {
      for (const i of dados.error.issues)
        form.setError(i.path[0] as Campo, { message: i.message });
      setErro("Confira os campos destacados.");
      return;
    }
    trava.current = true;
    setOcupado(true);
    onMutacao(true);
    try {
      const resultado = await requisitar<{ usos?: string[] }>(
        url,
        json(metodo, dados?.data),
      );
      onSalvo(
        metodo === "DELETE"
          ? (secao === "ceps"
              ? "CEP removido do cache."
              : "Cadastro inativado.") +
              (resultado.usos?.length
                ? " Vínculos em " + resultado.usos.join(", ") + "."
                : "")
          : "Cadastro salvo.",
      );
    } catch (falha) {
      if (falha instanceof ErroApi)
        for (const [campo, problemas] of Object.entries(falha.campos ?? {})) {
          if (Object.hasOwn(rotulos, campo))
            form.setError(campo as Campo, { message: problemas[0] });
        }
      setErro(
        falha instanceof Error ? falha.message : "Não foi possível salvar.",
      );
      if (metodo === "DELETE") throw falha;
    } finally {
      trava.current = false;
      setOcupado(false);
      onMutacao(false);
    }
  }

  return (
    <form
      className="space-y-4 px-4 pb-4"
      noValidate
      onSubmit={form.handleSubmit((valores) =>
        enviar(registro ? "PUT" : "POST", valores),
      )}
    >
      {erro && (
        <p role="alert" className="text-sm text-destructive">
          {erro}
        </p>
      )}
      <fieldset disabled={!podeEditar || ocupado}>
        <FormSection title="Dados do cadastro">
          {chaves.map((chave) => {
            const id = baseId + "-" + chave;
            const problema = form.formState.errors[chave]?.message;
            const relacao = chave === "cidadeId" || chave === "pessoaId";
            const atual = form.watch(chave);
            return (
              <div key={chave} className="min-w-0 space-y-1">
                {relacao ? (
                  <BuscaReferencia
                    url={base}
                    label={rotulos[chave]}
                    selecao={
                      typeof atual === "string" && atual
                        ? (referencia ?? atual)
                        : undefined
                    }
                    selecionar={(opcao) => {
                      setReferencia(opcao.nome);
                      form.setValue(chave, opcao.id);
                    }}
                    limpar={() => form.setValue(chave, "")}
                  />
                ) : chave === "exigeRegistro" ? (
                  <label
                    htmlFor={id}
                    className="flex min-h-11 items-center gap-2 text-sm"
                  >
                    <input
                      id={id}
                      type="checkbox"
                      className="accent-primary"
                      {...form.register(chave)}
                    />
                    {rotulos[chave]}
                  </label>
                ) : (
                  <>
                    <Label htmlFor={id}>{rotulos[chave]}</Label>
                    {chave === "estadoId" ? (
                      <select
                        id={id}
                        className="min-h-11 w-full rounded-md border border-input bg-card px-3 text-sm lg:min-h-9"
                        aria-invalid={Boolean(problema)}
                        {...form.register(chave)}
                      >
                        <option value="">
                          {estados
                            ? "Selecione"
                            : erroEstados
                              ? "Estados indisponíveis"
                              : "Carregando…"}
                        </option>
                        {estados?.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.nome}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <Input
                        id={id}
                        inputMode={
                          chave === "percentual"
                            ? "decimal"
                            : chave === "cep" || chave === "codigoIbge"
                              ? "numeric"
                              : undefined
                        }
                        aria-invalid={Boolean(problema)}
                        aria-describedby={problema ? id + "-erro" : undefined}
                        {...form.register(chave)}
                      />
                    )}
                  </>
                )}
                {chave === "estadoId" && erroEstados && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setTentativaEstados((v) => v + 1)}
                  >
                    Tentar novamente
                  </Button>
                )}
                {problema && (
                  <p id={id + "-erro"} className="text-xs text-destructive">
                    {problema}
                  </p>
                )}
              </div>
            );
          })}
          {registro && (
            <div className="space-y-1 text-sm">
              <p>
                Código <span className="font-mono">{registro.id}</span>
              </p>
              {registro.criadoEm && (
                <p>
                  Criado em{" "}
                  {new Date(registro.criadoEm).toLocaleString("pt-BR", {
                    timeZone: "America/Sao_Paulo",
                  })}
                </p>
              )}
            </div>
          )}
        </FormSection>
      </fieldset>
      <div className="flex flex-wrap justify-end gap-2">
        {podeExcluir && registro && (
          <ConfirmDialog
            title={
              secao === "ceps" ? "Remover CEP do cache?" : "Inativar cadastro?"
            }
            description={
              secao === "ceps"
                ? "O CEP poderá ser consultado novamente."
                : "Os vínculos históricos serão preservados."
            }
            confirmLabel={secao === "ceps" ? "Remover" : "Inativar"}
            destructive
            onConfirm={() => enviar("DELETE")}
            trigger={
              <Button variant="destructive" disabled={ocupado}>
                {secao === "ceps" ? "Remover do cache" : "Inativar"}
              </Button>
            }
          />
        )}
        {podeEditar && (
          <Button type="submit" disabled={ocupado}>
            {ocupado ? "Salvando…" : "Salvar"}
          </Button>
        )}
      </div>
    </form>
  );
}
