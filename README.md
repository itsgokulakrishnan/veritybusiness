# Verity Business Portal

The portal recreates the supplied Stitch project as 29 standalone, responsive screens, plus utility screens for password reset and public review submission. Each Stitch screen keeps its original layout; navigation links connect the screens locally.

## Run locally

```sh
npm run dev
```

Open `http://localhost:4173`. The dashboard is the entry screen.

## Neon Postgres

The local server uses the pooled `DATABASE_URL` from the ignored `.env.local` file. Apply schema migrations with the direct `DATABASE_URL_UNPOOLED` connection:

```sh
npm run db:migrate
npm run build
```

`GET /api/health` checks the database connection. The Help & Support form writes validated requests to `business_support_requests`.

## Screens

Each screen is available at `/screens/<screen-name>.html`. The complete set is under [`public/screens/`](public/screens/), and the source visual system is in [`DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md).

Neon Auth powers email/password accounts, while workspace records, support tickets, generated QR links, and customer-submitted reviews are stored in Postgres. QR links open `/write-a-review?token=...`; submissions are attached to the owning business workspace. Email/SMS invitations and payment processing still need external provider configuration.
