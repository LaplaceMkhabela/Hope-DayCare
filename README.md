# Hope Day Care

Centre management portal for a day care centre. The frontend is a set of static
pages (loading screen, login, and a five-step sign-up wizard); the Node.js backend
serves them from `public/` and will host the API.

## Project structure

```
├── public/                     # Static frontend, served by the backend
│   ├── index.html              # Loading screen (progress bar → Continue → login)
│   ├── assets/                 # Brand images
│   │   ├── hope_logo.png
│   │   └── loading.jpg
│   └── pages/
│       ├── login/
│       │   └── Login.html      # Responsive login page (mobile + desktop layouts)
│       └── signup/
│           └── CreateAccount.html  # Five-step sign-up wizard
├── server.js                   # Backend entry point
├── package.json                # Backend dependencies and scripts
├── package-lock.json
├── .gitignore
├── .gitattributes
└── README.md
```

## Tech stack

- Frontend: static HTML5, [Tailwind CSS](https://tailwindcss.com/) via the CDN
  (configured inline in each page), Google Fonts and Material Symbols icons.
- Backend: Node.js (CommonJS) with `pg` for PostgreSQL and `dotenv` for
  configuration.

## Running locally

Install the backend dependencies from the repository root:

```bash
npm install
```

Serve the frontend either statically:

```bash
npx serve public
# or
python -m http.server 8000 --directory public
```

or through the backend, once `server.js` is implemented:

```bash
npm start
```

Then visit `http://localhost:8000` (or the port printed by `serve`).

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
- `server.js` is still empty, and `package.json` has no `start` script yet; Node
  falls back to `node server.js`.

## Design tokens

Colours, typography, spacing, radii and motion timings are defined in the inline
`tailwind.config` script block at the top of each HTML file. Keep those blocks in
sync when changing the theme so all pages stay consistent.
