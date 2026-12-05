---
title: Proofline
summary: An AI customer-support copilot that cites its sources and lets a human approve every send.
year: 2026
repo: https://github.com/eshan06/proofline
live: https://proofline-rho.vercel.app/demo
tags: [typescript, next.js, postgres, pgvector, rag]
confirmed: true
---

Proofline brings website chat, email, and Slack into one inbox.
Its AI drafts replies grounded in the customer's own knowledge base, with citations and a confidence score on every draft, and a human approves, edits, or escalates every send.
With no grounded source, it writes no draft: it never silently guesses.
The live demo needs no signup and runs on an in-memory sandbox; with Postgres it runs real retrieval over pgvector.
