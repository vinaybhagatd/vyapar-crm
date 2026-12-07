# Define the path to the HTML file
$filePath = "C:\\Users\\LMTest\\promotional\\WhatsApp Marketing and Automation Suite\\index.html"

# Check if the file exists
if (-Not (Test-Path $filePath)) {
    Write-Output "File not found: $filePath"
    return
}

# Read the HTML content from the file
$htmlContent = Get-Content -Path $filePath

# Extract the required information using regular expressions
$nameMatch = [regex]::Match($htmlContent, "<h3>")
if ($nameMatch.Success) {
    $name = $nameMatch.Groups[1].Value.Trim()
}

$numberMatch = [regex]::Match($htmlContent, "<span class=\"card-number\">")
if ($numberMatch.Success) {
    $number = $numberMatch.Groups[1].Value.Trim()
}

$emailMatch = [regex]::Match($htmlContent, "<span class=\"card-email\">")
if ($emailMatch.Success) {
    $email = $emailMatch.Groups[1].Value.Trim()
}

# Output the extracted information
Write-Output "Name: $name"
Write-Output "Phone Number: $number"
Write-Output "Email ID: $email"