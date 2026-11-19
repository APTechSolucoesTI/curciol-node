"use client";

import { createContext, type ReactNode } from "react";
import type { ColumnSettings } from "./column-settings-dialog";

export type PreferenciasTabela = {
  ler(listKey: string, signal: AbortSignal): Promise<ColumnSettings | null>;
  salvar(listKey: string, preferencias: ColumnSettings): Promise<void>;
};

export const ContextoPreferenciasTabela =
  createContext<PreferenciasTabela | null>(null);

export function PreferenciasTabelaProvider({
  value,
  children,
}: {
  value: PreferenciasTabela;
  children: ReactNode;
}) {
  return (
    <ContextoPreferenciasTabela.Provider value={value}>
      {children}
    </ContextoPreferenciasTabela.Provider>
  );
}
