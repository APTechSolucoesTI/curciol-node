const fimDaCadeia = 0xfffffffe;
const semEntrada = 0xffffffff;
const entradaDiretorio = 128;

// MS-CFB: apenas a cadeia FAT do diretório é lida; não abrimos o conteúdo dos streams.
export function tipoOfficeLegado(bytes: Uint8Array): "doc" | "xls" | undefined {
  const dados = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (dados.length < 512 || dados.readUInt16LE(28) !== 0xfffe) return;
  const versao = dados.readUInt16LE(26);
  const shift = dados.readUInt16LE(30);
  if (!((versao === 3 && shift === 9) || (versao === 4 && shift === 12)))
    return;

  const tamanhoSetor = 2 ** shift;
  const quantidadeSetores = dados.length / tamanhoSetor - 1;
  const entradasPorSetor = tamanhoSetor / 4;
  const quantidadeFat = dados.readUInt32LE(44);
  const quantidadeDifat = dados.readUInt32LE(72);
  const valido = (id: number) => id < quantidadeSetores;
  const deslocamento = (id: number) => (id + 1) * tamanhoSetor;

  if (
    !Number.isInteger(quantidadeSetores) ||
    quantidadeSetores < 2 ||
    quantidadeFat < 1 ||
    quantidadeFat > quantidadeSetores ||
    quantidadeDifat > quantidadeSetores
  )
    return;

  const fat: number[] = [];
  for (let i = 0; i < Math.min(109, quantidadeFat); i++) {
    fat.push(dados.readUInt32LE(76 + i * 4));
  }

  let proximoDifat = dados.readUInt32LE(68);
  const visitadosDifat = new Set<number>();
  for (let i = 0; i < quantidadeDifat && fat.length < quantidadeFat; i++) {
    if (!valido(proximoDifat) || visitadosDifat.has(proximoDifat)) return;
    visitadosDifat.add(proximoDifat);
    const inicio = deslocamento(proximoDifat);
    for (
      let j = 0;
      j < entradasPorSetor - 1 && fat.length < quantidadeFat;
      j++
    ) {
      fat.push(dados.readUInt32LE(inicio + j * 4));
    }
    proximoDifat = dados.readUInt32LE(inicio + tamanhoSetor - 4);
  }
  const setoresFat = new Set(fat);
  if (
    fat.length !== quantidadeFat ||
    setoresFat.size !== quantidadeFat ||
    !fat.every(valido)
  )
    return;

  let id = dados.readUInt32LE(48);
  const visitados = new Set<number>();
  const diretorio: number[] = [];
  while (id !== fimDaCadeia) {
    if (
      !valido(id) ||
      visitados.has(id) ||
      setoresFat.has(id) ||
      visitadosDifat.has(id)
    )
      return;
    const inicio = deslocamento(id);
    if (visitados.size === 0 && dados[inicio + 66] !== 5) return;
    visitados.add(id);
    diretorio.push(inicio);
    const pagina = fat[Math.floor(id / entradasPorSetor)];
    if (pagina === undefined) return;
    id = dados.readUInt32LE(deslocamento(pagina) + (id % entradasPorSetor) * 4);
  }

  if (!diretorio.length) return;
  const entradas = tamanhoSetor / entradaDiretorio;
  const fila = [dados.readUInt32LE(diretorio[0] + 76)];
  const entradasLidas = new Set<number>();
  let word = false;
  let excel = false;

  // Só os streams na raiz classificam o documento. Objetos embutidos ficam em outras árvores.
  while (fila.length) {
    const indice = fila.pop()!;
    if (indice === semEntrada) continue;
    const setor = diretorio[Math.floor(indice / entradas)];
    if (setor === undefined || indice === 0 || entradasLidas.has(indice))
      return;
    entradasLidas.add(indice);
    const pos = setor + (indice % entradas) * entradaDiretorio;
    fila.push(dados.readUInt32LE(pos + 68), dados.readUInt32LE(pos + 72));
    if (dados[pos + 66] !== 2) continue;
    const tamanho = dados.readUInt16LE(pos + 64);
    if (
      tamanho < 2 ||
      tamanho > 64 ||
      tamanho % 2 !== 0 ||
      dados.readUInt16LE(pos + tamanho - 2) !== 0
    )
      return;
    const nome = dados
      .toString("utf16le", pos, pos + tamanho - 2)
      .toLowerCase();
    word ||= nome === "worddocument";
    excel ||= nome === "workbook" || nome === "book";
  }

  if (word !== excel) return word ? "doc" : "xls";
}
