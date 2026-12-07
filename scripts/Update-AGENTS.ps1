$AgentsPath =
"C:\Users\LMTest\promotional\WhatsApp Marketing and Automation Suite\AGENTS.md"

$PolicyLines = @(
    "# ClientHub PowerShell Policy",
    "",
    "Windows PowerShell is the primary execution environment.",
    "",
    "Always prefer:",
    "- PowerShell scripts",
    "- .ps1 files",
    "- PowerShell commands",
    "",
    "Instead of:",
    "- Bash",
    "- Linux shell commands",
    "- sh",
    "- zsh",
    "",
    "Always provide:",
    "- Full file path",
    "- Full script path",
    "- Working directory",
    "",
    "Validate generated JavaScript files with:",
    "node --check",
    "",
    "ClientHub Golden Workflow:",
    "Design Spec",
    "Build Prompt",
    "Scope Review",
    "Acceptance Tests",
    "Playwright Tests",
    "Commit Review",
    "Commit",
    "Recommend Next Task",
    "",
    "Rules:",
    "- One task at a time",
    "- Never implement future tasks",
    "- Preserve passing tests",
    "- Use full file paths",
    "- Stop if tests fail"
)

$Policy =
$PolicyLines -join [Environment]::NewLine

$Utf8NoBom =
New-Object System.Text.UTF8Encoding($false)

[System.IO.File]::WriteAllText(
    $AgentsPath,
    $Policy,
    $Utf8NoBom
)

Write-Host ""
Write-Host "Updated:"
Write-Host $AgentsPath