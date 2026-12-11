"use client";

import {
  createContext,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";

const ContextoCabecalho = createContext<{
  icone?: ReactNode;
  barra: HTMLDivElement | null;
  definirBarra: (valor: HTMLDivElement | null) => void;
  listagem: boolean;
  registrarListagem: () => () => void;
} | null>(null);

export function CabecalhoListagemProvider({
  icone,
  children,
}: {
  icone?: ReactNode;
  children: ReactNode;
}) {
  const [barra, definirBarra] = useState<HTMLDivElement | null>(null);
  const [quantidade, setQuantidade] = useState(0);
  const registrarListagem = useMemo(
    () => () => {
      setQuantidade((valor) => valor + 1);
      return () => setQuantidade((valor) => valor - 1);
    },
    [],
  );
  return (
    <ContextoCabecalho.Provider
      value={{
        icone,
        barra,
        definirBarra,
        listagem: quantidade > 0,
        registrarListagem,
      }}
    >
      {children}
    </ContextoCabecalho.Provider>
  );
}

export function useCabecalhoListagem() {
  return useContext(ContextoCabecalho);
}
