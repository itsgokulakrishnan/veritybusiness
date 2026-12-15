# Verity Business Portal

The portal recreates the supplied Stitch project as 29 standalone, responsive screens. Each screen keeps its original Stitch layout and client-side interactions; navigation links connect the screens locally.

## Run locally

```sh
npm run dev
```

Open `http://localhost:4173`. The dashboard is the entry screen.

## Screens

Each screen is available at `/screens/<screen-name>.html`. The complete set is under [`public/screens/`](public/screens/), and the source visual system is in [`DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md).

Authentication, support forms, and other actions are UI previews. They validate and respond locally but do not connect to a backend or send data.
