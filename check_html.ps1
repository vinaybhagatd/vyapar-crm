{
  "name": "run_python",
  "arguments": {
    "code": "@'
# Define the path to the HTML file
$filePath = "C:\Users\LMTest\promotional\WhatsApp Marketing and Automation Suite"

# Check if the file exists
if (-Not (Test-Path $filePath)) {
    Write-Output "File not found: $filePath"
    return
}

# Read the HTML content from the file
$htmlContent = Get-Content -Path $filePath

# Search for specific tags to identify Name, phone number, and email ID
$patternName = "<h3>"
$patternNumber = "<span class=\"card-number\">"
$patternEmail = "<span class=\"card-email\">"

# Extract the text between the identified tags
$nameMatch = [regex]::Match($htmlContent, $patternName)
if ($nameMatch.Success) {
    $name = $nameMatch.Groups[1].Value.Trim()
} else {
    Write-Output "No Name found"
}

$numberMatch = [regex]::Match($htmlContent, $patternNumber)
if ($numberMatch.Success) {
    $number = $numberMatch.Groups[1].Value.Trim()
} else {
    Write-Output "No Phone Number found"
}

$emailMatch = [regex]::Match($htmlContent, $patternEmail)
if ($emailMatch.Success) {
    $email = $emailMatch.Groups[1].Value.Trim()
} else {
    Write-Output "No Email ID found"
}

# Output the extracted information
Write-Output "Name: $name"
Write-Output "Phone Number: $number"
Write-Output "Email ID: $email"
'@',
    "stage_files": [],
    "timeout_ms": 120000
}',
    "shell_command": "powershell.exe"
}
