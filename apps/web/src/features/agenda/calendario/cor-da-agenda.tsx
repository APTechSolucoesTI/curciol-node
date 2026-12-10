export const corValida = (cor?: string | null) =>
  cor && /^#[0-9a-f]{6}$/i.test(cor) ? cor : undefined;

export function CorDaAgenda({ cor }: { cor?: string | null }) {
  return (
    <span
      aria-hidden
      className="inline-block size-2.5 shrink-0 rounded-full border border-foreground/40 bg-primary"
      style={{ backgroundColor: corValida(cor) }}
    />
  );
}
