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
│   └── pages/
│       ├── login/
│       │   └── Login.html      # Responsive login page (mobile + desktop layouts)
│       └── signup/
│           └── CreateAccount.html  # Five-step sign-up wizard
├── config/
│   └── db.js                   # PostgreSQL connection pool (`query` helper)
├── db/
│   ├── init.sql                # Schema, applied on first Postgres boot
│   ├── init.js                 # Placeholder for a Node-based table setup
│   └── seed.js                 # Placeholder for seed data
├── modules/
│   └── users/
│       ├── user.repository.js  # User CRUD queries
│       └── users.routes.js     # GET/POST /users
├── server.js                   # Express entry point
├── compose.yml                 # App + PostgreSQL stack
├── Dockerfile
├── .env.example
├── package.json
├── package-lock.json
├── .gitignore
├── .gitattributes
└── README.md
```

## Tech stack

- Frontend: static HTML5, [Tailwind CSS](https://tailwindcss.com/) via the CDN
  (configured inline in each page), Google Fonts and Material Symbols icons.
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

`APP_PORT` changes the host port without changing the port the app listens on
inside the container.

## Run locally (without Docker)

```bash
npm install
npm run dev        # node --watch server.js
# or
npm start          # node server.js
```

Local runs need a reachable PostgreSQL instance and `DATABASE_URL` in `.env`, e.g.:

```dotenv
PORT=3000
DATABASE_URL=postgresql://hope:change_me_in_production@localhost:5432/hope_daycare
```

## API

| Method | Path          | Description                        |
|--------|---------------|------------------------------------|
| GET    | `/api/health` | Returns `{ status: "ok" }`         |
| GET    | `/users`      | Returns all users, newest first    |
| POST   | `/users`      | Creates a user                     |

`POST /users` expects a JSON body:

```json
{
  "phone": "+27814616662",
  "email": "thandi@example.com",
  "passwordHash": "$2b$12$...",
  "portalRole": "parent",
  "firstName": "Thandi",
  "surname": "Mokoena",
  "avatarUrl": null,
  "isActive": true,
  "mustChangePassword": false
}
```

`phone`, `passwordHash`, `portalRole`, `firstName` and `surname` are required
(`400` otherwise). `portalRole` must be `parent` or `staff`. `email` is optional.
A duplicate phone or email returns `409`. `password_hash` is never returned by the
API.

## Navigation flow

1. `public/index.html` — loading screen; after the progress animation finishes,
   a **Continue** button appears.
2. `public/pages/login/Login.html` — login screen. On mobile the submit action
   points to `../dashboard/Dashboard.html`; on desktop it points to
   `../dashboard-desktop/Dashboard.html`.
3. `public/pages/signup/CreateAccount.html` — five-step sign-up wizard
   (personal info, contact details, home address, emergency contact, password).
   The final step submits to the dashboard.

## Known gaps

- Both dashboard variants (`pages/dashboard/Dashboard.html` and
  `pages/dashboard-desktop/Dashboard.html`) are referenced but not yet
  implemented, so those links currently 404.
- Authentication is not wired up; the login form links straight to the dashboard
  and the sign-up form submits to a dashboard URL.
- `db/init.js` and `db/seed.js` are empty; the only schema is `db/init.sql`.
- `/users` endpoints have no authentication or authorisation yet; anyone can
  list or create users. Password hashing is not implemented, so callers must
  supply `passwordHash` (Argon2id/bcrypt) themselves for now.
- The sign-up page loads its logo from an external `googleusercontent.com` URL
  instead of `public/assets/hope_logo.png`.
- There is no automated test suite yet.

## Design tokens

Colours, typography, spacing, radii and motion timings are defined in the inline
`tailwind.config` script block at the top of each HTML file. Keep those blocks in
sync when changing the theme so all pages stay consistent.
