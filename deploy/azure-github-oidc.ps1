<#
.SYNOPSIS
    Wire GitHub Actions to the Azure web app with OIDC (no stored secrets).

.DESCRIPTION
    Creates an Entra app registration + service principal, grants it
    "Website Contributor" on the deployment resource group, adds a federated
    credential for the branch, and prints the three values to store in GitHub.

    Run this after deploy/azure-deploy.ps1 has created the web app:

        ./deploy/azure-github-oidc.ps1 -GitHubRepo <owner>/<repo>

    Then set the values it prints as GitHub repository secrets, or run the
    printed `gh secret set` commands.
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$GitHubRepo,
    [string]$Branch = 'main',
    [string]$ResourceGroup = '',
    [string]$AppName = '',
    [string]$AppRegistrationName = ''
)

$ErrorActionPreference = 'Stop'
if (Test-Path variable:PSNativeCommandUseErrorActionPreference) {
    $PSNativeCommandUseErrorActionPreference = $false
}
try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 } catch { }

$statePath = Join-Path $PSScriptRoot '.azure-deploy-state.json'

function Step($message) { Write-Host "`n==> $message" -ForegroundColor Cyan }
function Note($message) { Write-Host "    $message" -ForegroundColor DarkGray }
function Fail($message) {
    Write-Host "`nERROR: $message" -ForegroundColor Red
    exit 1
}
$script:LastExitCode = 0
function AzText($arguments) {
    # See azure-deploy.ps1: capture native stderr instead of letting
    # $ErrorActionPreference = 'Stop' turn it into a terminating error.
    # --only-show-errors keeps warnings out of the values we parse (IDs, JSON).
    if ($arguments -notcontains '--only-show-errors') {
        $arguments = @('--only-show-errors') + $arguments
    }
    $previous = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $lines = & az @arguments 2>&1
        $script:LastExitCode = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $previous
    }
    $text = ((@($lines) | ForEach-Object {
        if ($_ -is [System.Management.Automation.ErrorRecord]) { $_.Exception.Message } else { [string]$_ }
    }) -join [Environment]::NewLine).Trim()
    # Some launchers return 0 for a failed az; its "ERROR:" prefix is the backup signal.
    if ($script:LastExitCode -eq 0 -and $text -match '(?m)^ERROR:') { $script:LastExitCode = 1 }
    return $text
}
function AzJson($arguments) {
    $text = AzText $arguments
    if ($script:LastExitCode -ne 0 -or -not $text) { return $null }
    try {
        return ($text | ConvertFrom-Json)
    } catch {
        return $null
    }
}

if (-not (Get-Command az -ErrorAction SilentlyContinue)) {
    Fail 'Azure CLI (az) is not installed: winget install --exact Microsoft.AzureCLI'
}
if ($GitHubRepo -notmatch '^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$') {
    Fail "GitHubRepo must look like 'owner/repo'."
}

if (Test-Path $statePath) {
    $state = Get-Content $statePath -Raw | ConvertFrom-Json
    if (-not $ResourceGroup) { $ResourceGroup = $state.ResourceGroup }
    if (-not $AppName) { $AppName = $state.AppName }
}
if (-not $ResourceGroup) { $ResourceGroup = 'hope-daycare-rg' }
if (-not $AppName) { Fail 'Could not determine the web app name. Pass -AppName <web app>.' }

$account = AzJson @('account', 'show', '-o', 'json')
if (-not $account) { Fail 'Run az login first.' }

$subscriptionId = $account.id
$tenantId = $account.tenantId
if (-not $AppRegistrationName) { $AppRegistrationName = "$AppName-github" }

Step "App registration $AppRegistrationName"
$appId = (AzText @('ad', 'app', 'list', '--display-name', $AppRegistrationName, '--query', '[0].appId', '-o', 'tsv'))
if ($appId) {
    Note "Reusing $appId"
} else {
    $appId = (AzText @('ad', 'app', 'create', '--display-name', $AppRegistrationName, '--query', 'appId', '-o', 'tsv'))
    if ($script:LastExitCode -ne 0) {
        Fail @'
Creating the app registration needs Entra permissions (Application Administrator
or Owner). Ask a tenant admin to run this script, or deploy from GitHub with a
publish profile instead:
    az webapp deployment list-publishing-profiles -g <rg> -n <app> --xml
'@
    }
    Note "Created $appId"
}

Step 'Service principal'
AzText @('ad', 'sp', 'create', '--id', $appId, '--output', 'none') | Out-Null
$spObjectId = (AzText @('ad', 'sp', 'show', '--id', $appId, '--query', 'id', '-o', 'tsv'))
if (-not $spObjectId) { Fail 'Could not create the service principal.' }

Step "Role assignment: Website Contributor on $ResourceGroup"
$scope = "/subscriptions/$subscriptionId/resourceGroups/$ResourceGroup"
AzText @(
    'role', 'assignment', 'create',
    '--assignee-object-id', $spObjectId,
    '--assignee-principal-type', 'ServicePrincipal',
    '--role', 'Website Contributor',
    '--scope', $scope,
    '--output', 'none'
) | Out-Null
Note 'Granted (an existing assignment is left as-is).'

Step "Federated credential for repo:$GitHubRepo branch $Branch"
$credential = [ordered]@{
    name      = "github-$Branch"
    issuer    = 'https://token.actions.githubusercontent.com'
    subject   = "repo:$GitHubRepo:ref:refs/heads/$Branch"
    audiences = @('api://AzureADTokenExchange')
}
$credFile = Join-Path $env:TEMP ("gh-federated-" + [guid]::NewGuid().ToString('N') + ".json")
$credential | ConvertTo-Json -Compress | Set-Content -Path $credFile -Encoding ASCII
try {
    AzText @('ad', 'app', 'federated-credential', 'create', '--id', $appId, '--parameters', "@$credFile", '--output', 'none') | Out-Null
    if ($script:LastExitCode -ne 0) {
        Note 'Credential already exists or could not be created - verify it in the portal:'
        Note "  Entra ID > App registrations > $AppRegistrationName > Certificates & secrets > Federated credentials"
    } else {
        Note 'Created.'
    }
} finally {
    Remove-Item $credFile -ErrorAction SilentlyContinue
}

Write-Host ''
Write-Host 'GitHub Actions is ready' -ForegroundColor Green
Write-Host ('-' * 64) -ForegroundColor DarkGray
Write-Host '  Add these as repository secrets:'
Write-Host "    AZURE_CLIENT_ID       $appId"
Write-Host "    AZURE_TENANT_ID       $tenantId"
Write-Host "    AZURE_SUBSCRIPTION_ID $subscriptionId"
Write-Host ''
Write-Host '  Add this as a repository variable:'
Write-Host "    AZURE_WEBAPP_NAME     $AppName"
Write-Host ''
Write-Host '  With the GitHub CLI:'
Write-Host "    gh secret set AZURE_CLIENT_ID --repo $GitHubRepo --body $appId"
Write-Host "    gh secret set AZURE_TENANT_ID --repo $GitHubRepo --body $tenantId"
Write-Host "    gh secret set AZURE_SUBSCRIPTION_ID --repo $GitHubRepo --body $subscriptionId"
Write-Host "    gh variable set AZURE_WEBAPP_NAME --repo $GitHubRepo --body $AppName"
Write-Host ''
Write-Host '  Pushes to ' -NoNewline; Write-Host $Branch -NoNewline; Write-Host ' now deploy via .github/workflows/deploy-azure.yml'
Write-Host ''
