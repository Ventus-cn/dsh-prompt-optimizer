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
| **Ask first, then rewrite** | The model asks up to three high-value questions (scope, output shape, acceptance); you pick several options or type answers, and the rewrite follows. A clear draft gets no questions. |
| **Before / after review** | The result never overwrites the draft: a panel shows both sides with line-level differences, and only **Apply** writes it. |
| **One-click rewrite** | Turns the draft into a goal / constraints / requirements / output / acceptance structure. |
| **Undo** | After applying, ↶ restores the previous text until you edit again. |
| **Cancel by second click** | Clicking again aborts the request instead of queueing another. |
| **Automatic model fallback** | Uses the session's selected model first; on failure it retries with the official DeepSeek account model. |
| **`@` references survive** | References become placeholders for the model and are restored afterwards, so their content is never lost. |
| **Settings panel** | The gear next to ✦ edits the character limit, output tokens, timeout, whether to ask first, and provider/model, saved through the profile's config editor. |
| **Expandable errors** | **Details** opens the full reason instead of hiding it in a tooltip. |
| **Agent tool** | `optimize_prompt` accepts `clarify` (return questions) and `answers` (rewrite with them). |
| **Bilingual UI** | Chinese and English, following the interface language. |
| **Theme + keyboard accessible** | Uses DSH theme tokens, `aria-*` states, Escape closes panels, focus rings, and `prefers-reduced-motion`. |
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
| `clarify` | boolean | `true` | Ask questions before rewriting. `false` restores one-click rewriting. |
| `maxQuestions` | positive int | `3` | Maximum questions asked (max 5). |
| `maxInputChars` | positive int | `6000` | Draft character cap (max 200000). |
| `maxOutputTokens` | positive int | `1200` | Per-request output token cap (max 8192). |
| `timeoutMs` | positive int | `90000` | Deadline **per phase** (questions, rewrite), fallback included (max 600000). |
| `provider` | string | session model | Force the rewrite provider. **Must be paired with `model`.** |
| `model` | string | session model | Force the rewrite model. |
| `fallbackProvider` | string | official account | Provider used when the primary route fails. |
| `fallbackModel` | string | first model of that provider | Model used for the fallback. |

Every key is also editable in the UI: press the gear next to ✦. Saving writes the row's profile configuration and reloads the plugin.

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
2. Press ✦ — “Reading the draft…” while the model decides what to ask.
3. If it has questions, a panel opens: pick **several** options (marked multi-select) or type your own; mutually exclusive questions stay single-choice. Leave a question empty to skip it, or choose **Skip and rewrite**.
4. A **before / after** panel shows the result with line-level changes highlighted.
5. **Apply** writes it into the composer; **Close** leaves the draft untouched.
6. ↶ restores the previous text, until you edit again.
7. Press ✦ again while it runs to cancel.

| State | Meaning | Action |
| --- | --- | --- |
| ✦ | Idle | Click to rewrite |
| Spinner + “Reading the draft…” | Asking questions | Click again to cancel |
| Question panel | Needs your input | Answer and continue, or skip |
| Spinner + “Optimizing prompt…” | Rewriting | Click again to cancel |
| Before / after panel | Waiting for review | Apply, or close |
| ✦ + ↶ + green text | Applied | Click ↶ to restore |
| Red text + Details | Failed | **Details** shows the full reason |

The button is disabled only while the draft is empty or a message is being sent.

### Agent tool `optimize_prompt`

| Parameter | Type | Required | Meaning |
| --- | --- | --- | --- |
| `text` | string | yes | The draft, verbatim. |
| `session_id` | string | no | Session whose model should rewrite it. |
| `clarify` | boolean | no | Return the questions worth asking instead of the rewrite. Ask them, then call again with `answers`. |
| `answers` | string | no | Extra constraints confirmed by the user. |

The tool returns the rewritten prompt text, or the questions when `clarify` is set.

## How it works

```mermaid
flowchart LR
  A[Draft] -->|click ✦| B[Client composer entry]
  B -->|① clarify| C[Host route]
  C --> D{Primary route}
  D -->|session model| E[LLM]
  E -->|failure| F{Fallback route}
  F -->|official DeepSeek account| E
  C -->|questions| B
  B -->|② answers| H[Question panel]
  H -->|③ rewrite| C
  C -->|text, references restored| B
  B -->|before/after panel → apply| A
  G[Agent tool optimize_prompt] --> C
```

`index.js` is the Host half (two-phase flow, routing, model call, reference placeholders, output cleanup, tool + two routes). `lib/pure.js` holds the side-effect-free helpers the tests cover. `client.js` is the Client half (composer widget, question panel, diff view, error details, settings). Both callers share one implementation.

## Privacy

- The **draft is sent to the model provider** you selected — that is the feature itself.
- The plugin writes nothing to disk: no history, no logs, no cache.
- It never reads credentials; model calls go through DSH's LLM service.
- No third-party network requests.
- This repository contains **no API keys**; `scripts/check.mjs` scans for common key patterns.
- Disabling the plugin removes the button and the tool with no other side effects.
- Each optimization costs **two** model requests (questions + rewrite), up to four when fallback runs; set `clarify: false` for one.

## Development

```bash
npm test        # 16 unit tests: pure helpers, tool and route registration
npm run check   # manifest, syntax, locale, detail document, icon, secrets
```

- No build step; restart DSH after JS changes.
- The detail document must stay a single image line (DSH convention).
- Node.js ≥ 20.
- Edit sources with an editor: this machine's PowerShell round-trips text through the local code page and mangles non-ASCII strings.

## License

[MIT](LICENSE) © 2026 Ventus-cn

Personal project; not affiliated with DeepSeek.