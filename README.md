# site

Eshan's personal site, built agent-first.
Agents are the primary readers: the site will publish `llms.txt`, `llms-full.txt`, a Markdown version of every page, and JSON-LD describing its owner as a schema.org `Person`.
Humans get a playful, distinctive view on top of the same content.

It is a static [Astro](https://astro.build) site deployed on [Vercel](https://vercel.com).

## Run it

You need Node.js 22.23.4 or newer.
CI uses Node 24 from `.nvmrc`.
The Vercel project is set to Node 24.x in its project settings.

```sh
npm ci
npm run dev
```

Then open http://localhost:4321.

## Commands

| Command             | What it does                          |
| ------------------- | ------------------------------------- |
| `npm run dev`       | Start the local dev server.           |
| `npm run build`     | Build the static site into `dist/`.   |
| `npm run preview`   | Serve the built site locally.         |
| `npm run lint`      | Run ESLint and the Prettier check.    |
| `npm run format`    | Format every file with Prettier.      |
| `npm run typecheck` | Run `astro check` and `tsc --noEmit`. |
| `npm test`          | Run the Vitest suite.                 |

Pull requests run lint, typecheck, tests, and the build in CI.
See `AGENTS.md` for the public content rule every change must follow.
