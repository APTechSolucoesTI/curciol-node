import type { ColunaDef, TableQuery } from "./configurable-table";

const texto = (valor: unknown) =>
  String(valor ?? "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase("pt-BR");
const comparar = new Intl.Collator("pt-BR", {
  numeric: true,
  sensitivity: "base",
});

export function consultarTabelaLocal<T>(
  itens: readonly T[],
  colunas: ColunaDef<T>[],
  consulta: TableQuery,
) {
  const criterios = Object.entries(consulta.filters ?? {}).map(
    ([id, filtro]) => ({
      coluna: colunas.find((coluna) => coluna.id === id),
      filtro,
    }),
  );
  const ordenar = colunas.find((coluna) => coluna.id === consulta.sort);
  function valor(coluna: ColunaDef<T>, item: T, indice: number): unknown {
    if ("accessorFn" in coluna && coluna.accessorFn)
      return coluna.accessorFn(item, indice);
    return "accessorKey" in coluna
      ? item[coluna.accessorKey as keyof T]
      : undefined;
  }
  const filtrados = itens
    .map((item, indice) => ({ item, indice }))
    .filter(({ item, indice }) =>
      criterios.every(({ coluna, filtro }) => {
        if (!coluna?.filtro) return true;
        const campo = valor(coluna, item, indice);
        const representacao = String(campo ?? "");
        switch (coluna.filtro.tipo) {
          case "opcoes":
            return filtro.split(",").includes(representacao);
          case "identificador":
            return representacao === filtro;
          case "data":
            return representacao.slice(0, 10) === filtro;
          case "hora":
            return representacao.slice(0, 5) === filtro;
          case "periodo": {
            const [de, ate] = filtro.split(",");
            const dia = representacao.slice(0, 10);
            return Boolean(dia && (!de || dia >= de) && (!ate || dia <= ate));
          }
          default:
            return texto(campo).includes(texto(filtro));
        }
      }),
    );
  if (ordenar)
    filtrados.sort(
      (a, b) =>
        (consulta.dir === "desc" ? -1 : 1) *
        comparar.compare(
          String(valor(ordenar, a.item, a.indice) ?? ""),
          String(valor(ordenar, b.item, b.indice) ?? ""),
        ),
    );
  const page = Math.min(
    consulta.page,
    Math.max(1, Math.ceil(filtrados.length / consulta.pageSize)),
  );
  const inicio = (page - 1) * consulta.pageSize;
  return {
    itens: filtrados
      .slice(inicio, inicio + consulta.pageSize)
      .map(({ item }) => item),
    total: filtrados.length,
    page,
    pageSize: consulta.pageSize,
  };
}
