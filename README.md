# Hope Day Care

Centre management portal for a day care centre. The frontend is a set of static
pages (loading screen, login, and a five-step sign-up wizard) served by an Express
backend, with PostgreSQL for persistence.

## Project structure

```
├── public/                     # Static frontend, served by Express
│   ├── index.html              # Loading screen (progress bar → Continue → login)
│   ├── assets/                 # Brand images
│   │   ├── hope_logo.png
│   │   └── loading.jpg
│   ├── shared/
│   │   ├── api.js              # JSON fetch wrapper for /api/*
│   │   ├── auth.js             # API calls, session + role routing, Alpine forms
│   │   ├── dashboard.js        # Staff dashboard Alpine app
│   │   ├── parent.js           # Parent portal Alpine app
│   │   ├── styles.css          # Shared component styles
│   │   └── tailwind-config.js  # Shared design tokens
│   └── pages/
│       ├── dashboard/
│       │   ├── parent_dashboard.html  # Parent portal (role-guarded)
│       │   └── staff_dashboard.html   # Staff dashboard (role-guarded)
│       ├── login/
│       │   ├── ForgotPassword.html  # Phone + email password recovery
│       │   └── Login.html      # Responsive login page (mobile + desktop layouts)
│       └── signup/
│           └── CreateAccount.html  # Five-step sign-up wizard
├── config/
│   └── db.js                   # PostgreSQL connection pool (`query` helper)
├── db/
│   ├── init.sql                # Schema: users, children, attendance, payments, fees
│   ├── init.js                 # Applies init.sql from the command line
│   └── seed.js                 # Users, children, attendance and payments
├── modules/
│   ├── ai/                     # Rule-based assistant (`/api/ai/chat`)
│   ├── attendance/             # Daily roll (`/api/attendance`)
│   ├── auth/                   # Session header middleware + logout
│   ├── children/               # Staff children list/search
│   ├── common/                 # Date + validation helpers
│   ├── dashboard/              # Staff summary (`/api/dashboard/summary`)
│   ├── fees/                   # Fee settings (`/api/fees`)
│   ├── parent/                 # Parent portal (`/api/parent/*`)
│   ├── payments/               # Bills, generation, mark paid
│   ├── staff/                  # Staff list (`/api/staff`)
│   └── users/
│       ├── password.js         # scrypt hash/verify helpers
│       ├── phone.js            # Phone normalisation (0XXXXXXXXX)
│       ├── user.repository.js  # User CRUD and password-reset queries
│       └── users.routes.js     # Users API, login and password recovery
├── tests/                      # Node test runner unit tests
├── deploy/                     # Azure deployment scripts (PowerShell)
├── .github/workflows/          # GitHub Actions: test + deploy to Azure
├── server.js                   # Express entry point
├── compose.yml                 # App + PostgreSQL stack
├── Dockerfile
├── DEPLOY-AZURE.md             # Azure deployment guide
├── .env.example
├── package.json
├── package-lock.json
├── .gitignore
├── .gitattributes
└── README.md
```

## Tech stack

- Frontend: static HTML5, [Tailwind CSS](https://tailwindcss.com/) via the CDN,
  shared design tokens in `public/shared/tailwind-config.js`, Google Fonts and
  Material Symbols icons.
- Backend: Node.js 22+ with Express 5 (ES modules).
- Database: PostgreSQL, accessed through the `pg` connection pool.
- Configuration: `dotenv`.
- Containerisation: Docker Compose.

## Run with Docker (recommended)

```bash
# create your local env file, then change the database password
cp .env.example .env          # Windows PowerShell: Copy-Item .env.example .env

docker compose up --build
```

- App: <http://localhost:3000>
- Health check: <http://localhost:3000/api/health>
- PostgreSQL: `localhost:5432` (configurable with `POSTGRES_PORT`)
- Database data is kept in the named volume `postgres_data`.
- `db/init.sql` runs only when that volume is created for the first time.
  To wipe the database and re-run it:

  ```bash
  docker compose down -v
  docker compose up --build
  ```

  Schema changes are not applied to an existing volume automatically, so do this
  after editing `db/init.sql` (or write a migration).

  `db/init.sql` is idempotent, so it can also be replayed against a running
  database without wiping the volume:

  ```bash
  docker compose exec -T db psql -U hope -d hope_daycare < db/init.sql
  ```

`APP_PORT` changes the host port without changing the port the app listens on
inside the container.

## Run locally (without Docker)

```bash
npm install
npm run db:init    # apply db/init.sql (idempotent)
npm run seed       # optional development data
npm run dev        # node --watch server.js
# or
npm start          # node server.js
```

Local runs need a reachable PostgreSQL instance and `DATABASE_URL` in `.env`, e.g.:

```dotenv
PORT=3000
DATABASE_URL=postgresql://hope:change_me_in_production@localhost:5432/hope_daycare
GROQ_API_KEY=gsk_...            # staff AI Assist; optional in development
GROQ_MODEL=openai/gpt-oss-120b  # optional override
```

Without `GROQ_API_KEY` the AI Assist screen still answers the common questions
(attendance, unpaid fees, staff, reminders) with the built-in keyword replies.

Run the unit tests with `npm test` (Node's built-in test runner; no database
required).

## Deploy to Azure

The app runs on Linux App Service with Azure Database for PostgreSQL Flexible
Server. One script creates the resource group, database, plan and web app,
deploys the code and applies the schema:

```powershell
az login
./deploy/azure-deploy.ps1          # add -Seed for demo data
```

See [DEPLOY-AZURE.md](DEPLOY-AZURE.md) for prerequisites, the equivalent Azure
portal steps, continuous deployment from GitHub (`.github/workflows/deploy-azure.yml`),
troubleshooting and teardown.

## Seed data

`db/seed.js` adds development data and is safe to run repeatedly: users,
children, guardians and payments are upserted, and existing attendance rows are
left untouched.

```bash
# Docker stack running
docker compose exec app node db/seed.js

# Local Node + DATABASE_URL in .env
npm run seed
```

All seeded accounts use the password `Password123`.

| Role   | Name            | Phone        | Email                       |
|--------|-----------------|--------------|-----------------------------|
| parent | Thandi Mokoena  | 0814565643   | thandi.mokoena@example.com  |
| parent | Sipho Ndlovu    | 0823456789   | sipho.ndlovu@example.com    |
| parent | Lerato Dlamini  | 0834567890   | lerato.dlamini@example.com  |
| staff  | Nomsa Khumalo   | 0845678901   | nomsa.khumalo@example.com   |
| staff  | James van Wyk   | 0856789012   | james.vanwyk@example.com    |

The staff accounts also have job titles: Nomsa Khumalo is **Centre Manager**
and James van Wyk is **Educator**.

### Children

| Child             | Parent          | Status    | Enrolled   |
|-------------------|-----------------|-----------|------------|
| Lethabo Mokoena   | Thandi Mokoena  | enrolled  | 2023-02-01 |
| Naledi Mokoena    | Thandi Mokoena  | enrolled  | 2025-01-15 |
| Bongani Ndlovu    | Sipho Ndlovu    | enrolled  | 2022-11-07 |
| Amahle Dlamini    | Lerato Dlamini  | enrolled  | 2024-02-05 |
| Siyabonga Dlamini | Lerato Dlamini  | enrolled  | 2025-03-03 |
| Kagiso Mokoena    | Thandi Mokoena  | pending   | —          |
| Lindiwe Dlamini   | Lerato Dlamini  | pending   | —          |
| Tshepo Ndlovu     | Sipho Ndlovu    | withdrawn | 2024-01-10 |

The seed also adds weekday attendance for **November 2026 and 1–8 December
2026** (135 rows) and one bill per parent for both months:

- November: all three parents paid, R12 000 collected.
- December: Sipho and Lerato paid, Thandi unpaid — R7 250 of R12 000 collected.

Fees come from `fee_settings`: R2 500 base per month, with 10% off each
additional child, so a two-child household is billed R4 750.

## Database schema

| Table             | Purpose                                                    |
|-------------------|------------------------------------------------------------|
| `users`           | Parents and staff, with auth and profile fields            |
| `children`        | Enrolled children and pending applications                 |
| `child_guardians` | Links a parent account to a child, with relation           |
| `attendance`      | One row per child per day (present, check-in time)         |
| `payments`        | One bill per parent per month (paid/unpaid, due, paid date)|
| `fee_settings`    | Single-row base fee and additional-child discount          |

## API

All `/api/*` routes are called through `public/shared/api.js`, which sends the
signed-in user's id as the `X-User-Id` header (taken from `hdc_session`). Staff
routes reject parent accounts with `403`, and parent routes do the same for
staff. A missing or unknown user id returns `401`, which sends the browser back
to the login page.

### Accounts

| Method | Path               | Description                                |
|--------|--------------------|--------------------------------------------|
| GET    | `/api/health`      | Returns `{ status: "ok" }`                 |
| GET    | `/users`           | Returns all users, newest first            |
| POST   | `/users`           | Registers a user                           |
| POST   | `/users/login`     | Verifies credentials, returns the user     |
| POST   | `/users/reset-password` | Updates the password when phone + email match |
| POST   | `/api/auth/logout` | No-op (`204`); the client clears its session |

`POST /users` expects a JSON body:

```json
{
  "phone": "081 000 0001",
  "email": "thandi@example.com",
  "password": "correct horse battery staple",
  "portalRole": "parent",
  "firstName": "Thandi",
  "surname": "Mokoena",
  "address": "12 Protea Street, Soweto, 1804",
  "emergencyName": "Sibusiso Mokoena",
  "emergencyPhone": "082 111 2222",
  "avatarUrl": null,
  "isActive": true,
  "mustChangePassword": false
}
```

`address`, `emergencyName`, `emergencyPhone` and `jobTitle` are optional.
`phone`, `password`, `portalRole`, `firstName` and `surname` are required
(`400` otherwise). `password` must be at least 8 characters and is hashed with
scrypt before storage. `portalRole` must be `parent` or `staff`. `email` is
optional. A duplicate phone or email returns `409`. `password_hash` is never
returned by the API. Phones are normalised to `0XXXXXXXXX`, so `+27 81 000 0001`
and `0810000001` are the same account.

`POST /users/login` expects `{ "phone": "...", "password": "..." }` and returns
the public user (updating `last_login_at`), or `401` with a generic message if
the phone/password pair is wrong.

The sign-up wizard always registers `portalRole: "parent"` and now sends the
address and emergency-contact fields it collects. Staff accounts are expected to
be created by an administrator through `POST /users`.

`POST /users/reset-password` expects
`{ "phone": "...", "email": "...", "newPassword": "..." }` and returns `204`
whether or not the phone/email pair matched, so it cannot be used to discover
accounts. A match updates the password; an account without an email on file
cannot use self-service recovery.

### Staff endpoints (`portal_role = staff`)

| Method | Path                              | Description                                      |
|--------|-----------------------------------|--------------------------------------------------|
| GET    | `/api/dashboard/summary`          | Enrolment counts, Mon–Fri / Jan–Dec attendance and revenue |
| GET    | `/api/attendance?date=YYYY-MM-DD` | Daily roll for a date                            |
| PUT    | `/api/attendance?date=YYYY-MM-DD` | Save `{ records: [{ childId, present }] }`       |
| GET    | `/api/children?status=&q=`        | Children by status, with totals and active parents |
| POST   | `/api/children`                   | Add a child and optionally link a parent        |
| PATCH  | `/api/children/:id`               | Change a child's enrollment status              |
| GET    | `/api/payments?month=YYYY-MM`     | Bills, monthly totals and the year's revenue series |
| POST   | `/api/payments/generate`          | Create missing bills for `{ month }`             |
| PATCH  | `/api/payments/:id`               | `{ status: "paid" \| "unpaid" }`                 |
| GET    | `/api/staff`                      | Staff list, active and inactive                  |
| POST   | `/api/staff`                      | Add a staff account                              |
| PATCH  | `/api/staff/:id`                  | Edit a staff account or reset its password       |
| GET    | `/api/fees`                       | Base fee and additional-child discount           |
| PUT    | `/api/fees`                       | Save `{ baseFee, discountPct }`                  |
| POST   | `/api/ai/chat`                    | Ask Hope AI `{ message, history? }`              |

Payment generation uses `fee_settings`: the first enrolled child pays the base
fee and each additional child gets the configured discount.

`POST /api/children` accepts `{ firstName, surname, dob, sex, status?, allergies?, parentId?, relation? }`.
The parent link is optional, but a relation must be supplied when a parent is selected.

`PATCH /api/children/:id` accepts `{ status }` (`pending`, `enrolled` or `withdrawn`).
Moving a child to `enrolled` sets `enrolled_on` the first time.

### Parent endpoints (`portal_role = parent`)

| Method | Path                            | Description                                     |
|--------|---------------------------------|-------------------------------------------------|
| GET    | `/api/parent/dashboard`         | Counts, current balance and monthly payment grid|
| GET    | `/api/parent/profile`           | Name, contact and emergency details             |
| PATCH  | `/api/parent/profile`           | Update profile fields                           |
| PUT    | `/api/parent/password`          | `{ currentPassword, newPassword }`              |
| GET    | `/api/parent/children`          | The signed-in parent's children                 |
| GET    | `/api/parent/children/:id`      | Child detail, attendance and current week       |
| GET    | `/api/parent/payments`          | Current bill, fee breakdown and history         |
| POST   | `/api/parent/applications`      | Apply for a place (creates a pending child)     |

### AI Assist

`POST /api/ai/chat` sends the question plus a snapshot of the current dashboard
data (enrolment, today's attendance, unpaid fees for the month and active staff)
to Groq's OpenAI-compatible chat API. The browser never sees `GROQ_API_KEY`.
The endpoint accepts an optional `history` array of `{ role, content }` turns so
follow-up questions keep their context. If the key is missing, it falls back to
the earlier keyword-based replies.

## Navigation flow

1. `public/index.html` — loading screen; after the progress animation finishes,
   a **Continue** button appears.
2. `public/pages/login/Login.html` — login screen. Submits to `POST /users/login`
   and stores the returned user in `localStorage` as the session. The session's
   `portal_role` (`parent` or `staff`) decides the landing page.
3. `public/pages/login/ForgotPassword.html` — password recovery. Submits phone,
   email and a new password to `POST /users/reset-password`, then returns the
   user to the login screen.
4. `public/pages/signup/CreateAccount.html` — five-step sign-up wizard
   (personal info, contact details, home address, emergency contact, password).
   The final step submits to `POST /users` with the address and emergency
   details, signs the new account in, and sends parents to the parent portal.
5. `public/pages/dashboard/parent_dashboard.html` — parent portal
   (`portal_role = parent`).
6. `public/pages/dashboard/staff_dashboard.html` — staff dashboard
   (`portal_role = staff`).

Both dashboards refuse to render without a session and redirect a signed-in user
who has the wrong role to the other dashboard.

## Known gaps

- `/api/*` identity is the client-supplied `X-User-Id` header. Routes check the
  role, but this is not secure authentication; replace it with server-side
  sessions or signed tokens before production.
- Sessions are a client-side `localStorage` object and the `/users` endpoints are
  public, so a user can call them without signing in.
- Password recovery matches the phone and email on file, so parents who signed
  up without an email must ask the centre to reset their password. Before
  production, replace it with a time-limited reset token sent to the account
  owner.
- AI Assist sends dashboard data to a third-party API (Groq). Review that data
  processing arrangement before using it with real family records.
- The staff screens are read-only for children: creating, editing or withdrawing
  child records still goes through the API directly. Staff accounts can be added
  and edited from the Staff screen.
- Unit tests cover the shared helpers and fee maths, not the database-backed
  routes end to end.

## Design tokens

Colours, typography, spacing, radii and motion timings live in
`public/shared/tailwind-config.js` (loaded by every page before Alpine) and
`public/shared/styles.css`. Keep page-specific markup on those classes so the
theme stays consistent.
