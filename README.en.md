# Prompt polish

> A DeepSeek Harness (DSH) plugin that rewrites a rough composer draft into a structured, executable prompt in one click. It only edits your draft — it never sends the message for you.

[中文](README.md) · [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

![A rough draft becoming a structured prompt after pressing the optimize button](docs/preview.svg)

---

## Why

Drafts are usually written like this:

```text
take a look at the login endpoint, add some tests, dont touch the db
```

A model will understand it, then improvise: no acceptance criteria, no scope limits, no output format. The plugin rewrites the same words into a prompt with task, constraints, requirements, output shape and acceptance criteria — before you hit send.

## Features

| Capability | What it does |
| --- | --- |
| **One-click rewrite** | The ✦ button left of the composer turns the draft into a goal / constraints / requirements / output / acceptance structure. |
| **In-place replace + undo** | The result lands in the composer and an ↶ restore button appears; the previous text stays recoverable until you edit again. |
| **Never steals your typing** | If you keep typing while a rewrite runs, the result is held and applied only when you press ✓. |
| **Cancel by second click** | Clicking again aborts the request instead of queueing another. |
| **Automatic model fallback** | Uses the session's selected model first; on failure it retries once with the official DeepSeek account model. |
| **`@` reference guard** | Disabled while the draft holds `@` references, because rewriting would drop them. |
| **Agent tool** | Registers `optimize_prompt` so the agent can polish a prompt for another model. |
| **Bilingual UI** | Chinese and English, following the interface language. |
| **Theme + keyboard accessible** | Uses DSH theme tokens, `aria-*` states, focus rings, and respects `prefers-reduced-motion`. |
| **No build, no deps** | Plain ESM. Install and use. |

## Install

**Requirements:** DSH desktop (web UI), at least one configured model, and an open session.

### Recommended: one command

The plugin is published to npm as **`@ventus-cn/dsh-prompt-optimizer`**.

1. Open **Plugins**.
2. **Add plugin**, enter `@ventus-cn/dsh-prompt-optimizer`, press Enter.
3. Confirm **Prompt polish** appears and is enabled.
4. **Start a new session** — the ✦ button appears left of the composer.

Or ask the agent: *“Install the DSH plugin `@ventus-cn/dsh-prompt-optimizer`.”*

Or from a shell with `dsh` and `pnpm` on PATH:

```bash
dsh plugin add @ventus-cn/dsh-prompt-optimizer
```

### From Git (track main)

```bash
dsh plugin add github:Ventus-cn/dsh-prompt-optimizer
```

### From a local directory (developers)

**Add plugin** → **local directory** → select the repository root. The directory is linked into the profile, so editing the repo and restarting DSH is enough to pick up changes.

### Advanced: manual link

Add the package to `%USERPROFILE%\.dsh\profiles\desktop\package.json`:

```json
{
  "dependencies": { "@ventus-cn/dsh-prompt-optimizer": "^1.0.0" },
  "dsh": { "profile": { "bundles": ["@ventus-cn/dsh-prompt-optimizer"] } }
}
```

Use `"link:D:/path/to/dsh-prompt-optimizer"` instead to follow a local checkout. Then run `pnpm install` in the profile and fully restart DSH.

## Configuration

All keys are optional:

| Key | Type | Default | Meaning |
| --- | --- | --- | --- |
| `maxInputChars` | positive int | `6000` | Draft character cap (max 200000). |
| `maxOutputTokens` | positive int | `1200` | Result token cap (max 8192). |
| `timeoutMs` | positive int | `90000` | Deadline for the whole operation, fallback included (max 600000). |
| `provider` | string | session model | Force the rewrite provider. **Must be paired with `model`.** |
| `model` | string | session model | Force the rewrite model. |
| `fallbackProvider` | string | official account | Provider used when the primary route fails. |
| `fallbackModel` | string | first model of that provider | Model used for the fallback. |

```yaml
- insert:
    - id: prompt-optimizer
      name: '@ventus-cn/dsh-prompt-optimizer'
      config:
        maxInputChars: 12000
        maxOutputTokens: 2000
        provider: deepseek-account
        model: deepseek-chat
```

A patch row with a matching `id` replaces the **entire** `config`, so restate every key you want to keep.

## Usage

1. Write a draft in the composer.
2. Press ✦ — it spins and shows “Optimizing prompt…”.
3. The draft is replaced; ↶ and “Optimized. Undo is available.” appear.
4. Press ↶ to restore, or keep typing (which ends the undo window).
5. Press ✦ again while it runs to cancel.

| State | Meaning | Action |
| --- | --- | --- |
| ✦ | Idle | Click to rewrite |
| Spinner | Running | Click again to cancel |
| ✦ + ↶ + green text | Draft replaced | Click ↶ to restore |
| ✦ + ✓ + green text | You edited during the run; result held | Click ✓ to apply |
| Red text | Failed | Hover for the detail; auto-dismisses after 12s |

The button is disabled while the draft is empty, contains `@` references, or a message is being sent.

### Agent tool `optimize_prompt`

| Parameter | Type | Required | Meaning |
| --- | --- | --- | --- |
| `text` | string | yes | The draft, verbatim. |
| `session_id` | string | no | Session whose model should rewrite it. |

The tool returns only the rewritten prompt text.

## How it works

```mermaid
flowchart LR
  A[Draft] -->|click ✦| B[Client composer entry]
  B -->|POST /api/prompt-optimizer/optimize| C[Host route]
  C --> D{Primary route}
  D -->|session model| E[LLM]
  E -->|failure| F{Fallback route}
  F -->|official DeepSeek account| E
  C -->|rewritten text| B
  B -->|replace or hold| A
  G[Agent tool optimize_prompt] --> C
```

`index.js` is the Host half (config, routing, model call, output cleanup, tool + API route). `client.js` is the Client half (composer widget, undo/hold/cancel, localized copy). Both callers share one implementation.

## Privacy

- The **draft is sent to the model provider** you selected — that is the feature itself.
- The plugin writes nothing to disk: no history, no logs, no cache.
- It never reads credentials; model calls go through DSH's LLM service.
- No third-party network requests.
- This repository contains **no API keys**; `scripts/check.mjs` scans for common key patterns.
- Disabling the plugin removes the button and the tool with no other side effects.
- Each click costs **one** extra model request (two when the fallback runs).

## Development

```bash
npm run check
```

Checks JS syntax, manifest consistency, locale metadata, the single-image detail document, icon size, and secret patterns.

- No build step; restart DSH after JS changes.
- The detail document must stay a single image line (DSH convention).
- Node.js ≥ 20.

## License

[MIT](LICENSE) © 2026 Ventus-cn

Personal project; not affiliated with DeepSeek.