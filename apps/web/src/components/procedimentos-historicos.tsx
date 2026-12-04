import { Money } from "@curciol/shared/money";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@curciol/ui";

export type ProcedimentoHistorico = {
  id: string;
  nome: string;
  quantidade: string | null;
  valor: string | null;
  total: string | null;
};

function moedaHistorica(valor: string | null) {
  if (valor === null) return "Ausente";
  return /^-?\d+(\.\d{1,2})?$/.test(valor)
    ? Money.of(valor).toFormatoBR()
    : valor;
}

export function ProcedimentosHistoricos({ itens, rotulo }: {
  itens: readonly ProcedimentoHistorico[];
  rotulo: string;
}) {
  if (itens.length === 0) return null;
  return (
    <details className="mt-3 rounded-lg border border-border bg-card p-2 sm:p-3">
      <summary className="min-h-11 cursor-pointer rounded-md py-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring lg:min-h-8 lg:py-1">
        Procedimentos históricos
      </summary>
      <div className="overflow-x-auto">
        <Table
          aria-label={rotulo}
          className="[&_td]:px-1 [&_th]:px-1 sm:[&_td]:px-2 sm:[&_th]:px-2"
        >
          <TableHeader>
            <TableRow>
              <TableHead>Procedimento</TableHead>
              <TableHead className="text-right">Quantidade</TableHead>
              <TableHead className="text-right" aria-label="Valor unitário original">Valor</TableHead>
              <TableHead className="text-right" aria-label="Total original">Total</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {itens.map((item) => (
              <TableRow key={item.id}>
                <TableCell>{item.nome}</TableCell>
                <TableCell className="text-right tabular-nums">{item.quantidade ?? "Ausente"}</TableCell>
                <TableCell className="whitespace-nowrap text-right tabular-nums">{moedaHistorica(item.valor)}</TableCell>
                <TableCell className="whitespace-nowrap text-right tabular-nums">{moedaHistorica(item.total)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </details>
  );
}
