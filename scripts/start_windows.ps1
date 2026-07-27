<#
.SYNOPSIS
    Build (if needed) and run the FinAlly Docker container.

.DESCRIPTION
    Idempotent: safe to run multiple times.
      - Builds the `finally` image if it doesn't exist yet, or if -Build is passed.
      - If a `finally` container is already running, leaves it alone.
      - If a `finally` container exists but is stopped, starts it.
      - Otherwise creates and runs a new container.
    Data persists in the `finally-data` named Docker volume, mounted at
    /app/db inside the container (see planning/PLAN.md section 11).

.PARAMETER Build
    Force a rebuild of the Docker image even if it already exists.

.EXAMPLE
    ./scripts/start_windows.ps1
    ./scripts/start_windows.ps1 -Build
#>

param(
    [switch]$Build
)

$ErrorActionPreference = "Stop"

$ImageName = "finally"
$ContainerName = "finally"
$VolumeName = "finally-data"
$Port = 8000

$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$EnvFile = Join-Path $RepoRoot ".env"

if (-not (Test-Path $EnvFile)) {
    Write-Warning "No .env file found at $EnvFile"
    Write-Warning "Copy .env.example to .env and add your OPENROUTER_API_KEY before starting."
    exit 1
}

# --- Build image if missing or -Build was passed ---
$imageExists = (docker images -q $ImageName) -ne ""
if ($Build -or -not $imageExists) {
    Write-Host "Building Docker image '$ImageName'..."
    docker build -t $ImageName $RepoRoot
    if ($LASTEXITCODE -ne 0) {
        Write-Error "Docker build failed."
        exit $LASTEXITCODE
    }
} else {
    Write-Host "Image '$ImageName' already exists (use -Build to force a rebuild)."
}

# --- Ensure the data volume exists (created automatically by `docker run`
#     too, but creating it explicitly makes the intent clear and is a no-op
#     if it already exists). ---
docker volume create $VolumeName | Out-Null

# --- Idempotent container start ---
$running = docker ps --filter "name=^/$ContainerName$" --format "{{.Names}}"
if ($running -eq $ContainerName) {
    Write-Host "Container '$ContainerName' is already running."
} else {
    $existing = docker ps -a --filter "name=^/$ContainerName$" --format "{{.Names}}"
    if ($existing -eq $ContainerName) {
        Write-Host "Starting existing container '$ContainerName'..."
        docker start $ContainerName | Out-Null
    } else {
        Write-Host "Creating and starting container '$ContainerName'..."
        docker run -d `
            --name $ContainerName `
            -p "${Port}:8000" `
            --env-file $EnvFile `
            -v "${VolumeName}:/app/db" `
            $ImageName | Out-Null
    }
}

Write-Host ""
Write-Host "FinAlly is running at http://localhost:$Port"
