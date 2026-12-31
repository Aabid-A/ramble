# Ramble

Talk to my GitHub repos and code factory by voice from my laptop.

A local web app in TypeScript (Next.js), run on a Mac and opened on localhost.
It is built by the code factory: work goes through issues and reviewed PRs.
See `PRODUCT.md`, `ARCHITECTURE.md` and `AGENTS.md`.

## Run it

Needs Node 22 (`.nvmrc`; run `nvm use` if you use nvm).

```sh
npm install
npm run dev
```

Then open http://localhost:3000.

Ramble acts with your `gh` login, so `npm run dev` and `npm run start` listen on
this Mac only, and `/api/*` answers only a loopback `Host` (`localhost`,
`127.0.0.1`, `[::1]`), refuses anything a browser marks as coming from another
website, and takes changes only from its own page. Passing
`-- -H 0.0.0.0` serves the pages to your network, but not the API to browsers
there; other clients can fake the `Host`, so only do it on a network you trust.

Transcription runs on the Mac with whisper.cpp. Set it up once:

```sh
brew install whisper-cpp
mkdir -p ~/.ramble/models && curl -L -o ~/.ramble/models/ggml-large-v3-turbo-q5_0.bin https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin
```

`ffmpeg` must be installed too (`brew install ffmpeg`).

## Check a change

```sh
scripts/check.sh          # everything: install, format, lint, typecheck, unit tests, build, UI checks
scripts/check.sh --quick  # format, lint, typecheck and only the affected unit tests
```

The UI checks drive a real browser. Install it once with `npx playwright install chromium`.
