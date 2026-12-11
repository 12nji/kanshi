# 看见 LENS

[![Made with pollinations.ai](https://raw.githubusercontent.com/pollinations/pollinations/main/packages/ui/src/brand/badge-made-with.svg)](https://pollinations.ai/?ref=badge)

![screenshot](docs/screenshot.png)

Point your camera at anything and it tells you what you're looking at — in plain language, spoken out loud.

Built for the [Pollinations](https://pollinations.ai) quest **#20023 — "Point your camera, understand what you see"**.

- **Frontend only.** No server, no database. Your photos never leave your phone except to go straight to the model you chose.
- **Bring your own Pollen (BYOP).** You pay for your own usage with your own Pollinations balance. No shared key, no proxy.
- **Mobile first.** One big button. Aim, tap, listen.

## What it does

| Mode | What you get |
| --- | --- |
| **这是什么** | What it is, when you would use it, one caveat worth knowing |
| **为什么是这样** | The mechanism — why it looks or works that way |
| **教我英语** | The object in English, a natural example sentence, a quick pronunciation hint |

Every answer is strict JSON rendered into a fixed card (title, lead, 3 details, tip), so the layout never jumps. A 听她说 button reads it aloud with TTS.

## BYOP flow

1. The page embeds <polli-connect> from @pollinations/ui. Clicking 连接账号 runs Pollinations account flow; the API key is exposed on the element and kept in sessionStorage only.
2. Visitors are never asked to paste a key — sign-in is the only path in the UI. (For local development only, ?key=sk_... can seed storage.)
3. Every request goes **directly** from the browser to https://gen.pollinations.ai/v1/chat/completions with that key. Nothing is relayed through a third party.
4. Vision uses any text model that accepts images — default tencent/hy4-flash (cheapest); also openai/gpt-6-luna, openai/gpt-5.4-nano, x-ai/grok-4.7, deepseek/deepseek-v4.1-flash.

Pollinations returns Access-Control-Allow-Origin: *, so this works as a pure static site.

## Run locally

```bash
node serve.mjs     # http://127.0.0.1:8788
```

Query flags: ?stub=1 (no network, canned answer), ?demo=1 (synthetic photo, runs the real request path), ?key=sk_... (seed a key).

## Deploy

Any static host: GitHub Pages, Netlify, Cloudflare Pages. No build step — index.html, styles.css, app.js are the whole app.

## Privacy

Photos are resized in-browser (max 1280 px, JPEG q0.82) and posted only to the Pollinations endpoint you selected. History (thumbnails + answers) lives in localStorage and clears in one tap.

## License

MIT
