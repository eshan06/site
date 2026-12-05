---
title: Shipyard
summary: A preview environments manager for full-stack teams.
year: 2026
repo: https://github.com/eshan06/shipyard
live: https://shipyard-web-eight.vercel.app
tags: [typescript, go, python, next.js, docker]
confirmed: true
---

Every pull request gets a temporary, live version of the app: the deployed branch, a seeded database, backend services, and protected secrets, torn down automatically when it is no longer needed.
It is a polyglot monorepo: a TypeScript core with a Next.js dashboard, a Go CLI on the same REST and server-sent events API, and a Python service that posts an advisory LLM code review on every pull request.
It has more than 240 tests across the three languages.
