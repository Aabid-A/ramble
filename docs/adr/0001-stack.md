# Stack: TypeScript and Next.js, run locally on the Mac

Status: accepted

Ramble is a TypeScript and Next.js app that runs on the owner's Mac. One command starts it and the owner opens it on localhost. There is no hosting and no domain.

Why, from the owner's brief (issue #8):
- It talks to the owner's GitHub repos through their own `gh` login, so it works with any repo that login can reach. A hosted copy would need those credentials stored somewhere else.
- It should be cheap to run: transcription (whisper.cpp) and speech stay on the laptop where possible. That needs local binaries, which a hosted app can't reach.
- The microphone, the `gh` CLI and the local speech tools are all on the laptop, so the app lives there too.

Considered: a hosted web app (rejected: credentials, local binaries, cost) and a native or Electron app (not chosen: Next.js gives one TypeScript codebase for UI and server code, with no packaging step).

Consequences: server code may shell out to `gh` and local binaries. Moving to hosting later would mean redoing how credentials and transcription work, so it needs a new ADR.

This does not settle product questions still open in `PRODUCT.md` and issue #8: the speech engine, the model and how a repo is chosen.
