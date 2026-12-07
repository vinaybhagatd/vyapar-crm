$ErrorActionPreference = "Stop"
$HtmlPath = "C:\Users\LMTest\promotional\WhatsApp Marketing and Automation Suite\index.html"

if (-not (Test-Path -LiteralPath $HtmlPath)) {
    throw "Missing index.html at $HtmlPath"
}

$Lines = [System.IO.File]::ReadAllText($HtmlPath, [System.Text.Encoding]::UTF8) -split "\r?\n"
$StartLine = 270
$EndLine = [Math]::Min($Lines.Count, 430)

Write-Host "=== Lines $StartLine to $EndLine of index.html ===" -ForegroundColor Cyan
for ($i = $StartLine - 1; $i -lt $EndLine; $i++) {
    "{0,4}: {1}" -f ($i + 1), $Lines[$i]
}