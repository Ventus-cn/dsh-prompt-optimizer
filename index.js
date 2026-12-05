/**
 * Host half of the prompt optimizer.
 *
 * One capability — turn a rough composer draft into an executable prompt — with
 * three callers: the composer button (through authenticated `/api` routes), the
 * `optimize_prompt` tool (through the tool registry), and the settings form that
 * writes this row's configuration.
 *
 * The composer asks a model for a few high-value questions first, then rewrites
 * with the answers. The tool can run either phase on the agent's behalf.
 * @module @ventus-cn/dsh-prompt-optimizer
 */

import {
  PLACEHOLDER_CLOSE,
  PLACEHOLDER_OPEN,
  cleanOutput,
  formatAnswers,
  markReferences,
  parseQuestions,
  resolveSettings,
  restoreReferences,
} from './lib/pure.js'

export const inject = ['tools']

/** Exact POST routes inside the shared `/api` channel, and their endpoint names. */
const OPTIMIZE_PATH = '/api/prompt-optimizer/optimize'
const OPTIMIZE_ENDPOINT = 'prompt-optimizer/optimize'
const CONFIG_PATH = '/api/prompt-optimizer/config'
const CONFIG_ENDPOINT = 'prompt-optimizer/config'

const REWRITE_RULES = [
  '你是提示词工程师。用户会给你一段随手写的口语草稿，你要把它改写成一条结构清晰、AI 可以直接执行的高质量提示词。',
  '',
  '规则：',
  '1. 完整保留用户的真实意图、约束、专有名词、文件路径、命令、代码和数字；不得臆造用户没有提出的需求、事实或数据。',
  '2. 补全让任务可执行所必需的结构：任务目标、背景与已知条件、具体要求与约束、期望的输出形式与验收标准。草稿里缺失的信息写成“待确认”，不要编造。',
  '3. 用 Markdown 组织（小标题 + 要点），标题不超过 4 个，正文控制在 400 字以内；不要堆砌客套话、形容词和重复句。',
  '4. 用户用什么语言写，就用什么语言输出；专有名词、代码、路径保持原样。',
  '5. 只输出改写后的提示词正文：不要解释你的改动，不要加代码块围栏，不要以“优化后的提示词：”这类标签开头。',
  '6. 如果草稿本身已经结构清晰，只做必要的精简与补全，不要为了改而改。',
  '7. 把“帮我”“我想”这类第一人称请求改写成对执行方的直接指令；正文里不要出现“用户”这种第三人称说法。',
  `8. 草稿里形如 ${PLACEHOLDER_OPEN}1${PLACEHOLDER_CLOSE}、${PLACEHOLDER_OPEN}2${PLACEHOLDER_CLOSE} 的编号是引用占位符，它们代表一个文件、文件夹或会话引用。必须把它们原样保留在输出中，位置合理、数量不变，不得改写、翻译、合并或删除。`,
  '9. 如果用户补充了额外要求（<answers> 里），把它们当作必须遵守的约束，优先级高于你的默认补全习惯。',
].join('\n')

const CLARIFY_RULES = [
  '你是提示词工程师的助手。用户写了一段草稿，准备交给另一个 AI 执行；你要判断为了让最终提示词更具体、更可执行，哪些信息必须由用户先决定。',
  '',
  '原则：',
  '1. 只问真正会改变结果的问题，最多 3 个；草稿里已经说清楚的内容不要重复问。',
  '2. 优先问：范围与边界（做多少）、输出形态（要什么格式/篇幅）、验收标准、优先级取舍。',
  '3. 每个问题都要给出 2-4 个具体选项，选项要让用户一眼能选；同时允许用户自己填写。',
  '4. 除非选项互斥（例如「只改一个文件 / 整条调用链」只能选一个），否则设为多选，让用户能同时选多个要求；多选时把 multiple 留空或写 true，互斥时写 false。',
  '5. 如果草稿已经足够明确，返回空数组 —— 不要为了提问而提问。',
  '',
  '只输出 JSON，不要代码块围栏，不要任何解释：',
  '{"questions":[{"id":"scope","ask":"这次改动的范围？","options":["只改这一个文件","整条调用链"],"custom":true,"multiple":false}]}',
  '',
  '约束：ask 不超过 40 个字；options 最多 4 个、每个不超过 20 个字；custom 为 true 表示允许用户自己填写；multiple 为 false 表示单选，缺省为多选。',
].join('\n')

/** One success or failure value shared by every caller. */
function ok(value) {
  return { ok: true, value }
}

function fail(code, message, details) {
  return { ok: false, error: { code, message, details: details ?? {} } }
}

/** Combine the caller's cancellation with a hard deadline. */
function withDeadline(signal, timeoutMs) {
  if (typeof AbortSignal.timeout !== 'function') return signal ?? new AbortController().signal
  const timeout = AbortSignal.timeout(timeoutMs)
  if (signal === undefined) return timeout
  return typeof AbortSignal.any === 'function' ? AbortSignal.any([signal, timeout]) : timeout
}

/** Reduce a thrown value to one readable line. */
function messageOf(error) {
  if (error instanceof Error) return error.message
  return String(error)
}

/**
 * Resolve the model route for one request: explicit configuration first,
 * otherwise the route the addressed Session is currently using.
 * @param ctx - host context carrying the agent service.
 * @param sessionId - Session the composer belongs to, when known.
 * @param config - validated plugin configuration.
 * @returns the route, or undefined when no model can be determined.
 */
function resolveRoute(ctx, sessionId, config) {
  if (typeof config.provider === 'string' && typeof config.model === 'string') {
    return { provider: config.provider, model: config.model }
  }
  const agents = ctx.get('agents')
  if (sessionId === undefined || agents === undefined) return undefined
  const agent = agents.get(sessionId)
  const current = agent?.model?.current?.()
  if (current === undefined || current === null) return undefined
  return {
    provider: current.provider,
    model: current.model,
    ...current.reasoningEffort === undefined ? {} : { reasoningEffort: current.reasoningEffort },
  }
}

/** Assemble the model's text from the raw stream, honouring a terminal failure. */
async function collectText(stream) {
  const parts = new Map()
  const order = []
  let terminal
  for await (const chunk of stream) {
    switch (chunk?.type) {
      case 'block-start':
        if (!parts.has(chunk.index)) {
          parts.set(chunk.index, '')
          order.push(chunk.index)
        }
        break
      case 'text-delta':
        if (!parts.has(chunk.index)) {
          parts.set(chunk.index, '')
          order.push(chunk.index)
        }
        parts.set(chunk.index, (parts.get(chunk.index) ?? '') + chunk.text)
        break
      case 'block-end':
        if (chunk.block?.type === 'text') {
          if (!parts.has(chunk.index)) order.push(chunk.index)
          parts.set(chunk.index, chunk.block.text)
        }
        break
      case 'finish':
        terminal = chunk.reason
        break
      default:
        break
    }
  }
  if (terminal?.kind === 'error' || terminal?.kind === 'aborted') {
    throw new Error(terminal.failure?.message ?? '模型请求被中断')
  }
  return order.map(index => parts.get(index) ?? '').join('')
}

/**
 * Run exactly one model request against one route.
 * @param ctx - host context with `llm`.
 * @param route - provider and model to call.
 * @param system - system prompt for this phase.
 * @param user - user text for this phase.
 * @param sessionId - Session identity stamped on the request, when known.
 * @param settings - resolved bounds.
 * @param signal - caller cancellation combined with a deadline.
 * @returns the raw model text, or a failure carrying its reason.
 */
async function callModel(ctx, route, system, user, sessionId, settings, signal) {
  const llm = ctx.get('llm')
  let call
  try {
    call = await llm.prepareCall({ ...route, maxTokens: settings.maxOutputTokens }, signal)
  } catch (error) {
    return fail('prompt-optimizer/unavailable', `模型 ${route.provider}/${route.model} 当前不可用：${messageOf(error)}`)
  }
  const request = {
    ...call.config,
    messages: [{ role: 'user', content: [{ type: 'text', text: user }] }],
    system,
    purpose: 'prompt-optimizer',
    ...sessionId === undefined ? {} : { sessionId },
    signal,
  }
  try {
    return ok(await collectText(call.stream(request)))
  } catch (error) {
    if (signal.aborted) return fail('prompt-optimizer/cancelled', '优化已取消。')
    return fail('prompt-optimizer/failed', `模型 ${route.provider}/${route.model} 没有返回结果：${messageOf(error)}`)
  }
}

/** Whether two routes name the same provider and model. */
function sameRoute(left, right) {
  return left !== undefined && right !== undefined
    && left.provider === right.provider && left.model === right.model
}

/** Read one provider's first listed model, giving up rather than stalling. */
async function firstListedModel(llm, provider, budgetMs) {
  if (typeof llm.listModels !== 'function') return undefined
  let timer
  try {
    const listing = await Promise.race([
      llm.listModels(provider),
      new Promise((resolve) => {
        timer = setTimeout(() => { resolve(undefined) }, budgetMs)
      }),
    ])
    const first = Array.isArray(listing) ? listing[0] : undefined
    return typeof first?.id === 'string' && first.id !== '' ? first.id : undefined
  } catch {
    return undefined
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Resolve the fallback route used when the preferred model cannot answer:
 * explicit configuration first, otherwise the official DeepSeek account route.
 * @param ctx - host context carrying the LLM service.
 * @param settings - resolved bounds and route overrides.
 * @param primary - the preferred route, so the fallback can differ from it.
 * @param signal - caller cancellation; an abandoned attempt resolves nothing.
 * @returns the fallback route, or undefined when none is configured or usable.
 */
async function resolveFallbackRoute(ctx, settings, primary, signal) {
  if (signal?.aborted === true) return undefined
  const llm = ctx.get('llm')
  if (llm === undefined) return undefined
  if (settings.fallbackProvider !== undefined) {
    const model = settings.fallbackModel ?? await firstListedModel(llm, settings.fallbackProvider, 5000)
    return model === undefined ? undefined : { provider: settings.fallbackProvider, model }
  }
  const providers = typeof llm.listProviders === 'function' ? llm.listProviders() : []
  const ids = Array.isArray(providers) ? providers.map(entry => entry?.id).filter(id => typeof id === 'string') : []
  const official = ids.includes('deepseek-account')
    ? 'deepseek-account'
    : ids.find(id => typeof id === 'string' && id.startsWith('deepseek') && id !== primary?.provider)
  if (official === undefined || official === primary?.provider) return undefined
  const model = await firstListedModel(llm, official, 5000)
  return model === undefined ? undefined : { provider: official, model }
}

/**
 * Run one phase, preferring the Session's own model and falling back to the
 * official route when that one cannot answer.
 * @param ctx - host context with `llm`.
 * @param options - session id and caller cancellation.
 * @param settings - resolved bounds.
 * @param signal - the operation deadline.
 * @param phase - system prompt and user text for this phase.
 * @returns the model text and route, or a failure.
 */
async function runPhase(ctx, options, settings, signal, phase) {
  const primary = resolveRoute(ctx, options.sessionId, settings)
  let firstFailure
  let usedRoutes = 0
  if (primary !== undefined) {
    usedRoutes += 1
    const result = await callModel(ctx, primary, phase.system, phase.user, options.sessionId, settings, signal)
    if (result.ok) return ok({ text: result.value, model: `${primary.provider}/${primary.model}` })
    if (signal.aborted) return fail('prompt-optimizer/cancelled', '优化已取消。')
    firstFailure = result
  }
  const fallback = await resolveFallbackRoute(ctx, settings, primary, signal)
  if (signal.aborted) return fail('prompt-optimizer/cancelled', '优化已取消。')
  if (fallback !== undefined && !sameRoute(fallback, primary)) {
    usedRoutes += 1
    const result = await callModel(ctx, fallback, phase.system, phase.user, options.sessionId, settings, signal)
    if (result.ok) return ok({ text: result.value, model: `${fallback.provider}/${fallback.model}` })
    firstFailure ??= result
  }
  if (firstFailure === undefined) {
    return fail(
      'prompt-optimizer/no-model',
      '无法确定这次优化该用哪个模型。请先在输入框上方选好模型，或在本插件配置里写明 provider 与 model。',
    )
  }
  const suffix = usedRoutes > 1 ? '（备用模型也没成功）' : ''
  return fail(firstFailure.error.code, firstFailure.error.message + suffix)
}

/**
 * Ask for the questions that would most sharpen this draft.
 * @returns validated questions; an empty list means "just rewrite it".
 */
async function clarifyDraft(ctx, options, settings, signal) {
  const phase = {
    system: CLARIFY_RULES,
    user: `<draft>\n${options.marked}\n</draft>`,
  }
  const result = await runPhase(ctx, options, settings, signal, phase)
  if (!result.ok) return result
  return ok({ questions: parseQuestions(result.value.text, settings.maxQuestions) })
}

/** Rewrite the draft, then put every reference back. */
async function rewriteDraft(ctx, options, settings, signal) {
  const constraints = formatAnswers(options.answers)
  const user = constraints === ''
    ? `<draft>\n${options.marked}\n</draft>`
    : `<draft>\n${options.marked}\n</draft>\n\n<answers>\n${constraints}\n</answers>`
  const result = await runPhase(ctx, options, settings, signal, { system: REWRITE_RULES, user })
  if (!result.ok) return result
  const optimized = cleanOutput(result.value.text)
  if (optimized === '') {
    return fail('prompt-optimizer/empty-result', '模型没有返回可用的提示词。')
  }
  const restored = restoreReferences(optimized, options.entries)
  return ok({
    text: restored.text,
    model: result.value.model,
    warnings: restored.missing.length === 0
      ? []
      : [`${restored.missing.length} 个引用没有被模型保留，已追加到末尾。`],
  })
}

/**
 * Run one optimization phase.
 * @param ctx - host context with `llm`.
 * @param options - draft, references, answers, addressing Session, cancellation.
 * @param settings - resolved bounds and route overrides.
 * @returns the phase result.
 */
async function optimizePrompt(ctx, options, settings) {
  const raw = typeof options?.text === 'string' ? options.text : ''
  const text = raw.trim()
  if (text === '') {
    return fail('prompt-optimizer/empty', '输入框是空的，先写点内容再优化。')
  }
  if (text.length > settings.maxInputChars) {
    return fail(
      'prompt-optimizer/too-long',
      `草稿有 ${text.length} 个字符，超过上限 ${settings.maxInputChars}。请先精简，或调大插件配置里的 maxInputChars。`,
    )
  }
  const llm = ctx.get('llm')
  if (llm === undefined) {
    return fail('prompt-optimizer/no-llm', '当前进程没有可用的模型服务（ctx.llm 未加载）。')
  }
  const mode = options?.mode === 'clarify' ? 'clarify' : 'rewrite'
  const marked = markReferences(text, options?.refs)
  const signal = withDeadline(options?.signal, settings.timeoutMs)
  const shared = {
    text,
    marked: marked.text,
    entries: marked.entries,
    answers: options?.answers,
    sessionId: typeof options?.sessionId === 'string' ? options.sessionId : undefined,
  }
  if (mode === 'clarify') return clarifyDraft(ctx, shared, settings, signal)
  return rewriteDraft(ctx, shared, settings, signal)
}

/** One Connection response envelope carrying a result the Client decodes. */
function envelope(rpcId, result) {
  return Response.json({ type: 'server-response', rpcId, result })
}

/** Reject anything that is not a well-formed Connection request. */
function readEnvelope(body) {
  if (body === null || typeof body !== 'object'
    || body.type !== 'client-request' || typeof body.rpcId !== 'string') return undefined
  return body
}

/**
 * Serve one composer request: validate the Connection envelope, then run the
 * same operation the tool runs.
 * @param request - authenticated Fetch request from the shared API channel.
 * @param ctx - host context carrying the LLM service.
 * @param settings - resolved bounds and route overrides.
 * @returns the response envelope, or a bare rejection for a malformed body.
 */
async function handleOptimizeRequest(request, ctx, settings) {
  let body
  try {
    body = await request.json()
  } catch {
    body = undefined
  }
  const parsed = readEnvelope(body)
  if (parsed === undefined) return new Response('bad request', { status: 400 })
  if (parsed.method !== OPTIMIZE_ENDPOINT) {
    return envelope(parsed.rpcId, fail('prompt-optimizer/bad-request', '未知的优化端点。'))
  }
  const payload = parsed.payload
  if (payload === null || typeof payload !== 'object') {
    return envelope(parsed.rpcId, fail('prompt-optimizer/bad-request', '请求格式不正确。'))
  }
  try {
    const result = await optimizePrompt(ctx, {
      text: payload.text,
      refs: payload.refs,
      answers: payload.answers,
      mode: payload.mode,
      sessionId: payload.sessionId,
      signal: request.signal,
    }, settings)
    return envelope(parsed.rpcId, result)
  } catch (error) {
    return envelope(parsed.rpcId, fail('prompt-optimizer/failed', messageOf(error)))
  }
}

/** Keys the settings form may write, with their coercion. */
const CONFIG_KEYS = {
  maxInputChars: { kind: 'int' },
  maxOutputTokens: { kind: 'int' },
  timeoutMs: { kind: 'int' },
  clarify: { kind: 'bool' },
  provider: { kind: 'string' },
  model: { kind: 'string' },
  fallbackProvider: { kind: 'string' },
  fallbackModel: { kind: 'string' },
}

/** Validate one settings payload into the patch that may be persisted. */
function readConfigPatch(payload) {
  const patch = {}
  if (payload === null || typeof payload !== 'object') return patch
  for (const [key, rule] of Object.entries(CONFIG_KEYS)) {
    if (!Object.hasOwn(payload, key)) continue
    const value = payload[key]
    if (rule.kind === 'int') {
      if (value === '' || value === null) continue
      const parsed = Number(value)
      if (!Number.isFinite(parsed) || parsed <= 0) continue
      patch[key] = Math.floor(parsed)
      continue
    }
    if (rule.kind === 'bool') {
      if (typeof value === 'boolean') patch[key] = value
      continue
    }
    if (typeof value === 'string' && value.trim() !== '') patch[key] = value.trim()
  }
  return patch
}

/**
 * Read or write this row's configuration through the profile's config editor.
 * @param request - authenticated Fetch request from the shared API channel.
 * @param ctx - host context; `ctx.fiber.entry` is the Loader row being edited.
 * @param settings - the currently resolved settings, for reads.
 * @returns the response envelope.
 */
async function handleConfigRequest(request, ctx, settings) {
  let body
  try {
    body = await request.json()
  } catch {
    body = undefined
  }
  const parsed = readEnvelope(body)
  if (parsed === undefined) return new Response('bad request', { status: 400 })
  if (parsed.method !== CONFIG_ENDPOINT) {
    return envelope(parsed.rpcId, fail('prompt-optimizer/bad-request', '未知的配置端点。'))
  }
  const payload = parsed.payload ?? {}

  if (payload.action === 'read') {
    return envelope(parsed.rpcId, ok({
      settings: {
        maxInputChars: settings.maxInputChars,
        maxOutputTokens: settings.maxOutputTokens,
        timeoutMs: settings.timeoutMs,
        clarify: settings.clarify,
        provider: settings.provider ?? '',
        model: settings.model ?? '',
        fallbackProvider: settings.fallbackProvider ?? '',
        fallbackModel: settings.fallbackModel ?? '',
      },
    }))
  }

  const patch = readConfigPatch(payload.config)
  if (Object.keys(patch).length === 0) {
    return envelope(parsed.rpcId, fail('prompt-optimizer/config-empty', '没有需要保存的改动。'))
  }
  if ((patch.provider === undefined) !== (patch.model === undefined)) {
    return envelope(parsed.rpcId, fail(
      'prompt-optimizer/config-pair',
      'provider 与 model 必须同时填写或同时留空。',
    ))
  }

  const editor = typeof ctx.get === 'function' ? ctx.get('configEditor') : undefined
  const entry = ctx.fiber?.entry
  if (editor === undefined || entry === undefined || typeof editor.edit !== 'function') {
    return envelope(parsed.rpcId, fail(
      'prompt-optimizer/config-unavailable',
      '当前运行环境不支持在这里保存配置。请直接编辑 profile 的 cordis 补丁。',
    ))
  }
  try {
    await editor.edit(entry, current => ({ ...(current ?? {}), ...patch }))
    return envelope(parsed.rpcId, ok({ saved: true, keys: Object.keys(patch) }))
  } catch (error) {
    return envelope(parsed.rpcId, fail(
      'prompt-optimizer/config-rejected',
      `配置没有保存：${messageOf(error)}`,
    ))
  }
}

/**
 * Register the tool and, when the page transport is present, the routes the
 * composer calls.
 * @param ctx - owning plugin context.
 * @param config - the row's configuration.
 */
export function apply(ctx, config) {
  const settings = resolveSettings(config)
  if (settings.provider !== undefined && settings.model === undefined) {
    throw new Error('prompt-optimizer: config.provider and config.model must be supplied together')
  }

  ctx.effect(() => ctx.tools.register({
    name: 'optimize_prompt',
    description:
      'Rewrite a rough user draft into a structured, unambiguous prompt that another model can execute. '
      + 'Use it when the user asks to improve, tighten, or professionalize wording they plan to send. '
      + 'Pass `clarify` to get the questions worth asking the user first, and `answers` to incorporate them. '
      + 'Returns the optimized prompt text only.',
    parameters: {
      type: 'object',
      properties: {
        text: {
          type: 'string',
          description: 'The draft to rewrite, verbatim, in the user’s own words.',
        },
        session_id: {
          type: 'string',
          description: 'Session whose selected model should perform the rewrite. Omit to use the calling session, or the configured route.',
        },
        answers: {
          type: 'string',
          description: 'Extra constraints the user confirmed when `clarify` was requested. Omit to rewrite the draft as it stands.',
        },
        clarify: {
          type: 'boolean',
          description: 'Return the questions worth asking the user instead of the rewritten prompt. Ask them, then call again with `answers`.',
        },
      },
      required: ['text'],
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    async execute(args, exec) {
      const requested = typeof args?.session_id === 'string' ? args.session_id.trim() : ''
      const callingAgent = exec?.agent?.id
      const sessionId = requested !== '' ? requested : (
        callingAgent === undefined ? undefined : String(callingAgent)
      )
      const result = await optimizePrompt(
        ctx,
        {
          text: args?.text,
          answers: args?.answers,
          mode: args?.clarify === true ? 'clarify' : 'rewrite',
          sessionId,
          signal: exec?.signal,
        },
        settings,
      )
      if (!result.ok) throw new Error(result.error.message)
      if (result.value.questions !== undefined) {
        if (result.value.questions.length === 0) {
          return 'Draft is already specific enough; call again without `clarify` to rewrite it.'
        }
        return result.value.questions
          .map((question, index) => {
            const options = question.options.length === 0 ? '' : `\n   options: ${question.options.join(' / ')}`
            return `${index + 1}. ${question.ask}${options}`
          })
          .join('\n')
      }
      return result.value.text
    },
  }), 'prompt-optimizer: optimize_prompt tool')

  // The browser reaches the same operation through the shared `/api` transport:
  // exact POST routes inside the authenticated API channel, speaking the
  // Connection request/response envelope. A profile without Connection keeps
  // the tool and simply shows no working button.
  ctx.inject(['connection'], (scope) => {
    scope.effect(() => scope.connection.fetch.register({
      path: OPTIMIZE_PATH,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: (request) => handleOptimizeRequest(request, ctx, settings),
    }), 'prompt-optimizer: composer API route')

    scope.effect(() => scope.connection.fetch.register({
      path: CONFIG_PATH,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: (request) => handleConfigRequest(request, ctx, settings),
    }), 'prompt-optimizer: settings API route')
  })
}