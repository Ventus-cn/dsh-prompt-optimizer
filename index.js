/**
 * Host half of the prompt optimizer.
 *
 * One operation — rewrite a rough composer draft into an executable prompt —
 * with two callers: the composer button (through an authenticated `/api` route)
 * and the `optimize_prompt` tool (through the tool registry).
 * @module @ventus-cn/dsh-prompt-optimizer
 */

export const inject = ['tools']

/** Exact POST route inside the shared `/api` channel, and its endpoint name. */
const ROUTE_PATH = '/api/prompt-optimizer/optimize'
const ROUTE_ENDPOINT = 'prompt-optimizer/optimize'

const DEFAULT_MAX_INPUT_CHARS = 6000
const DEFAULT_MAX_OUTPUT_TOKENS = 1200
const DEFAULT_TIMEOUT_MS = 90_000

const SYSTEM_PROMPT = [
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
].join('\n')

/** One success or failure value shared by both callers. */
function ok(value) {
  return { ok: true, value }
}

function fail(code, message) {
  return { ok: false, error: { code, message, details: {} } }
}

/** Read one positive integer option, falling back when absent or unusable. */
function positiveInt(value, fallback, max) {
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback
  return Math.min(Math.floor(parsed), max)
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

/** Strip the framing a model sometimes adds around the rewritten prompt. */
function cleanOutput(text) {
  let out = text.trim()
  const fenced = /^```[a-zA-Z0-9_-]*[ \t]*\r?\n([\s\S]*?)\r?\n```$/.exec(out)
  if (fenced !== null && fenced[1] !== undefined) out = fenced[1].trim()
  out = out.replace(/^(?:优化后的提示词|优化后|改写后的提示词|提示词|prompt)\s*[:：]\s*/iu, '')
  return out.trim()
}

/**
 * Resolve the model route for one optimization: explicit configuration first,
 * otherwise the route the addressed Session is currently using.
 * @param ctx - host context carrying the agent and LLM services.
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
 * Run one rewrite attempt against one route.
 * @param ctx - host context with `llm`.
 * @param route - provider and model to call.
 * @param text - the cleaned draft.
 * @param sessionId - Session identity stamped on the request, when known.
 * @param settings - resolved bounds and route overrides.
 * @param signal - caller cancellation combined with the deadline.
 * @returns the rewritten prompt, or a failure carrying its reason.
 */
async function attemptRewrite(ctx, route, text, sessionId, settings, signal) {
  const llm = ctx.get('llm')
  let call
  try {
    call = await llm.prepareCall({ ...route, maxTokens: settings.maxOutputTokens }, signal)
  } catch (error) {
    return fail('prompt-optimizer/unavailable', `模型 ${route.provider}/${route.model} 当前不可用：${messageOf(error)}`)
  }
  const messages = [{
    role: 'user',
    content: [{ type: 'text', text: `<draft>\n${text}\n</draft>` }],
  }]
  const request = {
    ...call.config,
    messages,
    system: SYSTEM_PROMPT,
    purpose: 'prompt-optimizer',
    ...sessionId === undefined ? {} : { sessionId },
    signal,
  }
  let assembled
  try {
    assembled = await collectText(call.stream(request))
  } catch (error) {
    if (signal.aborted) return fail('prompt-optimizer/cancelled', '优化已取消。')
    return fail('prompt-optimizer/failed', `模型 ${route.provider}/${route.model} 没有返回结果：${messageOf(error)}`)
  }
  const optimized = cleanOutput(assembled)
  if (optimized === '') {
    return fail('prompt-optimizer/empty-result', `模型 ${route.provider}/${route.model} 没有返回可用的提示词。`)
  }
  return ok({ text: optimized, model: `${route.provider}/${route.model}` })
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
    : ids.find(id => id.startsWith('deepseek') && id !== primary?.provider)
  if (official === undefined || official === primary?.provider) return undefined
  const model = await firstListedModel(llm, official, 5000)
  return model === undefined ? undefined : { provider: official, model }
}

/**
 * Rewrite one draft into an executable prompt, preferring the Session's own
 * model and falling back to the official route when that one cannot answer.
 * @param ctx - host context with `llm`.
 * @param options - draft text, addressing Session, and caller cancellation.
 * @param settings - resolved bounds and route overrides.
 * @returns the optimized prompt with the route that produced it, or a failure.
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
  const sessionId = typeof options?.sessionId === 'string' ? options.sessionId : undefined
  // One deadline covers the whole operation, fallback included, so a
  // configured timeout stays a bound on what the user waits for.
  const signal = withDeadline(options?.signal, settings.timeoutMs)
  const primary = resolveRoute(ctx, sessionId, settings)
  // The fallback is resolved only after the preferred route fails, so a normal
  // click never pays for a model listing it will not use.
  let firstFailure
  let usedRoutes = 0
  if (primary !== undefined) {
    usedRoutes += 1
    const result = await attemptRewrite(ctx, primary, text, sessionId, settings, signal)
    if (result.ok) return result
    if (signal.aborted) return fail('prompt-optimizer/cancelled', '优化已取消。')
    firstFailure = result
  }
  const fallback = await resolveFallbackRoute(ctx, settings, primary, signal)
  if (signal.aborted) return fail('prompt-optimizer/cancelled', '优化已取消。')
  if (fallback !== undefined && !sameRoute(fallback, primary)) {
    usedRoutes += 1
    const result = await attemptRewrite(ctx, fallback, text, sessionId, settings, signal)
    if (result.ok) return result
    firstFailure ??= result
  }
  if (firstFailure === undefined) {
    return fail(
      'prompt-optimizer/no-model',
      '无法确定这次优化该用哪个模型。请先在输入框上方选好模型，或在本插件配置里写明 provider 与 model。',
    )
  }
  // Both routes failed: keep the preferred model's reason, and note that the
  // backup ran too, so the user is not left guessing why it did not help.
  const suffix = usedRoutes > 1 ? '（备用模型也没成功）' : ''
  return fail(firstFailure.error.code, firstFailure.error.message + suffix)
}

/** One Connection response envelope carrying a result the Client decodes. */
function envelope(rpcId, result) {
  return Response.json({ type: 'server-response', rpcId, result })
}

/**
 * Serve one composer request: validate the Connection envelope, then run the
 * same operation the tool runs.
 * @param request - authenticated Fetch request from the shared API channel.
 * @param ctx - host context carrying the LLM service.
 * @param settings - resolved bounds and route overrides.
 * @returns the response envelope, or a bare rejection for a malformed body.
 */
async function handleApiRequest(request, ctx, settings) {
  let body
  try {
    body = await request.json()
  } catch {
    body = undefined
  }
  if (body === null || typeof body !== 'object'
    || body.type !== 'client-request' || typeof body.rpcId !== 'string') {
    return new Response('bad request', { status: 400 })
  }
  if (body.method !== ROUTE_ENDPOINT) {
    return envelope(body.rpcId, fail('prompt-optimizer/bad-request', '未知的优化端点。'))
  }
  const payload = body.payload
  if (payload === null || typeof payload !== 'object') {
    return envelope(body.rpcId, fail('prompt-optimizer/bad-request', '请求格式不正确。'))
  }
  try {
    const result = await optimizePrompt(ctx, {
      text: payload.text,
      sessionId: payload.sessionId,
      signal: request.signal,
    }, settings)
    return envelope(body.rpcId, result)
  } catch (error) {
    return envelope(body.rpcId, fail('prompt-optimizer/failed', messageOf(error)))
  }
}

/** Validate and detach the row's configuration; unknown keys are ignored. */
function resolveSettings(config) {
  const source = config !== null && typeof config === 'object' ? config : {}
  const text = key => (typeof source[key] === 'string' && source[key] !== '' ? source[key] : undefined)
  return {
    maxInputChars: positiveInt(source.maxInputChars, DEFAULT_MAX_INPUT_CHARS, 200_000),
    maxOutputTokens: positiveInt(source.maxOutputTokens, DEFAULT_MAX_OUTPUT_TOKENS, 8192),
    timeoutMs: positiveInt(source.timeoutMs, DEFAULT_TIMEOUT_MS, 600_000),
    provider: text('provider'),
    model: text('provider') === undefined ? undefined : text('model'),
    fallbackProvider: text('fallbackProvider'),
    fallbackModel: text('fallbackProvider') === undefined ? undefined : text('fallbackModel'),
  }
}

/**
 * Register the tool and, when the page transport is present, the route the
 * composer button calls.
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
      const result = await optimizePrompt(
        ctx,
        {
          text: args?.text,
          sessionId: requested !== '' ? requested : (
            callingAgent === undefined ? undefined : String(callingAgent)
          ),
          signal: exec?.signal,
        },
        settings,
      )
      if (!result.ok) throw new Error(result.error.message)
      return result.value.text
    },
  }), 'prompt-optimizer: optimize_prompt tool')

  // The browser reaches the same operation through the shared `/api` transport:
  // one exact POST route inside the authenticated API channel, speaking the
  // Connection request/response envelope. A profile without Connection keeps
  // the tool and simply shows no working button.
  ctx.inject(['connection'], (scope) => {
    scope.effect(() => scope.connection.fetch.register({
      path: ROUTE_PATH,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: (request) => handleApiRequest(request, ctx, settings),
    }), 'prompt-optimizer: composer API route')
  })
}