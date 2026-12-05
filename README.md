# site

Eshan's personal site, built agent-first.
Agents are the primary readers: the site will publish `llms.txt`, `llms-full.txt`, a Markdown version of every page, and JSON-LD describing its owner as a schema.org `Person`.
Humans get a playful, distinctive view on top of the same content.

`/humans`, every `/projects/<slug>` page, and the 404 are the human view: plain black serif text on white in one column, with no JavaScript.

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

## Commands

| Command                 | What it does                                          |
| ----------------------- | ----------------------------------------------------- |
| `npm run dev`           | Start the local dev server.                           |
| `npm run build`         | Build the static site into `dist/`.                   |
| `npm run preview`       | Serve the built site locally.                         |
| `npm run lint`          | Run ESLint and the Prettier check.                    |
| `npm run format`        | Format every file with Prettier.                      |
| `npm run typecheck`     | Run `astro check` and `tsc --noEmit`.                 |
| `npm test`              | Run the Vitest suite.                                 |
| `npm run build:fixture` | Build the test fixture site in `tests/fixtures/site`. |
| `npm run check:a11y`    | Run Playwright and axe-core on the built pages.       |
| `npm run check:perf`    | Run Lighthouse CI with the human-page budget.         |

Run `npm run build` before either check: they serve `dist/` the way Vercel does, next to the built fixture, whose content has a confirmed project page.
`npx playwright install chromium` installs the browser both checks use.

Pull requests run lint, typecheck, tests, the build, and both checks in CI.
See `AGENTS.md` for the public content rule every change must follow.
