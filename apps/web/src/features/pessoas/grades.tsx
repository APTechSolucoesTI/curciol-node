"use client";

import { Button, FormSection } from "@curciol/ui";
import { Plus, Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { useFieldArray } from "react-hook-form";
import { ErroApi, requisitar } from "../../lib/api-cliente";
import { BuscaReferencia, Campo, type Form } from "./campos";
import { json, type PessoaDetalhe } from "./dados";

export function EnderecosPessoa({
  form,
  registro,
  url,
  editavel,
}: {
  form: Form;
  registro?: PessoaDetalhe;
  url: string;
  editavel: boolean;
}) {
  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: "enderecos",
    keyName: "chave",
  });
  const [nomes, setNomes] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      (registro?.enderecos ?? []).map((e) => [
        e.cidadeId,
        e.cidade + " - " + e.uf,
      ]),
    ),
  );
  const [buscando, setBuscando] = useState<string>();
  const [erros, setErros] = useState<Record<string, string>>({});
  const id = useId();

  async function buscar(indice: number, chave: string) {
    if (buscando) return;
    const cep = form.getValues(`enderecos.${indice}.cep`);
    setBuscando(chave);
    setErros((e) => ({ ...e, [chave]: "" }));
    try {
      const retorno = await requisitar<{
        cidadeId: string | null;
        cidade: string | null;
        uf: string | null;
        bairro: string | null;
        rua: string | null;
      } | null>(
        url + "/consulta",
        json("POST", { tipo: "cep", valor: cep, id: registro?.id }),
      );
      if (!retorno) {
        setErros((e) => ({
          ...e,
          [chave]:
            "Não foi possível consultar o CEP agora. Preencha o endereço manualmente.",
        }));
        return;
      }
      if (retorno.cidadeId) {
        const codigo = retorno.cidadeId;
        setNomes((e) => ({
          ...e,
          [codigo]: [retorno.cidade, retorno.uf].filter(Boolean).join(" - "),
        }));
        form.setValue(`enderecos.${indice}.cidadeId`, codigo, {
          shouldValidate: true,
        });
      }
      if (retorno.rua)
        form.setValue(`enderecos.${indice}.rua`, retorno.rua, {
          shouldValidate: true,
        });
      if (retorno.bairro)
        form.setValue(`enderecos.${indice}.bairro`, retorno.bairro, {
          shouldValidate: true,
        });
    } catch (erro) {
      setErros((e) => ({
        ...e,
        [chave]:
          erro instanceof ErroApi
            ? erro.message
            : "Não foi possível consultar o CEP.",
      }));
    } finally {
      setBuscando(undefined);
    }
  }

  return (
    <div className="space-y-4">
      {fields.map((linha, i) => {
        const cidadeId = form.watch(`enderecos.${i}.cidadeId`) ?? "";
        return (
          <FormSection key={linha.chave} title="Endereço">
            <div className="flex items-end gap-2">
              <div className="grow">
                <Campo
                  form={form}
                  name={`enderecos.${i}.cep`}
                  label="CEP"
                  requerido
                />
              </div>
              {editavel && (
                <Button
                  variant="outline"
                  disabled={Boolean(buscando)}
                  onClick={() => void buscar(i, linha.chave)}
                >
                  {buscando === linha.chave ? "Buscando…" : "Buscar CEP"}
                </Button>
              )}
            </div>
            <BuscaReferencia
              url={url}
              modo="cidades"
              label="Cidade"
              selecao={nomes[cidadeId] ?? (cidadeId || undefined)}
              limpar={() => form.setValue(`enderecos.${i}.cidadeId`, "")}
              selecionar={(o) => {
                setNomes((v) => ({ ...v, [o.id]: o.nome }));
                form.setValue(`enderecos.${i}.cidadeId`, o.id, {
                  shouldValidate: true,
                });
              }}
            />
            {erros[linha.chave] && (
              <p
                role="alert"
                className="text-sm text-destructive sm:col-span-2"
              >
                {erros[linha.chave]}
              </p>
            )}
            <Campo
              form={form}
              name={`enderecos.${i}.rua`}
              label="Rua"
              requerido
            />
            <Campo
              form={form}
              name={`enderecos.${i}.bairro`}
              label="Bairro"
              requerido
            />
            <Campo
              form={form}
              name={`enderecos.${i}.numero`}
              label="Número"
              requerido
            />
            <Campo
              form={form}
              name={`enderecos.${i}.complemento`}
              label="Complemento"
            />
            <label
              htmlFor={id + linha.chave}
              className="flex min-h-11 items-center gap-2 text-sm"
            >
              <input
                id={id + linha.chave}
                type="checkbox"
                checked={form.watch(`enderecos.${i}.principal`)}
                onChange={(e) =>
                  fields.forEach((_, j) =>
                    form.setValue(
                      `enderecos.${j}.principal`,
                      e.target.checked && i === j,
                    ),
                  )
                }
              />{" "}
              Principal
            </label>
            {editavel && (
              <Button
                variant="ghost"
                disabled={Boolean(buscando)}
                aria-label="Remover endereço"
                onClick={() => remove(i)}
              >
                <Trash2 aria-hidden="true" /> Remover
              </Button>
            )}
          </FormSection>
        );
      })}
      {editavel && (
        <Button
          variant="outline"
          disabled={Boolean(buscando)}
          onClick={() =>
            append({
              cidadeId: "",
              cep: "",
              rua: "",
              bairro: "",
              numero: "",
              complemento: "",
              principal: !fields.length,
            })
          }
        >
          <Plus aria-hidden="true" />
          Adicionar endereço
        </Button>
      )}
      {!fields.length && !editavel && (
        <p className="text-sm text-muted-foreground">
          Nenhum endereço cadastrado.
        </p>
      )}
    </div>
  );
}

export function ContatosPessoa({
  form,
  registro,
  url,
  editavel,
}: {
  form: Form;
  registro?: PessoaDetalhe;
  url: string;
  editavel: boolean;
}) {
  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: "contatos",
    keyName: "chave",
  });
  const [avisos, setAvisos] = useState<Record<string, string>>({});
  async function conferir(i: number, chave: string, valor: string) {
    if (!valor.trim()) return;
    const antes = valor;
    try {
      const info = await requisitar<{
        invalido: boolean;
        dono: { nome: string } | null;
      }>(
        url + "/consulta",
        json("POST", { tipo: "telefone", valor, id: registro?.id }),
      );
      if (form.getValues(`contatos.${i}.telefone`) !== antes) return;
      setAvisos((v) => ({
        ...v,
        [chave]: info.invalido
          ? "Telefone inválido. Confira o DDD e o número."
          : info.dono
            ? "Número cadastrado como principal de " + info.dono.nome + "."
            : "",
      }));
      if (
        info.dono &&
        !form.getValues(`contatos.${i}.nome`) &&
        !form.getValues(`contatos.${i}.principal`)
      )
        form.setValue(`contatos.${i}.nome`, info.dono.nome);
    } catch {}
  }
  return (
    <div className="space-y-4">
      {fields.map((linha, i) => (
        <FormSection key={linha.chave} title="Contato">
          <Campo
            form={form}
            name={`contatos.${i}.nome`}
            label="Nome do contato"
            readOnly={Boolean(form.watch(`contatos.${i}.principal`))}
          />
          <Campo
            form={form}
            name={`contatos.${i}.descricao`}
            label="Descrição"
          />
          <Campo
            form={form}
            name={`contatos.${i}.telefone`}
            label="Telefone"
            type="tel"
            aoSair={
              editavel ? (v) => void conferir(i, linha.chave, v) : undefined
            }
          />
          <Campo
            form={form}
            name={`contatos.${i}.email`}
            label="E-mail do contato"
            type="email"
          />
          {avisos[linha.chave] && (
            <p
              role="status"
              className="text-sm text-muted-foreground sm:col-span-2"
            >
              {avisos[linha.chave]}
            </p>
          )}
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={Boolean(form.watch(`contatos.${i}.principal`))}
              onChange={(e) => {
                const principal = e.target.checked;
                if (principal) {
                  fields.forEach((_, j) =>
                    form.setValue(`contatos.${j}.principal`, i === j),
                  );
                  form.setValue(
                    "telefone",
                    form.getValues(`contatos.${i}.telefone`) ?? "",
                  );
                  form.setValue(
                    "email",
                    form.getValues(`contatos.${i}.email`) ?? "",
                  );
                } else form.setValue(`contatos.${i}.principal`, false);
              }}
            />{" "}
            Contato principal
          </label>
          {editavel && (
            <Button
              variant="ghost"
              aria-label="Remover contato"
              onClick={() => remove(i)}
            >
              <Trash2 aria-hidden="true" /> Remover
            </Button>
          )}
        </FormSection>
      ))}
      {registro?.contatos
        .filter((c) => c.representanteId)
        .map((c) => (
          <p
            key={c.id}
            className="rounded-md border border-border px-3 py-2 text-sm"
          >
            {c.nome} · {c.telefone ?? c.email}
          </p>
        ))}
      {editavel && (
        <Button
          variant="outline"
          onClick={() =>
            append({
              nome: "",
              descricao: "",
              telefone: "",
              email: "",
              principal: false,
            })
          }
        >
          <Plus aria-hidden="true" />
          Adicionar contato
        </Button>
      )}
      {!fields.length && !editavel && (
        <p className="text-sm text-muted-foreground">
          Nenhum contato cadastrado.
        </p>
      )}
    </div>
  );
}

export function RepresentantesPessoa({
  form,
  registro,
  url,
  novo,
  acrescentado,
  editavel,
}: {
  form: Form;
  registro?: PessoaDetalhe;
  url: string;
  novo?: () => void;
  acrescentado?: { linha: number; id: string; nome: string };
  editavel: boolean;
}) {
  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: "representantes",
    keyName: "chave",
  });
  const [nomes, setNomes] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      (registro?.representantes ?? []).map((r) => [r.representanteId, r.nome]),
    ),
  );
  return (
    <div className="space-y-4">
      {fields.map((linha, i) => {
        const id = form.watch(`representantes.${i}.representanteId`) ?? "";
        return (
          <FormSection key={linha.chave} title="Representante legal">
            <BuscaReferencia
              url={url}
              modo="representantes"
              label="Representante legal"
              selecao={
                nomes[id] ??
                (acrescentado && id === acrescentado.id
                  ? acrescentado.nome
                  : id || undefined)
              }
              selecionar={(o) => {
                setNomes((v) => ({ ...v, [o.id]: o.nome }));
                form.setValue(`representantes.${i}.representanteId`, o.id);
              }}
              limpar={() =>
                form.setValue(`representantes.${i}.representanteId`, "")
              }
            />
            <Campo
              form={form}
              name={`representantes.${i}.descricao`}
              label="Descrição do vínculo"
              requerido
            />
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={form.watch(`representantes.${i}.principal`)}
                onChange={(e) =>
                  fields.forEach((_, j) =>
                    form.setValue(
                      `representantes.${j}.principal`,
                      e.target.checked && i === j,
                    ),
                  )
                }
              />{" "}
              Representante principal
            </label>
            {editavel && (
              <Button
                variant="ghost"
                aria-label="Remover representante"
                onClick={() => remove(i)}
              >
                <Trash2 aria-hidden="true" /> Remover
              </Button>
            )}
          </FormSection>
        );
      })}
      {editavel && (
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() =>
              append({
                representanteId: "",
                descricao: "",
                principal: !fields.length,
              })
            }
          >
            <Plus aria-hidden="true" />
            Adicionar vínculo
          </Button>
          {novo && (
            <Button variant="outline" onClick={novo}>
              Novo representante
            </Button>
          )}
        </div>
      )}
      {!fields.length && !editavel && (
        <p className="text-sm text-muted-foreground">
          Nenhum representante vinculado.
        </p>
      )}
    </div>
  );
}
