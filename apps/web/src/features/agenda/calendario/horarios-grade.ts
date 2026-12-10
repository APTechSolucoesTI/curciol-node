type Faixa = { inicio: number; fim: number };

// Uma hora ocupa 60 px, inclusive quando a duração configurada é menor.
export function guiasDeHora(inicio: number, fim: number) {
  return Array.from(
    { length: Math.ceil((fim - inicio) / 60) },
    (_, i) => inicio + i * 60,
  );
}

export function posicionarFaixa(faixa: Faixa, inicio: number, fim: number) {
  const topo = Math.max(inicio, faixa.inicio);
  const base = Math.min(fim, faixa.fim);
  return base > topo ? { top: topo - inicio, height: base - topo } : null;
}
