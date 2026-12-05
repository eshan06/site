---
title: Bali
summary: One tap locks a student's apps until the bell.
year: 2026
repo: https://github.com/eshan06/bali
live: https://getbali.app
tags: [typescript, swift, kotlin, next.js, postgres]
confirmed: true
---

Bali is a classroom focus app: a student taps a block, and the phone locks into focus until the bell.
It has a Fastify API on Postgres, a Next.js portal where the teacher watches the class live over server-sent events, and iPhone and Android apps that read the same contract fixtures as the TypeScript server.
A self-checking demo runs the whole classroom flow over the real HTTP API, and a k6 load harness drives a whole school at the bell.
