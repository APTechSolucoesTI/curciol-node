// O executor de jobs agendados será conectado na tarefa 01.7.
const espera = setInterval(() => {}, 60_000);

function encerrar() {
  clearInterval(espera);
}

process.once("SIGTERM", encerrar);
process.once("SIGINT", encerrar);
