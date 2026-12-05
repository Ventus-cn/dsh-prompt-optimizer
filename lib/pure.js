/**
 * Pure, side-effect-free helpers shared by the Host half and the tests.
 *
 * Nothing here touches `ctx`, the network, or the filesystem, so the test suite
 * can exercise it without a running Harness.
 * @module @ventus-cn/dsh-prompt-optimizer/lib/pure
 */

export const DEFAULT_MAX_INPUT_CHARS = 6000
export const DEFAULT_MAX_OUTPUT_TOKENS = 1200
export const DEFAULT_TIMEOUT_MS = 90_000
export const DEFAULT_CLARIFY = true
export const DEFAULT_MAX_QUESTIONS = 3

/** Placeholder delimiters the model is told to keep verbatim. */
export const PLACEHOLDER_OPEN = '\u27e6'
export const PLACEHOLDER_CLOSE = '\u27e7'

/**
 * Read one positive integer option, falling back when absent or unusable.
 * @param value - candidate value.
 * @param fallback - value used when the candidate is not a positive number.
 * @param max - upper bound applied to an accepted value.
 * @returns the accepted integer.
 */
export function positiveInt(value, fallback, max) {
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback
  return Math.min(Math.floor(parsed), max)
}

/**
 * Strip the framing a model sometimes adds around the rewritten prompt.
 * @param text - raw model output.
 * @returns the prompt body alone.
 */
export function cleanOutput(text) {
  let out = String(text ?? '').trim()
  const fenced = /^```[a-zA-Z0-9_-]*[ \t]*\r?\n([\s\S]*?)\r?\n```$/.exec(out)
  if (fenced !== null && fenced[1] !== undefined) out = fenced[1].trim()
  out = out.replace(/^(?:优化后的提示词|优化后|改写后的提示词|提示词|prompt)\s*[:：]\s*/iu, '')
  return out.trim()
}

/**
 * Read the first JSON object a model emitted, ignoring any prose around it.
 * @param text - raw model output.
 * @returns the parsed value, or undefined when there is no usable object.
 */
export function extractJson(text) {
  const source = String(text ?? '')
  const start = source.indexOf('{')
  const end = source.lastIndexOf('}')
  if (start < 0 || end <= start) return undefined
  try {
    return JSON.parse(source.slice(start, end + 1))
  } catch {
    return undefined
  }
}

/**
 * Validate the model's clarification output into at most `max` questions.
 * Anything malformed is dropped rather than surfaced: a broken question set
 * must not block the optimization.
 * @param raw - the model's text.
 * @param max - upper bound on accepted questions.
 * @returns validated questions, possibly empty.
 */
export function parseQuestions(raw, max) {
  const limit = positiveInt(max, DEFAULT_MAX_QUESTIONS, 5)
  const parsed = extractJson(raw)
  const list = Array.isArray(parsed?.questions) ? parsed.questions : []
  const out = []
  const seen = new Set()
  for (const entry of list) {
    if (out.length >= limit) break
    if (entry === null || typeof entry !== 'object') continue
    const ask = typeof entry.ask === 'string' ? entry.ask.trim() : ''
    if (ask === '' || ask.length > 120) continue
    const rawOptions = Array.isArray(entry.options) ? entry.options : []
    const options = []
    for (const option of rawOptions) {
      if (options.length >= 4) break
      if (typeof option !== 'string') continue
      const text = option.trim()
      if (text === '' || text.length > 60) continue
      if (!options.includes(text)) options.push(text)
    }
    const base = typeof entry.id === 'string' && /^[a-zA-Z0-9_-]{1,32}$/.test(entry.id)
      ? entry.id
      : `q${out.length + 1}`
    const id = seen.has(base) ? `q${out.length + 1}` : base
    seen.add(id)
    out.push({
      id,
      ask,
      options,
      custom: entry.custom !== false,
      // Multi-select is the default: a requirement question usually has more
      // than one right answer. A mutually exclusive question opts out.
      multiple: entry.multiple !== false,
    })
  }
  return out
}

/**
 * Render the collected answers as the constraint block the rewrite reads.
 * Each row accepts either a finished `answer` string or the composer's
 * `picked` options plus free `text`; several picked options are joined so a
 * multi-select answer reads as one constraint line.
 * @param answers - a free-text string, or answer rows.
 * @returns the constraint block, possibly empty.
 */
export function formatAnswers(answers) {
  if (typeof answers === 'string') {
    const text = answers.trim()
    return text === '' ? '' : text
  }
  if (!Array.isArray(answers)) return ''
  const rows = []
  for (const entry of answers) {
    if (entry === null || typeof entry !== 'object') continue
    const picked = Array.isArray(entry.picked)
      ? entry.picked.filter(item => typeof item === 'string' && item.trim() !== '')
      : []
    const free = typeof entry.answer === 'string'
      ? entry.answer.trim()
      : (typeof entry.text === 'string' ? entry.text.trim() : '')
    const parts = [...picked]
    if (free !== '') parts.push(free)
    const answer = parts.join('、')
    if (answer === '') continue
    const ask = typeof entry.ask === 'string' ? entry.ask.trim() : ''
    rows.push(ask === '' ? `- ${answer}` : `- ${ask} → ${answer}`)
  }
  return rows.join('\n')
}

/**
 * Replace reference spans with stable placeholders, and keep what each one
 * stands for so the result can be restored afterwards.
 * @param text - the draft in clipboard-text coordinates.
 * @param refs - ordered `{ offset, length, text }` spans from the composer.
 * @returns the marked draft and the placeholder entries to restore.
 */
export function markReferences(text, refs) {
  const source = String(text ?? '')
  const spans = []
  if (Array.isArray(refs)) {
    for (const ref of refs) {
      if (ref === null || typeof ref !== 'object') continue
      const offset = Number(ref.offset)
      const length = Number(ref.length)
      const value = typeof ref.text === 'string' ? ref.text : ''
      if (!Number.isInteger(offset) || !Number.isInteger(length) || length <= 0) continue
      if (offset < 0 || offset + length > source.length) continue
      if (value.trim() === '') continue
      spans.push({ offset, length, value })
    }
  }
  spans.sort((left, right) => left.offset - right.offset)
  const kept = []
  let cursor = 0
  for (const span of spans) {
    if (span.offset < cursor) continue
    kept.push(span)
    cursor = span.offset + span.length
  }
  if (kept.length === 0) return { text: source, entries: [] }
  let marked = ''
  const entries = []
  cursor = 0
  for (const span of kept) {
    marked += source.slice(cursor, span.offset)
    const token = `${PLACEHOLDER_OPEN}${entries.length + 1}${PLACEHOLDER_CLOSE}`
    entries.push({ token, value: span.value })
    marked += token
    cursor = span.offset + span.length
  }
  marked += source.slice(cursor)
  return { text: marked, entries }
}

/**
 * Put each reference back where its placeholder ended up. A placeholder the
 * model dropped is appended at the end rather than silently lost, and reported.
 * @param text - the rewritten prompt.
 * @param entries - placeholder entries from {@link markReferences}.
 * @returns the restored prompt and the references that had to be appended.
 */
export function restoreReferences(text, entries) {
  let out = String(text ?? '')
  const missing = []
  for (const entry of entries ?? []) {
    if (!out.includes(entry.token)) {
      missing.push(entry.value)
      continue
    }
    out = out.split(entry.token).join(entry.value)
  }
  if (missing.length > 0) out = `${out}\n\n${missing.join(' ')}`
  return { text: out, missing }
}

/**
 * Validate and detach the row's configuration; unknown keys are ignored.
 * @param config - raw row configuration.
 * @returns resolved settings.
 */
export function resolveSettings(config) {
  const source = config !== null && typeof config === 'object' ? config : {}
  const text = key => (typeof source[key] === 'string' && source[key] !== '' ? source[key] : undefined)
  return {
    maxInputChars: positiveInt(source.maxInputChars, DEFAULT_MAX_INPUT_CHARS, 200_000),
    maxOutputTokens: positiveInt(source.maxOutputTokens, DEFAULT_MAX_OUTPUT_TOKENS, 8192),
    timeoutMs: positiveInt(source.timeoutMs, DEFAULT_TIMEOUT_MS, 600_000),
    maxQuestions: positiveInt(source.maxQuestions, DEFAULT_MAX_QUESTIONS, 5),
    clarify: typeof source.clarify === 'boolean' ? source.clarify : DEFAULT_CLARIFY,
    provider: text('provider'),
    model: text('provider') === undefined ? undefined : text('model'),
    fallbackProvider: text('fallbackProvider'),
    fallbackModel: text('fallbackProvider') === undefined ? undefined : text('fallbackModel'),
  }
}