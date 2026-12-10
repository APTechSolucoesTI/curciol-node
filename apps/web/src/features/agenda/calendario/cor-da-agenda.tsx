export const corValida = (cor?: string | null) =>
  cor && /^#[0-9a-f]{6}$/i.test(cor) ? cor : undefined;

export function textoSobreCor(hexadecimal: string) {
  const luminancia = [0.2126, 0.7152, 0.0722].reduce((total, peso, canal) => {
    const inicio = 1 + canal * 2;
    const valor =
      Number.parseInt(hexadecimal.slice(inicio, inicio + 2), 16) / 255;
    const linear =
      valor <= 0.04045 ? valor / 12.92 : ((valor + 0.055) / 1.055) ** 2.4;
    return total + peso * linear;
  }, 0);
  return luminancia > 0.179 ? "#000" : "#fff";
}

export function CorDaAgenda({ cor }: { cor?: string | null }) {
  return (
    <span
      aria-hidden
      className="inline-block size-2.5 shrink-0 rounded-full border border-foreground/40 bg-primary"
      style={{ backgroundColor: corValida(cor) }}
    />
  );
}
