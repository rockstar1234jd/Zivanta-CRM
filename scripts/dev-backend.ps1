$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $repoRoot

# Prefer JDK 21 LTS, fallback to JDK 25 LTS if system JAVA_HOME is older (e.g. JDK 17)
$selectedJavaHome = $null
foreach ($pattern in @(
    "C:\Program Files\Java\jdk-21*",
    "C:\Program Files\Eclipse Adoptium\jdk-21*",
    "C:\Program Files\Java\jdk-25*"
)) {
    $found = Get-Item -Path $pattern -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($null -ne $found) {
        $selectedJavaHome = $found.FullName
        break
    }
}

if ($selectedJavaHome) {
    $env:JAVA_HOME = $selectedJavaHome
    $env:PATH = "$selectedJavaHome\bin;$($env:PATH)"
    Write-Output "Using JAVA_HOME=$selectedJavaHome"
}

docker compose up -d postgres
if ($LASTEXITCODE -ne 0) {
    throw "Failed to start PostgreSQL via docker compose. Ensure Docker Desktop is running."
}

$env:SPRING_PROFILES_ACTIVE = "dev"
Set-Location (Join-Path $repoRoot "backend")
.\mvnw.cmd spring-boot:run "-Dspring-boot.run.profiles=dev"
