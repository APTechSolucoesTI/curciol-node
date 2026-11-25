import { PagamentoLevantamento } from "../../../../../features/levantamentos/pagamento";

export default async function PaginaLevantamento({ params }: { params: Promise<{ pagamento: string }> }) {
  return <PagamentoLevantamento pagamentoId={(await params).pagamento} />;
}
