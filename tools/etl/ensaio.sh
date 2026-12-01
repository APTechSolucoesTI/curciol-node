#!/usr/bin/env bash
set -euo pipefail
umask 077

falhar() {
  printf '%s\n' "$1" >&2
  exit 1
}

if [[ $# != 1 ]]; then
  falhar 'Uso: bash tools/etl/ensaio.sh CAMINHO_DO_DUMP_LEGACY'
fi

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.."
dump=$1
[[ -f "$dump" && -r "$dump" ]] || falhar 'Informe um dump legado local que possa ser lido.'
: "${ETL_DESTINO_DATABASE_URL:?Defina ETL_DESTINO_DATABASE_URL para o banco exclusivo do ensaio.}"
: "${LEGADO_FILES_DIR:?Defina LEGADO_FILES_DIR para a cópia local do acervo.}"
: "${FILES_DIR:?Defina FILES_DIR para a pasta exclusiva do ensaio.}"

[[ -d "$LEGADO_FILES_DIR" ]] || falhar 'A pasta do acervo legado precisa existir.'
[[ -d "$FILES_DIR" ]] || falhar 'A pasta de arquivos do ensaio precisa existir.'
primeiro_arquivo=$(find "$FILES_DIR"/ -mindepth 1 -print -quit)
[[ -z "$primeiro_arquivo" ]] || falhar 'O ensaio exige uma pasta de destino vazia.'
acervo=$(cd -- "$LEGADO_FILES_DIR" && pwd -P)
arquivos=$(cd -- "$FILES_DIR" && pwd -P)
[[ "$arquivos/" != "$acervo/"* && "$acervo/" != "$arquivos/"* ]] ||
  falhar 'Separe as pastas do acervo legado e do ensaio.'

for comando in node psql pg_restore pnpm; do
  command -v "$comando" >/dev/null || falhar "Comando necessário: $comando."
done

mapfile -d '' -t conexao < <(node --input-type=module - <<'JS'
try {
  const url = new URL(process.env.ETL_DESTINO_DATABASE_URL);
  if (!['postgres:', 'postgresql:'].includes(url.protocol)) process.exit(1);
  const senha = url.searchParams.get('password') ?? decodeURIComponent(url.password);
  url.searchParams.delete('password');
  url.password = '';
  process.stdout.write(url.href + '\0' + senha + '\0');
} catch {
  process.exit(1);
}
JS
)
[[ ${#conexao[@]} == 2 ]] || falhar 'A URL PostgreSQL do destino é inválida.'
if [[ -n "${conexao[1]}" ]]; then export PGPASSWORD="${conexao[1]}"; fi

banco_vazio=$(psql --dbname="${conexao[0]}" -XAtq --no-password -v ON_ERROR_STOP=1 <<'SQL'
select not exists (
  select 1 from pg_namespace
  where nspname not in ('information_schema', 'public') and nspname not like 'pg\_%'
) and not exists (
  select 1 from pg_class where relnamespace = 'public'::regnamespace
) and not exists (
  select 1 from pg_extension where extname <> 'plpgsql'
);
SQL
)
[[ "$banco_vazio" == 't' ]] || falhar 'O ensaio exige um banco de destino vazio.'

inicio=$SECONDS
trap 'printf "Tempo total: %s s\n" "$((SECONDS - inicio))"' EXIT

medir() {
  local etapa="$1" momento=$SECONDS codigo
  shift
  if "$@"; then
    printf '%s: %s s\n' "$etapa" "$((SECONDS - momento))"
  else
    codigo=$?
    printf '%s falhou após %s s.\n' "$etapa" "$((SECONDS - momento))" >&2
    return "$codigo"
  fi
}

restaurar() {
  psql --dbname="${conexao[0]}" -Xq --no-password -v ON_ERROR_STOP=1 \
    -c 'create schema legacy' || return
  pg_restore --dbname="${conexao[0]}" \
    --schema=legacy --no-owner --no-privileges --single-transaction --no-password < "$dump"
}

medir 'Restauração de legacy' restaurar
DATABASE_URL="$ETL_DESTINO_DATABASE_URL" medir 'Migrações do destino' pnpm db:migrate
medir 'Carga do ETL' pnpm etl run
medir 'Conferência' pnpm etl conferir
