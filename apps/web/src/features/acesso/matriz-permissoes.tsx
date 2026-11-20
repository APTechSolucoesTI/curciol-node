"use client";

import { Checkbox, Input, Label } from "@curciol/ui";
import { useId, useState } from "react";
export type Programa = {
  id: string;
  nome: string;
  modulo: string;
  acoes: string[];
};
export type Concessao = { programaId: number; acoes: string[] };
const textos: Record<string, string> = {
  ver: "Ver",
  criar: "Criar",
  editar: "Editar",
  excluir: "Excluir",
};
const modulos: Record<string, string> = {
  administracao: "Administração",
  financeiro: "Financeiro",
  pessoas: "Pessoas",
  configuracoes: "Configurações",
  agendamentos: "Agendamentos",
  processos: "Processos",
  tarefas: "Tarefas",
  documentos: "Documentos",
  contratos: "Contratos",
  dashboard: "Dashboard",
  atendimento: "Atendimento",
};
const buscaNormal = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function MatrizPermissoes({
  programas,
  valor,
  onChange,
}: {
  programas: Programa[];
  valor: Concessao[];
  onChange: (v: Concessao[]) => void;
}) {
  const prefixo = useId();
  const [busca, setBusca] = useState("");
  const concedidas = new Map(
    valor.map(({ programaId, acoes }) => [programaId, new Set(acoes)]),
  );
  const grupos = new Map<string, Programa[]>();
  for (const programa of programas) {
    const modulo = grupos.get(programa.modulo) ?? [];
    modulo.push(programa);
    grupos.set(programa.modulo, modulo);
  }
  function mudar(programa: Programa, acoes: string[], marcar: boolean) {
    const id = Number(programa.id);
    const itens = concedidas.get(id) ?? new Set<string>();
    for (const acao of acoes) marcar ? itens.add(acao) : itens.delete(acao);
    if (itens.size) concedidas.set(id, itens);
    else concedidas.delete(id);
  }
  function salvar() {
    onChange(
      [...concedidas].map(([programaId, acoes]) => ({
        programaId,
        acoes: [...acoes],
      })),
    );
  }
  const filtro = buscaNormal(busca.trim());
  return (
    <div className="grid gap-4">
      <div className="grid gap-2">
        <Label htmlFor={prefixo + "-busca"}>Buscar telas</Label>
        <Input
          id={prefixo + "-busca"}
          type="search"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Nome ou módulo"
        />
      </div>
      {[...grupos].map(([modulo, todos]) => {
        const visiveis = todos.filter((p) =>
          buscaNormal(p.nome + " " + (modulos[modulo] ?? modulo)).includes(
            filtro,
          ),
        );
        if (!visiveis.length) return null;
        const completa = todos.every((p) =>
          p.acoes.every((acao) => concedidas.get(Number(p.id))?.has(acao)),
        );
        const parcialmente = todos.some((p) =>
          p.acoes.some((acao) => concedidas.get(Number(p.id))?.has(acao)),
        );
        const idModulo = prefixo + "-" + modulo;
        return (
          <fieldset
            key={modulo}
            className="min-w-0 rounded-lg border bg-card p-3"
          >
            <legend className="px-2 text-sm font-semibold">
              {modulos[modulo] ?? modulo}
            </legend>
            <div className="mb-2 flex min-h-11 items-center gap-2 lg:min-h-8">
              <Checkbox
                id={idModulo}
                checked={
                  completa ? true : parcialmente ? "indeterminate" : false
                }
                onCheckedChange={(v) => {
                  for (const p of todos) mudar(p, p.acoes, v === true);
                  salvar();
                }}
              />
              <Label htmlFor={idModulo}>
                Marcar todas do módulo{" "}
                <span className="sr-only">{modulos[modulo] ?? modulo}</span>
              </Label>
            </div>
            {visiveis.map((p) => (
              <fieldset
                key={p.id}
                className="grid gap-2 border-t py-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] sm:items-start"
              >
                <legend className="sr-only">{p.nome}</legend>
                <span aria-hidden="true" className="text-sm font-medium">
                  {p.nome}
                </span>
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                  {p.acoes.map((acao) => {
                    const id = prefixo + "-" + p.id + "-" + acao;
                    return (
                      <div
                        key={acao}
                        className="flex min-h-11 items-center gap-2 lg:min-h-8"
                      >
                        <Checkbox
                          id={id}
                          checked={
                            concedidas.get(Number(p.id))?.has(acao) ?? false
                          }
                          onCheckedChange={(v) => {
                            mudar(p, [acao], v === true);
                            salvar();
                          }}
                        />
                        <Label htmlFor={id}>
                          {textos[acao] ?? acao}
                          <span className="sr-only"> {p.nome}</span>
                        </Label>
                      </div>
                    );
                  })}
                </div>
              </fieldset>
            ))}
          </fieldset>
        );
      })}
      {filtro &&
        !programas.some((p) =>
          buscaNormal(p.nome + " " + (modulos[p.modulo] ?? p.modulo)).includes(
            filtro,
          ),
        ) && (
          <p role="status" className="text-sm text-muted-foreground">
            Nenhuma tela encontrada.
          </p>
        )}
    </div>
  );
}
