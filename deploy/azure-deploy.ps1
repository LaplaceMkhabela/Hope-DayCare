<#
.SYNOPSIS
    Create (or update) the Azure resources for Hope Day Care and deploy the app.

.DESCRIPTION
    Provisions, idempotently:
      * a resource group
      * Azure Database for PostgreSQL Flexible Server (Burstable B1ms, v16) + the app database
      * a Linux App Service plan (B1) and Web App (Node 24 LTS)
      * App Service settings (DATABASE_URL, NODE_ENV, Oryx build)
      * a zip deploy of this repository
      * the database schema (db/init.sql) and, optionally, the development seed

    Requires the Azure CLI (az) and Node.js 22+. Run it from any directory:

        cd <repo>
        ./deploy/azure-deploy.ps1

    Re-running the script updates the existing resources instead of recreating them.
    Generated secrets are kept in deploy/.azure-deploy-state.json (git-ignored).

.PARAMETER ResourceGroup
    Resource group name. Default: hope-daycare-rg

.PARAMETER Location
    Azure region. Default: southafricanorth

.PARAMETER AppName
    Globally unique web app name; becomes https://<AppName>.azurewebsites.net
    Default: hope-daycare-<6 hex chars>

.PARAMETER DbPassword
    PostgreSQL admin password. Default: generated (24 chars) and saved to the state file.
    Must be passed to reuse an existing server created outside this script.

.PARAMETER Seed
    Also run db/seed.js (demo parents, staff, children, payments).

.PARAMETER SkipDbInit
    Do not apply db/init.sql or seed data.

.PARAMETER SkipDeploy
    Provision infrastructure only (no zip deploy, no schema).

.EXAMPLE
    ./deploy/azure-deploy.ps1 -Seed

.EXAMPLE
    ./deploy/azure-deploy.ps1 -AppName hope-daycare-prod -Location westeurope -Sku P0v3
#>
[CmdletBinding()]
param(
    [string]$ResourceGroup = 'hope-daycare-rg',
    [string]$Location = 'southafricanorth',
    [string]$AppName = '',
    [string]$PlanName = '',
    [string]$Sku = 'B1',
    [string]$DbServerName = '',
    [string]$DbAdmin = 'hopedbadmin',
    [string]$DbPassword = '',
    [string]$DbName = 'hope_daycare',
    [string]$NodeRuntime = 'NODE:24-lts',
    [string]$SubscriptionId = '',
    [switch]$Seed,
    [switch]$SkipDbInit,
    [switch]$SkipDeploy,
    [switch]$SkipHealthCheck,
    [switch]$KeepClientFirewallRule
)

$ErrorActionPreference = 'Stop'
if (Test-Path variable:PSNativeCommandUseErrorActionPreference) {
    $PSNativeCommandUseErrorActionPreference = $false
}
# Windows PowerShell 5.1 defaults to older TLS, which Azure endpoints reject.
try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
} catch { }

$repoRoot = Split-Path -Parent $PSScriptRoot
$statePath = Join-Path $PSScriptRoot '.azure-deploy-state.json'
$zipPath = Join-Path $PSScriptRoot 'app.zip'

function Step($message) { Write-Host "`n==> $message" -ForegroundColor Cyan }
function Note($message) { Write-Host "    $message" -ForegroundColor DarkGray }
function Warn($message) { Write-Host "WARNING: $message" -ForegroundColor Yellow }
function Fail($message) {
    Write-Host "`nERROR: $message" -ForegroundColor Red
    exit 1
}
function New-Secret([int]$Length = 24) {
    # Guarantee one of each class so Azure's password policy is always met.
    $chars = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789-_'
    $mandatory = 'aZ9'
    $random = 1..($Length - $mandatory.Length) | ForEach-Object { $chars[(Get-Random -Maximum $chars.Length)] }
    -join (($mandatory.ToCharArray() + $random) | Get-Random -Count $Length)
}
function Invoke-Native($command, [string[]]$arguments, [switch]$AllowFailure) {
    # Native commands write errors to stderr, and with $ErrorActionPreference
    # 'Stop' a redirected stderr line becomes a terminating error in Windows
    # PowerShell 5.1 (e.g. `az ... show` for a resource that does not exist yet).
    # Capture it as text instead and decide from the output and exit code.
    if ($command -match '(^|[\\/])az(\.cmd|\.exe)?$' -and $arguments -notcontains '--only-show-errors') {
        # Append rather than prepend: newer Azure CLI versions parse
        # `az --only-show-errors account show` as an invalid command.
        $arguments += '--only-show-errors'
    }
    $previous = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $lines = & $command @arguments 2>&1
        $script:LastExitCode = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $previous
    }
    $text = (@($lines) | ForEach-Object {
        if ($_ -is [System.Management.Automation.ErrorRecord]) { $_.Exception.Message } else { [string]$_ }
    }) -join [Environment]::NewLine
    # The exit code is the primary signal, but some shells/launchers hand back 0
    # for a failed az.cmd. az prefixes genuine failures with "ERROR:", so treat
    # that as a failure too.
    $failed = $script:LastExitCode -ne 0
    if (-not $failed -and $command -match '(^|[\\/])az(\.cmd|\.exe)?$' -and $text -match '(?m)^ERROR:') {
        $script:LastExitCode = 1
        $failed = $true
    }
    if ($failed -and -not $AllowFailure) {
        Write-Host $text -ForegroundColor DarkGray
        Fail "'$command $($arguments -join ' ')' failed (exit code $script:LastExitCode)."
    }
    return $text
}
$script:LastExitCode = 0
function Get-AzJson($arguments) {
    # Used to probe for resources that may not exist yet, so a failure here
    # means "absent" rather than "stop". Parse defensively: whatever comes back
    # is only useful when it is JSON.
    $text = Invoke-Native 'az' $arguments -AllowFailure
    if (-not $text -or $text -match '(?m)^ERROR:') { return $null }
    try {
        return ($text | ConvertFrom-Json)
    } catch {
        # Tolerate a stray warning line around the JSON body.
        $start = $text.IndexOf('{')
        $end = $text.LastIndexOf('}')
        if ($start -ge 0 -and $end -gt $start) {
            try { return ($text.Substring($start, $end - $start + 1) | ConvertFrom-Json) } catch { }
        }
        return $null
    }
}
function Save-State {
    $data = [ordered]@{
        ResourceGroup = $ResourceGroup
        Location      = $Location
        AppName       = $AppName
        AppUrl        = if ($appHost) { "https://$appHost" } else { '' }
        PlanName      = $PlanName
        DbServerName  = $DbServerName
        DbHost        = $dbHost
        DbAdmin       = $DbAdmin
        DbPassword    = $DbPassword
        DbName        = $DbName
        UpdatedAt     = (Get-Date).ToString('s')
    }
    $data | ConvertTo-Json | Set-Content -Path $statePath -Encoding UTF8
}

# ---------------------------------------------------------------------------
# 0. Prerequisites
# ---------------------------------------------------------------------------
Step 'Checking prerequisites'

if (-not (Get-Command az -ErrorAction SilentlyContinue)) {
    Fail @'
Azure CLI (az) is not installed. Install it, then reopen the terminal:

    winget install --exact Microsoft.AzureCLI

https://learn.microsoft.com/cli/azure/install-azure-cli-windows
'@
}

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Fail 'Node.js 22 or newer is required (winget install OpenJS.NodeJS.LTS).'
}

$nodeMajor = [int]((node --version).TrimStart('v').Split('.')[0])
if ($nodeMajor -lt 22) { Fail "Node.js 22+ is required, found $(node --version)." }

$account = Get-AzJson @('account', 'show', '-o', 'json')
if (-not $account) {
    Step 'Not signed in to Azure - running az login'
    Invoke-Native 'az' @('login') | Out-Null
    $account = Get-AzJson @('account', 'show', '-o', 'json')
    if (-not $account) { Fail 'az login did not complete.' }
}
if ($SubscriptionId) {
    Invoke-Native 'az' @('account', 'set', '--subscription', $SubscriptionId) | Out-Null
    $account = Get-AzJson @('account', 'show', '-o', 'json')
}
Note "Subscription: $($account.name) ($($account.id))"
Note "Signed in as:  $($account.user.name)"

# ---------------------------------------------------------------------------
# 1. Reuse values from a previous run
# ---------------------------------------------------------------------------
$state = $null
if (Test-Path $statePath) {
    try {
        $state = Get-Content $statePath -Raw | ConvertFrom-Json
        if ($state.ResourceGroup -and $state.ResourceGroup -ne $ResourceGroup) { $state = $null }
    } catch { $state = $null }
}

if ($state) {
    if (-not $PSBoundParameters.ContainsKey('AppName')) { $AppName = $state.AppName }
    if (-not $PSBoundParameters.ContainsKey('DbServerName')) { $DbServerName = $state.DbServerName }
    if (-not $PSBoundParameters.ContainsKey('DbAdmin')) { $DbAdmin = $state.DbAdmin }
    if (-not $PSBoundParameters.ContainsKey('DbName')) { $DbName = $state.DbName }
    if (-not $PSBoundParameters.ContainsKey('DbPassword')) { $DbPassword = $state.DbPassword }
    Write-Host "    Reusing settings from $statePath" -ForegroundColor DarkGray
}

if (-not $AppName) { $AppName = 'hope-daycare-' + ([guid]::NewGuid().ToString('N').Substring(0, 6)) }
if (-not $PlanName) { $PlanName = "$AppName-plan" }
if (-not $DbServerName) { $DbServerName = "$AppName-db" }
if (-not $DbPassword) { $DbPassword = New-Secret }

if ($AppName -notmatch '^[a-z0-9][a-z0-9-]{0,58}[a-z0-9]$') {
    Fail "AppName '$AppName' must be 2-60 chars of lowercase letters, digits and hyphens."
}
if ($DbServerName -notmatch '^[a-z0-9][a-z0-9-]{0,61}[a-z0-9]$' -or $DbServerName -match '--') {
    Fail "DbServerName '$DbServerName' must be 3-63 lowercase letters, digits and single hyphens."
}

$dbHost = "$DbServerName.postgres.database.azure.com"
$dbUser = [uri]::EscapeDataString($DbAdmin)
$dbPass = [uri]::EscapeDataString($DbPassword)
$dbUrlTpl = 'postgresql://{0}:{1}@{2}:5432/{3}?sslmode={4}'
$dbUrl = $dbUrlTpl -f $dbUser, $dbPass, $dbHost, $DbName, 'verify-full'

# ---------------------------------------------------------------------------
# 2. Resource group + PostgreSQL Flexible Server
# ---------------------------------------------------------------------------
Step "Resource group $ResourceGroup ($Location)"
Invoke-Native 'az' @('group', 'create', '--name', $ResourceGroup, '--location', $Location, '--output', 'none') | Out-Null

Step "PostgreSQL Flexible Server $DbServerName"
$pg = Get-AzJson @('postgres', 'flexible-server', 'show', '--resource-group', $ResourceGroup, '--name', $DbServerName, '-o', 'json')
if ($pg) {
    Note 'Server already exists - leaving it untouched.'
    if (-not $state -and -not $PSBoundParameters.ContainsKey('DbPassword')) {
        Fail "Server '$DbServerName' exists but its admin password is unknown. Re-run with -DbPassword '<password>', or reset it with: az postgres flexible-server update -g $ResourceGroup -n $DbServerName --admin-password '<new password>'"
    }
} else {
    Note 'Creating server (this takes 3-6 minutes)...'
    Invoke-Native 'az' @(
        'postgres', 'flexible-server', 'create',
        '--resource-group', $ResourceGroup,
        '--name', $DbServerName,
        '--location', $Location,
        '--admin-user', $DbAdmin,
        '--admin-password', $DbPassword,
        '--version', '16',
        '--tier', 'Burstable',
        '--sku-name', 'Standard_B1ms',
        '--storage-size', '32',
        '--backup-retention', '7',
        '--public-access', '0.0.0.0',
        '--yes',
        '--output', 'none'
    ) | Out-Null
}

Step "Database $DbName"
$db = Get-AzJson @('postgres', 'flexible-server', 'db', 'show', '--resource-group', $ResourceGroup, '--server-name', $DbServerName, '--name', $DbName, '-o', 'json')
if ($db) {
    Note 'Database already exists.'
} else {
    # Azure CLI 2.94 no longer creates the initial database as part of
    # `flexible-server create`; --database-name is now reserved for elastic
    # clusters. Create it explicitly instead.
    Invoke-Native 'az' @(
        'postgres', 'flexible-server', 'db', 'create',
        '--resource-group', $ResourceGroup,
        '--server-name', $DbServerName,
        '--name', $DbName,
        '--output', 'none'
    ) | Out-Null
}

Save-State

# Make sure this shell can reach the server to apply the schema.
$clientIp = $null
$clientRule = 'deploy-client'
try {
    $clientIp = (Invoke-RestMethod -Uri 'https://api.ipify.org?format=json' -TimeoutSec 20).ip
} catch {
    Warn 'Could not detect the public IP; schema init will use an existing firewall rule (if any).'
}
if ($clientIp) {
    Note "Allowing $clientIp through the database firewall for schema deployment"
    Invoke-Native 'az' @(
        'postgres', 'flexible-server', 'firewall-rule', 'create',
        '--resource-group', $ResourceGroup,
        '--server-name', $DbServerName,
        '--name', $clientRule,
        '--start-ip-address', $clientIp,
        '--end-ip-address', $clientIp,
        '--output', 'none'
    ) | Out-Null
}

# ---------------------------------------------------------------------------
# 3. App Service plan + web app
# ---------------------------------------------------------------------------
Step "App Service plan $PlanName ($Sku, Linux)"
$plan = Get-AzJson @('appservice', 'plan', 'show', '--resource-group', $ResourceGroup, '--name', $PlanName, '-o', 'json')
if ($plan) {
    Note 'Plan already exists.'
} else {
    Invoke-Native 'az' @(
        'appservice', 'plan', 'create',
        '--resource-group', $ResourceGroup,
        '--name', $PlanName,
        '--location', $Location,
        '--is-linux',
        '--sku', $Sku,
        '--output', 'none'
    ) | Out-Null
}

Step "Web app $AppName"
$app = Get-AzJson @('webapp', 'show', '--resource-group', $ResourceGroup, '--name', $AppName, '-o', 'json')
if ($app) {
    Note 'Web app already exists.'
} else {
    $createOutput = Invoke-Native 'az' @(
        'webapp', 'create',
        '--resource-group', $ResourceGroup,
        '--plan', $PlanName,
        '--name', $AppName,
        '--runtime', $NodeRuntime,
        '--output', 'none'
    ) -AllowFailure
    $created = Get-AzJson @('webapp', 'show', '--resource-group', $ResourceGroup, '--name', $AppName, '-o', 'json')
    if (-not $created -and $NodeRuntime -ne 'NODE:22-lts') {
        Warn "$NodeRuntime is not available in $Location - falling back to NODE:22-lts."
        Invoke-Native 'az' @(
            'webapp', 'create',
            '--resource-group', $ResourceGroup,
            '--plan', $PlanName,
            '--name', $AppName,
            '--runtime', 'NODE:22-lts',
            '--output', 'none'
        ) | Out-Null
    }
    if (-not (Get-AzJson @('webapp', 'show', '--resource-group', $ResourceGroup, '--name', $AppName, '-o', 'json'))) {
        Write-Host $createOutput -ForegroundColor DarkGray
        Fail "Could not create web app '$AppName'. The name must be globally unique; try -AppName <something-else>."
    }
}

Step 'Configuring app settings'
Invoke-Native 'az' @(
    'webapp', 'config', 'appsettings', 'set',
    '--resource-group', $ResourceGroup,
    '--name', $AppName,
    '--settings',
    'NODE_ENV=production',
    'SCM_DO_BUILD_DURING_DEPLOYMENT=true',
    'WEBSITES_ENABLE_APP_SERVICE_STORAGE=false',
    "DATABASE_URL=$dbUrl",
    '--output', 'none'
) | Out-Null

Invoke-Native 'az' @(
    'webapp', 'update',
    '--resource-group', $ResourceGroup,
    '--name', $AppName,
    '--https-only', 'true',
    '--output', 'none'
) | Out-Null

Invoke-Native 'az' @(
    'webapp', 'config', 'set',
    '--resource-group', $ResourceGroup,
    '--name', $AppName,
    '--min-tls-version', '1.2',
    '--ftps-state', 'Disabled',
    '--output', 'none'
) | Out-Null

$appHost = (Invoke-Native 'az' @('webapp', 'show', '--resource-group', $ResourceGroup, '--name', $AppName, '--query', 'defaultHostName', '-o', 'tsv')).Trim()
$appUrl = "https://$appHost"

# Persist names + generated secrets so a re-run needs no parameters.
Save-State

if ($SkipDeploy) {
    Step 'Skipping deployment (-SkipDeploy)'
} else {
    # -----------------------------------------------------------------------
    # 4. Zip + deploy
    # -----------------------------------------------------------------------
    Step 'Packaging the application'
    if (Test-Path $zipPath) { Remove-Item $zipPath -Force }
    $staging = Join-Path $env:TEMP ("hope-daycare-deploy-" + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $staging | Out-Null
    try {
        $excludeDirs = @('node_modules', '.git', '.github', 'deploy', '.vscode', '.idea')
        Get-ChildItem -LiteralPath $repoRoot -Force | Where-Object {
            $excludeDirs -notcontains $_.Name -and
            $_.Name -notlike '.env*' -and
            $_.Name -ne 'app.zip'
        } | ForEach-Object {
            Copy-Item -LiteralPath $_.FullName -Destination $staging -Recurse -Force
        }

        # Build the archive by hand so entries use "/" separators. .NET Framework
        # (Windows PowerShell 5.1) writes "\" with CreateFromDirectory, and Kudu
        # treats those as part of the file name on Linux.
        Add-Type -AssemblyName System.IO.Compression
        Add-Type -AssemblyName System.IO.Compression.FileSystem
        $archive = [System.IO.Compression.ZipFile]::Open($zipPath, [System.IO.Compression.ZipArchiveMode]::Create)
        try {
            $prefixLength = $staging.Length + 1
            Get-ChildItem -LiteralPath $staging -Recurse -File -Force | ForEach-Object {
                $entryName = $_.FullName.Substring($prefixLength).Replace('\', '/')
                [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
                    $archive, $_.FullName, $entryName, [System.IO.Compression.CompressionLevel]::Optimal
                ) | Out-Null
            }
        } finally {
            $archive.Dispose()
        }
        Note ("Package: {0:N1} MB, {1} files" -f ((Get-Item $zipPath).Length / 1MB), (Get-ChildItem -LiteralPath $staging -Recurse -File -Force).Count)
    } finally {
        Remove-Item $staging -Recurse -Force -ErrorAction SilentlyContinue
    }

    Step "Deploying to $appHost"
    Note 'Oryx installs production dependencies and the site restarts on the new build.'
    Invoke-Native 'az' @(
        'webapp', 'deploy',
        '--resource-group', $ResourceGroup,
        '--name', $AppName,
        '--src-path', $zipPath,
        '--type', 'zip',
        '--clean', 'true',
        '--output', 'none'
    ) | Out-Null

    # -----------------------------------------------------------------------
    # 5. Schema + optional seed
    # -----------------------------------------------------------------------
    if (-not $SkipDbInit) {
        Step "Applying db/init.sql to $dbHost/$DbName"
        $npm = if (Get-Command npm.cmd -ErrorAction SilentlyContinue) { 'npm.cmd' } else { 'npm' }
        Push-Location $repoRoot
        try {
            if (-not (Test-Path (Join-Path $repoRoot 'node_modules'))) {
                Note 'Installing dependencies for the schema scripts'
                Invoke-Native $npm @('ci', '--omit=dev', '--no-audit', '--no-fund') | Out-Null
            }

            $scriptOutput = ''
            $env:DATABASE_URL = $dbUrl
            $scriptOutput = Invoke-Native 'node' @('db/init.js') -AllowFailure
            $initFailed = ($script:LastExitCode -ne 0) -or ($scriptOutput -match 'Schema init failed')
            if ($initFailed) {
                if ($scriptOutput -match 'self[- ]signed certificate|UNABLE_TO_VERIFY_LEAF_SIGNATURE|SELF_SIGNED_CERT_IN_CHAIN|unable to get local issuer|unable to verify the first certificate') {
                    Warn 'The server certificate is not in this machine''s trust store.'
                    Note 'Retrying with sslmode=no-verify (traffic stays encrypted, chain is not validated).'
                    $dbUrl = $dbUrlTpl -f $dbUser, $dbPass, $dbHost, $DbName, 'no-verify'
                    $env:DATABASE_URL = $dbUrl
                    Invoke-Native 'az' @(
                        'webapp', 'config', 'appsettings', 'set',
                        '--resource-group', $ResourceGroup,
                        '--name', $AppName,
                        '--settings', "DATABASE_URL=$dbUrl",
                        '--output', 'none'
                    ) | Out-Null
                    $scriptOutput = Invoke-Native 'node' @('db/init.js') -AllowFailure
                    $initFailed = ($script:LastExitCode -ne 0) -or ($scriptOutput -match 'Schema init failed')
                }
                if ($initFailed) {
                    Write-Host $scriptOutput -ForegroundColor DarkGray
                    Fail 'Applying the schema failed. Check the database firewall and DATABASE_URL above.'
                }
            }
            Note 'Schema applied.'

            if ($Seed) {
                Step 'Seeding development data'
                $scriptOutput = Invoke-Native 'node' @('db/seed.js') -AllowFailure
                if ($script:LastExitCode -ne 0 -or $scriptOutput -match 'Seed failed:') {
                    Write-Host $scriptOutput -ForegroundColor DarkGray
                    Fail 'Seeding failed.'
                }
                Note $scriptOutput.Trim()
            }
            Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
        } finally {
            Pop-Location
        }
    }

    # -----------------------------------------------------------------------
    # 6. Health check
    # -----------------------------------------------------------------------
    if ($SkipHealthCheck) {
        Step 'Skipping health check (-SkipHealthCheck)'
    } else {
        Step 'Waiting for the app to answer /api/health'
        $healthy = $false
        $deadline = (Get-Date).AddMinutes(10)
        while ((Get-Date) -lt $deadline) {
            try {
                $health = Invoke-RestMethod -Uri "$appUrl/api/health" -TimeoutSec 20
                if ($health.status -eq 'ok') { $healthy = $true; break }
            } catch { }
            Start-Sleep -Seconds 10
            Write-Host '.' -NoNewline
        }
        Write-Host ''
        if ($healthy) {
            Note 'App is responding.'
        } else {
            Warn 'The app did not return status "ok" within 10 minutes.'
            Warn "Inspect the logs with: az webapp log tail -g $ResourceGroup -n $AppName"
        }
    }
}

# ---------------------------------------------------------------------------
# 7. Clean up the temporary firewall rule
# ---------------------------------------------------------------------------
if ($clientIp -and -not $KeepClientFirewallRule) {
    Step "Removing firewall rule '$clientRule' for $clientIp"
    Invoke-Native 'az' @(
        'postgres', 'flexible-server', 'firewall-rule', 'delete',
        '--resource-group', $ResourceGroup,
        '--server-name', $DbServerName,
        '--name', $clientRule,
        '--yes',
        '--output', 'none'
    ) -AllowFailure | Out-Null
}

# ---------------------------------------------------------------------------
# 8. Summary
# ---------------------------------------------------------------------------
Write-Host ''
Write-Host 'Azure deployment ready' -ForegroundColor Green
Write-Host ('-' * 64) -ForegroundColor DarkGray
Write-Host "  App URL        $appUrl"
Write-Host "  Health         $appUrl/api/health"
Write-Host "  Resource group $ResourceGroup ($Location)"
Write-Host "  Web app        $AppName  (plan $PlanName, $Sku)"
Write-Host "  PostgreSQL     $dbHost (server $DbServerName, db $DbName, user $DbAdmin)"
Write-Host "  Secrets        $statePath"
if ($Seed) {
    Write-Host ''
    Write-Host '  Demo sign-in: 081 456 5643 / Password123 (parent) - 084 567 8901 / Password123 (staff)' -ForegroundColor DarkGray
}
Write-Host ''
Write-Host '  Logs:      az webapp log tail -g ' -NoNewline; Write-Host "$ResourceGroup -n $AppName"
Write-Host '  Redeploy:  ./deploy/azure-deploy.ps1'
Write-Host '  Tear down: az group delete -n ' -NoNewline; Write-Host "$ResourceGroup --yes --no-wait"
Write-Host ''
Warn 'This build still trusts the client-supplied X-User-Id header (see README > Known gaps). Do not put real family data in it before that is fixed.'
