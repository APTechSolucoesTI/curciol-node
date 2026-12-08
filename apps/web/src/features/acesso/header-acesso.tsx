"use client";

import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@curciol/ui";
import { Building2, UserRound } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { IconeFontAwesome } from "../../components/layout/icones-menu";
import { encerrarSessao, enviarAcesso, type Unidade } from "./dados";

export function HeaderAcesso({
  unidades,
  escritorioId,
  nome,
}: {
  unidades: Unidade[];
  escritorioId: number;
  nome: string;
}) {
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  async function mudar(id?: number) {
    setOcupado(true);
    setErro("");
    try {
      if (id === undefined) {
        await encerrarSessao();
      } else {
        await enviarAcesso("/escritorio", { id });
        window.location.replace("/");
      }
    } catch (e) {
      setErro(
        e instanceof Error ? e.message : "Não foi possível concluir a ação.",
      );
      setOcupado(false);
    }
  }
  return (
    <>
      {unidades.length > 1 && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Trocar escritório"
              disabled={ocupado}
            >
              <Building2 aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel>Escritório ativo</DropdownMenuLabel>
            {unidades.map(({ id, nome }) => (
              <DropdownMenuItem
                key={id}
                disabled={id === escritorioId}
                onSelect={() => mudar(id)}
              >
                {nome}
                {id === escritorioId ? " (ativo)" : ""}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Menu da conta"
            disabled={ocupado}
          >
            <UserRound aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuLabel>{nome}</DropdownMenuLabel>
          <DropdownMenuItem asChild>
            <Link href="/perfil">
              <UserRound aria-hidden="true" />
              Meu perfil
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link href="/perfil/preferencias">
              <IconeFontAwesome icone="fas:eye-dropper" />
              Preferências do sistema
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => mudar()}>
            <IconeFontAwesome icone="fas:sign-out-alt" />
            Sair
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {erro && (
        <p
          role="alert"
          className="absolute right-4 top-full max-w-60 rounded-md border bg-card p-2 text-sm"
        >
          {erro}
        </p>
      )}
    </>
  );
}
