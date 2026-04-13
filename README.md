# Muzzle Flash

A small first-person shooter that runs in the browser, built with [Three.js](https://threejs.org/) and [Vite](https://vite.dev/).

## Requirements

- [Node.js](https://nodejs.org/) (current LTS is recommended)
- npm (bundled with Node)

## Setup

Install dependencies from the lockfile:

```bash
npm ci
```

If you prefer Make:

```bash
make install
```

## Run the game (development)

Starts the Vite dev server with hot reload. Open the URL shown in the terminal (usually `http://localhost:5173`).

```bash
npm run dev
```

Or:

```bash
make run
```

Click the start screen or press **Space** to enable pointer lock, then use **WASD** to move, the mouse to look, **Shift** to jump, and **Space** or **left click** to shoot. Clear all targets or press **R** after a round ends to play again.

## Test

Run the unit test suite once:

```bash
npm run test
```

Or:

```bash
make test
```

Watch mode (re-runs tests on file changes):

```bash
npm run test:watch
```

## Build

Produce an optimized production bundle in `dist/`:

```bash
npm run build
```

Or:

```bash
make build
```

Preview the production build locally:

```bash
npm run preview
```

## Lint

```bash
npm run lint
```

Or `make lint`.

## Makefile summary

| Command        | Description |
| -------------- | ------------------------ |
| `make help`    | List available targets   |
| `make install` | `npm ci`                 |
| `make lint`    | ESLint                   |
| `make test`    | Vitest (single run)      |
| `make build`   | Vite production build    |
| `make run`     | Vite dev server          |
