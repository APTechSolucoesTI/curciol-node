"use client";

import {
  Button,
  Checkbox,
  Label,
  Popover,
  PopoverContent,
  PopoverTrigger,
  SearchInput,
} from "@curciol/ui";
import { ChevronDown, X } from "lucide-react";
import { useState } from "react";
import { EstadoAgenda, useAgenda, type Opcao, type Opcoes } from "./dados";

const normalizar = (texto: string) =>
  texto
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase("pt-BR");

export function FiltroSelecao({
  rotulo,
  selecionados,
  alterar,
  opcoes,
  versao,
}: {
  rotulo: string;
  selecionados: Opcao[];
  alterar: (opcoes: Opcao[]) => void;
  opcoes?: Opcao[];
  versao: number;
}) {
  const [busca, setBusca] = useState("");
  const [aberto, setAberto] = useState(false);
  const consulta = useAgenda<Opcoes>(
    !opcoes && aberto && busca.length >= 3
      ? `opcoes?${new URLSearchParams({ q: busca })}`
      : undefined,
    versao,
  );
  function alternar(opcao: Opcao) {
    if (selecionados.some(({ id }) => id === opcao.id))
      alterar(selecionados.filter(({ id }) => id !== opcao.id));
    else if (opcoes || selecionados.length < 50)
      alterar([...selecionados, opcao]);
  }
  function resultados(itens: Opcao[]) {
    return itens.length ? (
      <div className="max-h-56 overflow-auto">
        {itens.map((opcao) => {
          const marcada = selecionados.some(({ id }) => id === opcao.id);
          return (
            <Label
              key={opcao.id}
              className="flex min-h-11 items-center gap-2 rounded-md px-2 hover:bg-muted lg:min-h-8"
            >
              <Checkbox
                checked={marcada}
                onCheckedChange={() => alternar(opcao)}
                disabled={!opcoes && !marcada && selecionados.length >= 50}
              />
              <span>{opcao.nome}</span>
            </Label>
          );
        })}
      </div>
    ) : (
      <p className="text-sm text-muted-foreground">Nenhum resultado.</p>
    );
  }
  return (
    <div className="min-w-0 space-y-2">
      <Popover
        open={aberto}
        onOpenChange={(valor) => {
          setAberto(valor);
          if (!valor) setBusca("");
        }}
      >
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            className="min-h-11 w-full justify-between lg:min-h-8"
            aria-label={`Filtrar ${rotulo.toLowerCase()}`}
          >
            <span>
              {rotulo} · {selecionados.length || "Todos"}
            </span>
            <ChevronDown aria-hidden />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          aria-label={rotulo}
          className="w-72 max-w-[calc(100vw-2rem)] space-y-2"
        >
          <SearchInput
            label={`Buscar ${rotulo.toLowerCase()}`}
            onSearch={setBusca}
            placeholder={`Buscar ${rotulo.toLowerCase()}…`}
            delay={opcoes ? 0 : 350}
          />
          {opcoes ? (
            resultados(
              opcoes.filter(({ nome }) =>
                normalizar(nome).includes(normalizar(busca)),
              ),
            )
          ) : busca.length >= 3 ? (
            <EstadoAgenda consulta={consulta}>
              {({ clientes }) => resultados(clientes)}
            </EstadoAgenda>
          ) : (
            <p className="text-sm text-muted-foreground">
              Digite ao menos três caracteres.
            </p>
          )}
          {selecionados.length > 0 && (
            <Button size="sm" variant="ghost" onClick={() => alterar([])}>
              Limpar seleção
            </Button>
          )}
        </PopoverContent>
      </Popover>
      {selecionados.length > 0 && (
        <ul
          className="flex flex-wrap gap-1"
          aria-label={`Seleção de ${rotulo.toLowerCase()}`}
        >
          {selecionados.map((opcao) => (
            <li key={opcao.id} className="max-w-full">
              <Button
                size="sm"
                variant="secondary"
                className="min-h-11 max-w-full lg:min-h-7"
                onClick={() => alternar(opcao)}
                aria-label={`Remover ${opcao.nome}`}
                title={opcao.nome}
              >
                <span className="truncate">{opcao.nome}</span>
                <X aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
