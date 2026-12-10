$ErrorActionPreference = "Stop"
$Root = "C:\Users\LMTest\promotional\WhatsApp Marketing and Automation Suite"
Set-Location -LiteralPath $Root

Write-Host "=== Current Git Status ===" -ForegroundColor Cyan
git status -s index.html

Write-Host "`n=== Restoring index.html from HEAD ===" -ForegroundColor Cyan
git checkout -- index.html

Write-Host "`n=== Updated Git Status ===" -ForegroundColor Green
git status -s index.html