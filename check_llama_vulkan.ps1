$ErrorActionPreference = "Continue"

Write-Host "=== Checking llama-server in PATH ===" -ForegroundColor Cyan
$LlamaCmd = Get-Command llama-server -ErrorAction SilentlyContinue
if ($LlamaCmd) {
    Write-Host "Found llama-server: $($LlamaCmd.Source)" -ForegroundColor Green
    & llama-server --version 2>&1
    Write-Host "`n=== llama-server --list-devices ===" -ForegroundColor Cyan
    & llama-server --list-devices 2>&1
} else {
    Write-Host "llama-server not found in PATH." -ForegroundColor Yellow
}

Write-Host "`n=== Checking vulkaninfo ===" -ForegroundColor Cyan
$VulkanCmd = Get-Command vulkaninfo -ErrorAction SilentlyContinue
if ($VulkanCmd) {
    & vulkaninfo --summary 2>&1 | Select-Object -First 60
} else {
    Write-Host "vulkaninfo not found in PATH." -ForegroundColor Yellow
}