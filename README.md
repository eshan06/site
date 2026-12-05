# site

Eshan's personal site, built agent-first.
Agents are the primary readers: the site publishes `llms.txt`, `llms-full.txt`, a Markdown version of every page, and JSON-LD describing its owner as a schema.org `Person`.
Humans get a playful, distinctive view on top of the same content.

`/` is the agent view: `# Eshan Shah`, "made for agents", and the files agents read (`/llms.txt`, `/llms-full.txt`, `/index.md`, `/sitemap.xml`, `/robots.txt`) as plain text, not links, on deep blue.
Behind the text, the render engine in `src/engine/` draws a live torus knot in text characters, pulsing and swirling into the next knot on its own beat; it holds still under reduced motion and while paused, and stops while the tab is hidden.
Without JavaScript the pause toggle hides and a still frame of the knot, rastered at build time, stands in for the render.
`/humans`, every `/projects/<slug>` page, and the 404 are the human view: plain black serif text on white in one column, with no JavaScript.

It is a static [Astro](https://astro.build) site deployed on [Vercel](https://vercel.com), with one Vercel Function, `/agent`.
It lives at https://www.eshanshah.dev, and `eshanshah.dev` redirects there.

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
`src/content/profile.yaml` holds the profile, `src/content/experience.yaml` holds the work experience (one entry per role), and each `src/content/projects/*.md` file holds one project.
`src/lib/content-schemas.ts` validates all three, so bad content fails the build.
The work experience shows on `/humans` and in the Markdown twin of `/` (so in `llms-full.txt`), and `llms.txt` lists each role.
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

Every absolute URL the build writes (in the twins, the llms files, the JSON-LD, `sitemap.xml`, and `robots.txt`) starts with the production origin, `SITE` in `src/lib/site-url.ts`, in every build, so previews and local builds link to production too.
`middleware.ts` repeats that origin for its canonical links, because it cannot import other files, and a test keeps the two equal.

Every HTML page links its twin and `llms.txt` in `<head>` through `src/components/DiscoveryLinks.astro`.
Every HTML page also links the site icon, the cyan `#` of the agent view on its navy sky, through `src/components/SiteIcons.astro`.
`public/favicon.svg` is the icon's source, and `npm run icons` renders the PNG fallbacks (`favicon-32.png` and the 180 px `apple-touch-icon.png`) from it.

Every HTML page also embeds one schema.org JSON-LD graph through `src/components/JsonLd.astro`, built by `src/lib/json-ld.ts` and typed with `schema-dts`.
The graph always holds the owner as a `Person` (`/#person`) and the site as a `WebSite` they wrote (`/#website`).
`/` and `/humans` add a `ProfilePage` and the project list, and each project page adds a `WebPage` and a `SoftwareSourceCode` (`/projects/<slug>#project`).
The graph never carries an `email`, `telephone`, or `address` key.

`POST /agent`, listed in `llms.txt`, takes one command (`whoami`, `ls projects`, `open <slug>`, `cat llms.txt`, `human`, `help`) of at most 200 bytes and answers in Markdown from answers built at build time from the route table, so they match the twins.
It never echoes input and returns 404, 405, 413, and 429 in Markdown; `GET /agent` lists the commands.
The code is in `src/pages/agent.ts` and `src/lib/agent-endpoint.ts`.
The 429 comes from a Vercel WAF rate-limit rule with the id `agent`, and the endpoint serves normally while the project has no such rule.

`vercel.json` sets the Markdown and plain text headers.
A request to a page URL that prefers Markdown in its `Accept` header gets the page's twin instead, through the Vercel Routing Middleware in `middleware.ts`.
The twin comes with `Vary: Accept` and a `Link` to the page as its canonical URL, while `text/html` or `text/markdown;q=0` still gets HTML.
The middleware never runs on a path with a dot, so twins, text files, and assets are served as they are.
`npm run check:agent` checks the built site, and the Preview smoke workflow checks the headers, the negotiation, and the site icons of every successful Vercel deployment.

## Commands

| Command                  | What it does                                                     |
| ------------------------ | ---------------------------------------------------------------- |
| `npm run dev`            | Start the local dev server.                                      |
| `npm run build`          | Build the static site into `dist/`.                              |
| `npm run preview`        | Serve the built site locally.                                    |
| `npm run lint`           | Run ESLint and the Prettier check.                               |
| `npm run format`         | Format every file with Prettier.                                 |
| `npm run typecheck`      | Run `astro check` and `tsc --noEmit`.                            |
| `npm test`               | Run the Vitest suite.                                            |
| `npm run check:public`   | Scan the content and the built site for the public content rule. |
| `npm run build:fixture`  | Build the test fixture site in `tests/fixtures/site`.            |
| `npm run check:agent`    | Check the agent files and JSON-LD in `dist/`.                    |
| `npm run check:a11y`     | Run Playwright and axe-core on the built pages.                  |
| `npm run check:perf`     | Run Lighthouse CI with the `/` and human-page budgets.           |
| `npm run smoke -- <url>` | Check the headers, negotiation, and icons a deployment serves.   |
| `npm run icons`          | Render the PNG site icons from `public/favicon.svg`.             |

Run `npm run build` before `check:public`, `check:agent`, `check:a11y`, or `check:perf`.
The last two serve `dist/` the way Vercel does, next to the built fixture, whose content has a confirmed project page.
They bind free ports and write to their own temporary output directories, so two runs can overlap.
`npx playwright install chromium` installs the browser they use.

Pull requests run lint, typecheck, tests, the build, `npm run check:public`, `npm run check:agent`, `npm run check:a11y`, and `npm run check:perf` in CI.
See `AGENTS.md` for the public content rule every change must follow.

## Public content guard

`npm run check:public` scans `src/content/` and the built `dist/`, so run it after `npm run build`.
It fails on a link to any `github.com/eshan06/<repo>` that is not the repository of a project with `confirmed: true`, on an email address or phone number, and on any name in `scripts/public-denylist.json`.
The denylist holds only SHA-256 hashes, so the names it bans never appear in this repository.
A name matches however it is cased, spaced, or hyphenated.
A name can have at most four words, and `--hash` refuses a longer one.
To ban a name, add the hash that `node scripts/check-public.ts --hash '<name>'` prints.
