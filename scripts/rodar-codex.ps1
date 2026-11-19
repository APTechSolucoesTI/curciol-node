# Roda o Codex em loop: uma tarefa do plano por execução.
# Quando o limite de uso estoura (o codex sai com erro), espera e tenta de novo.
# Para sozinho no fim de cada fase (.codex-aguardando-revisao) ou num bloqueio (.codex-parar).
#
# Uso (PowerShell, na raiz do projeto):
#   powershell -ExecutionPolicy Bypass -File scripts\rodar-codex.ps1
#   powershell -ExecutionPolicy Bypass -File scripts\rodar-codex.ps1 -EsperaMinutos 60
#
# Para interromper: crie o arquivo .codex-parar na raiz, ou feche a janela.

param(
    [int]$EsperaMinutos = 60,        # espera depois de um erro, como limite de uso (a janela é de 5 h)
    [int]$PausaEntreTarefasSeg = 15, # pausa entre tarefas bem-sucedidas
    [int]$MaxErrosSeguidos = 12      # depois de N erros seguidos, desiste (cerca de 6 h com 30 min)
)

$raiz = Split-Path -Parent $PSScriptRoot
Set-Location $raiz
New-Item -ItemType Directory -Force -Path "$raiz\logs" | Out-Null

$prompt = "Siga o protocolo do AGENTS.md: continue o plano de onde parou, executando as tarefas em sequencia com a autorrevisao."
$erros = 0

while ($true) {
    if (Test-Path "$raiz\.codex-parar") { Write-Host "Parado: .codex-parar existe."; break }
    if (Test-Path "$raiz\.codex-aguardando-revisao") { Write-Host "Fim de fase: revise, faca o merge e apague .codex-aguardando-revisao."; break }

    $log = "$raiz\logs\codex-$(Get-Date -Format 'yyyyMMdd-HHmmss').log"
    Write-Host "$(Get-Date -Format 'HH:mm:ss') Rodando o Codex... (log: $log)"

    # --full-auto: edita e executa comandos dentro da pasta sem pedir aprovacao.
    # Confira as opcoes da sua versao com: codex exec --help
    codex exec --full-auto $prompt *>&1 | Tee-Object -FilePath $log
    $codigo = $LASTEXITCODE

    if ($codigo -eq 0) {
        $erros = 0
        Start-Sleep -Seconds $PausaEntreTarefasSeg
    } else {
        $erros++
        if ($erros -ge $MaxErrosSeguidos) { Write-Host "Muitos erros seguidos ($erros). Veja os logs."; break }
        Write-Host "Codex saiu com erro ($codigo), talvez por limite de uso. Esperando $EsperaMinutos min (erro $erros de $MaxErrosSeguidos)..."
        Start-Sleep -Seconds ($EsperaMinutos * 60)
    }
}
