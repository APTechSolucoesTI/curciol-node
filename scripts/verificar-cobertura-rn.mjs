#!/usr/bin/env node
// Confere se cada regra RN-XXX-NNN de um relatório de engenharia reversa
// tem um teste com o nome "NN/RN-XXX-NNN" ou está marcada como descartada no arquivo da fase.
//
// Uso:
//   node scripts/verificar-cobertura-rn.mjs <NN-relatorio> <arquivo-da-fase>
//   node scripts/verificar-cobertura-rn.mjs 06 docs/plano/FASE-04-financeiro-core.md
//
// Uma regra conta como "descartada" quando o arquivo da fase tem uma linha com o id dela e a palavra
// "descartada", por exemplo:  - [x] RN-ATD-030 → descartada (MUDANCAS 6.3)
// Sai com código 1 se faltar cobertura.

import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const [nn, faseArq] = process.argv.slice(2);
if (!nn || !faseArq) {
  console.error('Uso: node scripts/verificar-cobertura-rn.mjs <NN> <arquivo-da-fase>');
  process.exit(2);
}

const dirRel = 'docs/engenharia-reversa';
const relatorio = readdirSync(dirRel).find((f) => f.startsWith(`${nn}-`) && f.endsWith('.md'));
if (!relatorio) { console.error(`Relatório ${nn}-*.md não encontrado`); process.exit(2); }

const ids = [...new Set(readFileSync(join(dirRel, relatorio), 'utf8').match(/RN-[A-Z]+-\d{3}/g) ?? [])].sort();

// coleta o texto de todos os arquivos de teste do repositório
const pastasIgnoradas = new Set(['node_modules', '.git', '.next', 'dist', 'logs', 'docs']);
const ehTeste = (f) => /\.(test|spec)\.(ts|tsx|js|mjs)$/.test(f);
let textoTestes = '';
(function varrer(dir) {
  for (const nome of readdirSync(dir)) {
    if (pastasIgnoradas.has(nome)) continue;
    const p = join(dir, nome);
    const s = statSync(p);
    if (s.isDirectory()) varrer(p);
    else if (ehTeste(nome)) textoTestes += readFileSync(p, 'utf8') + '\n';
  }
})('.');

const textoFase = existsSync(faseArq) ? readFileSync(faseArq, 'utf8') : '';
const descartadas = new Set(
  textoFase.split('\n').filter((l) => /descartada/i.test(l)).flatMap((l) => l.match(/RN-[A-Z]+-\d{3}/g) ?? []),
);

const faltando = [];
let comTeste = 0;
for (const id of ids) {
  if (textoTestes.includes(`${nn}/${id}`)) comTeste++;
  else if (descartadas.has(id)) continue;
  else faltando.push(id);
}

console.log(`Relatório ${relatorio}: ${ids.length} regras | com teste: ${comTeste} | descartadas: ${descartadas.size} | sem cobertura: ${faltando.length}`);
if (faltando.length) {
  console.log('Sem teste nem marcação de descartada:\n  ' + faltando.join('\n  '));
  process.exit(1);
}
