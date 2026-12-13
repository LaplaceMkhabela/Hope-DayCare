# Deploying Hope Day Care to Azure

The app is a Node.js/Express server that also serves the static frontend, backed
by PostgreSQL. The supported shape on Azure is:

| Piece | Azure service | Notes |
|-------|---------------|-------|
| Web app | **App Service** (Linux, Node 24 LTS, plan `B1`) | Runs `npm start`; HTTPS + a free `*.azurewebsites.net` hostname |
| Database | **Azure Database for PostgreSQL – Flexible Server** (`Standard_B1ms`, v16, 32 GiB) | Managed backups, SSL required |
| CI/CD (optional) | **GitHub Actions** with OIDC | No stored publish profile |

Approximate cost in South Africa North: **~$30/month** (App Service B1 ≈ $13,
PostgreSQL B1ms + 32 GiB ≈ $17). Check the
[pricing calculator](https://azure.microsoft.com/pricing/calculator/) for your
region. Delete the resource group when you are done to stop billing.

---

## 1. Prerequisites

| Requirement | Install |
|-------------|---------|
| Azure subscription | — |
| Azure CLI (`az`) | `winget install --exact Microsoft.AzureCLI` (then reopen the terminal) |
| Node.js 22+ | `winget install OpenJS.NodeJS.LTS` |
| Permission to create resources | `Contributor` on the subscription or a resource group |

Check the CLI is available and signed in:

```powershell
az login
az account show
```

## 2. One-command deployment

From the repository root:

```powershell
./deploy/azure-deploy.ps1
```

If PowerShell blocks the script:

```powershell
powershell -ExecutionPolicy Bypass -File .\deploy\azure-deploy.ps1
```

The script is idempotent — run it again to redeploy code after changes. It:

1. creates the resource group (default `hope-daycare-rg`, `southafricanorth`);
2. creates PostgreSQL Flexible Server `hope-daycare-<id>-db`, database
   `hope_daycare`, and a firewall rule so this machine can apply the schema;
3. creates the App Service plan and the web app `hope-daycare-<id>`;
4. sets `DATABASE_URL`, `NODE_ENV=production` and
   `SCM_DO_BUILD_DURING_DEPLOYMENT=true`;
5. zips the repo, deploys it, and lets Oryx install production dependencies;
6. applies `db/init.sql` from this machine, then removes the temporary firewall
   rule;
7. waits for `GET /api/health` to return `{"status":"ok"}`.

Generated names and the database password are written to
`deploy/.azure-deploy-state.json` (git-ignored). **Back that file up** — it is the
only copy of the admin password.

### Common variations

```powershell
# Include demo parents/staff/children/payments
./deploy/azure-deploy.ps1 -Seed

# Choose your own names and region
./deploy/azure-deploy.ps1 -AppName hope-daycare-prod -Location westeurope

# Use a fixed database password (required if the server already exists but
# deploy/.azure-deploy-state.json is gone)
./deploy/azure-deploy.ps1 -DbPassword 'A-long-unique-password1'

# Bigger plan for real traffic
./deploy/azure-deploy.ps1 -Sku P0v3

# Infrastructure only (no code push, no schema)
./deploy/azure-deploy.ps1 -SkipDeploy

# Code push only (skip schema/seed)
./deploy/azure-deploy.ps1 -SkipDbInit
```

| Parameter | Default | Purpose |
|-----------|---------|---------|
| `-ResourceGroup` | `hope-daycare-rg` | Resource group |
| `-Location` | `southafricanorth` | Region |
| `-AppName` | `hope-daycare-<6 hex>` | Web app → `https://<AppName>.azurewebsites.net` (globally unique) |
| `-Sku` | `B1` | App Service plan size (`B1`, `P0v3`, `P1v3`, …) |
| `-DbServerName` | `<AppName>-db` | PostgreSQL server name (globally unique) |
| `-DbPassword` | generated | PostgreSQL admin password |
| `-NodeRuntime` | `NODE:24-lts` | Falls back to `NODE:22-lts` if unavailable |
| `-Seed` | off | Run `db/seed.js` after the schema |
| `-SkipDeploy` / `-SkipDbInit` / `-SkipHealthCheck` | off | Partial runs |
| `-KeepClientFirewallRule` | off | Leave this machine's IP allowed in the DB firewall |

## 3. Verify

```powershell
$url = (Get-Content .\deploy\.azure-deploy-state.json | ConvertFrom-Json).AppUrl
Invoke-RestMethod "$url/api/health"     # {"status":"ok"}
Start-Process $url
```

With `-Seed`, sign in with `081 456 5643` / `Password123` (parent portal) or
`084 567 8901` / `Password123` (staff dashboard).

Live logs:

```powershell
az webapp log tail -g hope-daycare-rg -n <AppName>
```

## 4. Continuous deployment from GitHub (optional)

The workflow in `.github/workflows/deploy-azure.yml` runs `npm test` and then
deploys every push to `main`. It authenticates with OIDC, so no Azure secret is
stored in GitHub. Until the Azure values below are configured it reports a
notice and skips the deploy job instead of failing.

```powershell
./deploy/azure-github-oidc.ps1 -GitHubRepo LaplaceMkhabela/Hope-DayCare
```

That command creates an Entra app registration, a service principal with
**Website Contributor** on the resource group, and a federated credential for
`refs/heads/main`, then prints the values to add:

```powershell
gh secret set AZURE_CLIENT_ID       --repo LaplaceMkhabela/Hope-DayCare --body <id>
gh secret set AZURE_TENANT_ID       --repo LaplaceMkhabela/Hope-DayCare --body <id>
gh secret set AZURE_SUBSCRIPTION_ID --repo LaplaceMkhabela/Hope-DayCare --body <id>
gh variable set AZURE_WEBAPP_NAME   --repo LaplaceMkhabela/Hope-DayCare --body <AppName>
```

Creating app registrations needs Entra permissions (`Application Administrator`
or `Owner`). Without them, ask a tenant admin, or set the
`AZURE_WEBAPP_PUBLISH_PROFILE` secret from
`az webapp deployment list-publishing-profiles -g hope-daycare-rg -n <AppName> --xml`
and swap the login/deploy steps for `azure/webapps-deploy@v3` with
`publish-profile`.

## 5. Doing it in the Azure portal instead

The script performs these portal steps; use them if you prefer clicking, or to
understand what exists.

1. **Resource group** — *Resource groups → Create*: `hope-daycare-rg`,
   *South Africa North*.
2. **PostgreSQL** — *Create a resource → Azure Database for PostgreSQL flexible
   servers → Create*.
   - *Basics*: PostgreSQL **16**, Workload type **Development**, compute
     **Burstable, Standard_B1ms**, storage **32 GiB**, admin user `hopedbadmin`
     + a strong password. Note the server name (e.g. `hope-daycare-db`) — the
     host becomes `<name>.postgres.database.azure.com`.
   - *Networking*: **Public access**; tick *Allow public access from any Azure
     service within Azure to this server* and *Add current client IP address*.
   - *Create* (takes a few minutes), then *Databases → Create* →
     `hope_daycare`.
3. **Web app** — *Create a resource → Web App*.
   - *Basics*: **Publish: Code**, **Runtime stack: Node 24 LTS**, **Operating
     System: Linux**, region matching the database, plan **B1** (or reuse a
     plan).
4. **Settings → Environment variables** on the web app:

   | Name | Value |
   |------|-------|
   | `DATABASE_URL` | `postgresql://hopedbadmin:<password>@<server>.postgres.database.azure.com:5432/hope_daycare?sslmode=verify-full` |
   | `NODE_ENV` | `production` |
   | `SCM_DO_BUILD_DURING_DEPLOYMENT` | `true` |
   | `GROQ_API_KEY` | your Groq key from <https://console.groq.com/keys> (enables AI Assist) |
   | `GROQ_MODEL` | `openai/gpt-oss-120b` (optional override) |

   (URL-encode special characters in the password.) *Save* and let the app
   restart.
5. **Deployment** — either:
   - *Deployment Center → GitHub*: authorize, pick the repo and `main`; Azure
     commits a workflow to the repository, or
   - from your machine: `az webapp deploy -g hope-daycare-rg -n <AppName> --src-path app.zip --type zip --clean true`.
6. **Schema** — PostgreSQL → *Query editor (preview)*, sign in with the admin
   credentials, and run the contents of `db/init.sql`; optionally paste
   `db/seed.js` output or run `npm run seed` locally with the Azure
   `DATABASE_URL` exported.

Portal equivalent of the TLS/firewall hardening the script applies: web app →
*Configuration → General settings*: **HTTPS Only = On**, **Minimum inbound TLS
= 1.2**, **FTP state = Disabled**; PostgreSQL → *Networking*: no `0.0.0.0`
rule beyond the Azure-services one.

## 6. Updating the schema later

`db/init.sql` is idempotent, so after editing it:

```powershell
$enc = (Get-Content .\deploy\.azure-deploy-state.json | ConvertFrom-Json)
$ip  = (Invoke-RestMethod https://api.ipify.org?format=json).ip
az postgres flexible-server firewall-rule create -g $enc.ResourceGroup -s $enc.DbServerName `
  --name deploy-client --start-ip-address $ip --end-ip-address $ip
$env:DATABASE_URL = "postgresql://$($enc.DbAdmin):$([uri]::EscapeDataString($enc.DbPassword))@$($enc.DbHost):5432/$($enc.DbName)?sslmode=verify-full"
npm run db:init
az postgres flexible-server firewall-rule delete -g $enc.ResourceGroup -s $enc.DbServerName --name deploy-client --yes
```

## 7. Troubleshooting

| Symptom | Fix |
|---------|-----|
| `502`/`503` right after deploy | Oryx is still building, or startup failed. `az webapp log tail -g <rg> -n <app>`; confirm `SCM_DO_BUILD_DURING_DEPLOYMENT=true` and that `npm start` works locally. |
| Logs show `ECONNREFUSED`/`ETIMEDOUT` to the DB | PostgreSQL → *Networking* must allow Azure services (`0.0.0.0` rule). Also confirm the app and DB are in the same region/subscription. |
| `SELF_SIGNED_CERT_IN_CHAIN` / `UNABLE_TO_VERIFY_LEAF_SIGNATURE` | The database CA is not trusted by the runtime. The deploy script retries with `?sslmode=no-verify` automatically; to do it by hand, change `DATABASE_URL` to end in `?sslmode=no-verify`. |
| `Web app name is not available` | Names are global — pass a different `-AppName`. |
| `NODE:24-lts` not recognised | `az webapp list-runtimes --os-type linux`, or pass `-NodeRuntime NODE:22-lts`. |
| Schema script fails from your machine | Your IP changed. Re-run the deploy script (it re-adds the firewall rule), or add your IP in PostgreSQL → *Networking*. |
| Health check times out | `az webapp log tail`; check *Diagnose and solve problems → Availability and Performance*. |

Local parity check before deploying:

```powershell
npm ci
npm test
docker compose up --build      # Docker Desktop must be running
```

## 8. Tear down

```powershell
az group delete -n hope-daycare-rg --yes --no-wait
```

Use the resource group from `deploy/.azure-deploy-state.json`
(`hope-daycare-rg` by default). This deletes the web app, plan, database and all
data. Remove `deploy/.azure-deploy-state.json` and the Entra app registration
(`deploy/azure-github-oidc.ps1`) as well if you are done for good.

## 9. Security notes before real data

This deployment is production-*shaped*, but the application itself still has the
gaps listed in `README.md → Known gaps`:

- `/api/*` trusts the client-supplied `X-User-Id` header, so anyone who can
  reach the site can impersonate any user id. Replace it with server-side
  sessions or signed tokens before storing real family data.
- `/users` (list/create/reset-password) has no authentication.
- Password recovery matches phone + email rather than a time-limited token.

Infrastructure hardening that is safe to apply now:

```powershell
# Turn off basic-auth publishing credentials once CI/CD works
az resource update -g <rg> --namespace Microsoft.Web --resource-type basicPublishingCredentialsPolicies `
  --name scm --parent sites/<app> --set properties.allow=false
az resource update -g <rg> --namespace Microsoft.Web --resource-type basicPublishingCredentialsPolicies `
  --name ftp --parent sites/<app> --set properties.allow=false
```

For a stricter network posture, use PostgreSQL *Private access* (VNet
integration + private endpoint) and App Service VNet integration instead of the
public Azure-services firewall rule.
