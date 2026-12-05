# site

Eshan's personal site, built agent-first.
Agents are the primary readers: the site publishes `llms.txt`, `llms-full.txt`, and a Markdown version of every page, and will add JSON-LD describing its owner as a schema.org `Person`.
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

## Content

All content lives in `src/content/`, and nowhere else.
`src/content/profile.yaml` holds the profile, and each `src/content/projects/*.md` file holds one project.
`src/lib/content-schemas.ts` validates both, so bad content fails the build.
`src/lib/routes.ts` turns them into the one route table every page and generated file is built from.
A project renders only when its frontmatter sets `confirmed: true`.

Values written as `{{captain: ...}}` are placeholders.
Every build warns while any remain.
Once `profile.yaml` sets `launched: true`, a production build (`VERCEL_ENV=production`) fails while any remain.

## Agent files

The build writes the files agents read, all from the route table in `src/lib/route-table.ts`:

- a Markdown twin of every page at its URL plus `.md` (`/` and `/humans` share `/index.md`), each with YAML frontmatter and a link back to `llms.txt`;
- `llms.txt`, the site index for agents, and `llms-full.txt`, every twin in one file;
- `robots.txt`, which names AI agents with a `Content-Signal` line, and `sitemap.xml`.

Every HTML page links its twin and `llms.txt` in `<head>` through `src/components/DiscoveryLinks.astro`.
`vercel.json` sets the Markdown and plain text headers.
`npm run check:agent` checks the built site, and the Preview smoke workflow checks the headers of every successful Vercel deployment.

## Commands

| Command                  | What it does                                                  |
| ------------------------ | ------------------------------------------------------------- |
| `npm run dev`            | Start the local dev server.                                   |
| `npm run build`          | Build the static site into `dist/`.                           |
| `npm run preview`        | Serve the built site locally.                                 |
| `npm run lint`           | Run ESLint and the Prettier check.                            |
| `npm run format`         | Format every file with Prettier.                              |
| `npm run typecheck`      | Run `astro check` and `tsc --noEmit`.                         |
| `npm test`               | Run the Vitest suite.                                         |
| `npm run check:agent`    | Check the agent files in `dist/` (run after `npm run build`). |
| `npm run smoke -- <url>` | Check the headers a deployment serves.                        |

Pull requests run lint, typecheck, tests, the build, and `check:agent` in CI.
See `AGENTS.md` for the public content rule every change must follow.
