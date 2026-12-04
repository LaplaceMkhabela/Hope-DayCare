# Hope Day Care

Centre management portal for a day care centre. The current scope is the frontend:
a branded loading screen that leads into a login page, with separate mobile and
desktop layouts.

## Project structure

```
frontend/
├── index.html              # Loading screen (progress bar → Continue → login)
├── assests/                # Brand images (note: folder name is spelled "assests")
│   ├── hope_logo.png
│   └── loading.jpg
└── pages/
    └── login/
        └── Login.html      # Responsive login page (mobile + desktop layouts)
```

## Tech stack

- Static HTML5
- [Tailwind CSS](https://tailwindcss.com/) via the CDN, configured inline in each page
- Google Fonts (Wix Madefor Display, Radio Canada Big, Spline Sans Mono) and
  Material Symbols icons

No build step or package manager is required. Each page is self-contained.

## Running locally

Open `frontend/index.html` directly in a browser, or serve the folder to keep
relative asset paths predictable:

```bash
# From the repository root
npx serve frontend
# or
python -m http.server 8000 --directory frontend
```

Then visit `http://localhost:8000` (or the port printed by `serve`).

## Navigation flow

1. `frontend/index.html` — loading screen; after the progress animation finishes,
   a **Continue** button appears.
2. `frontend/pages/login/Login.html` — login screen. On mobile the submit action
   points to `../dashboard/Dashboard.html`; on desktop it points to
   `../dashboard-desktop/Dashboard.html`.

## Known gaps

- The signup pages (`pages/signup/CreateAccount.html` and
  `pages/signup-desktop/CreateAccount.html`) and both dashboard variants are
  referenced but not yet implemented, so those links currently 404.
- Authentication is not wired up; the login form links straight to the dashboard.

## Design tokens

Colours, typography, spacing, radii and motion timings are defined in the inline
`tailwind.config` script block at the top of each HTML file. Keep those blocks in
sync when changing the theme so both pages stay consistent.
