---
title: Bali
summary: One tap locks a student's apps until the bell.
order: 1
role: Co-founder & CTO
year: 2026
repo: https://github.com/eshan06/bali
live: https://getbali.app
tags: [Swift, SwiftUI, UIKit, CoreNFC, GRDB, TypeScript]
confirmed: true
---

- Built Bali's iOS app end to end in Swift and SwiftUI, partnering with 10+ Vanderbilt classrooms.
- Wrote NFC tap-in with CoreNFC and async/await, so one tap on a classroom tag turns blocking on.
- Blocked distracting apps via Apple's Screen Time APIs in 2 app extensions, letting calls and texts through.
- Built a sync engine that records each tap in a local SQLite outbox (GRDB) and syncs it to the backend.
- Split the app into 2 Swift packages covered by 650+ Swift Testing tests, gated in CI on every pull request.
