<#
.SYNOPSIS
    Stop and remove the FinAlly Docker container.

.DESCRIPTION
    Idempotent: safe to run multiple times, and safe to run even if the
    container was never started or was already stopped/removed. Does NOT
    remove the `finally-data` named volume — portfolio/trade/chat data
    persists across stop/start cycles.

.EXAMPLE
    ./scripts/stop_windows.ps1
#>

$ContainerName = "finally"

$existing = docker ps -a --filter "name=^/$ContainerName$" --format "{{.Names}}"
if ($existing -ne $ContainerName) {
    Write-Host "Container '$ContainerName' does not exist. Nothing to do."
    exit 0
}

Write-Host "Stopping container '$ContainerName'..."
docker stop $ContainerName | Out-Null

Write-Host "Removing container '$ContainerName'..."
docker rm $ContainerName | Out-Null

Write-Host "Stopped. Data volume 'finally-data' was left intact."
