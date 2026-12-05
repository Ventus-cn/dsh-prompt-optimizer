import assert from 'node:assert/strict'
import test from 'node:test'

import { apply } from '../index.js'

/**
 * Minimal Cordis-shaped context: records tool and route registrations, and
 * returns the same disposers the real context would.
 * @param options - `llm` and `fiberEntry` stubs for the paths under test.
 * @returns the fake context and the recorded registrations.
 */
function fakeContext(options = {}) {
  const tools = []
  const routes = []
  const ctx = {
    tools: {
      register(definition) {
        tools.push(definition)
        return () => {}
      },
    },
    effect(fn) {
      const dispose = fn()
      return typeof dispose === 'function' ? dispose : () => {}
    },
    inject(_deps, callback) {
      callback({
        effect(fn) {
          const dispose = fn()
          return typeof dispose === 'function' ? dispose : () => {}
        },
        connection: {
          fetch: {
            register(route) {
              routes.push(route)
              return () => {}
            },
          },
        },
      })
    },
    get(name) {
      if (name === 'llm') return options.llm
      if (name === 'configEditor') return options.configEditor
      if (name === 'agents') return options.agents
      return undefined
    },
    fiber: options.fiberEntry === undefined ? undefined : { entry: options.fiberEntry },
  }
  return { ctx, tools, routes }
}

test('apply registers the tool and both authenticated routes', () => {
  const { ctx, tools, routes } = fakeContext()
  apply(ctx, {})

  assert.equal(tools.length, 1)
  assert.equal(tools[0].name, 'optimize_prompt')
  assert.deepEqual(tools[0].parameters.required, ['text'])
  assert.ok(tools[0].parameters.properties.clarify)
  assert.ok(tools[0].parameters.properties.answers)

  assert.deepEqual(routes.map(route => route.path), [
    '/api/prompt-optimizer/optimize',
    '/api/prompt-optimizer/config',
  ])
  for (const route of routes) assert.deepEqual(route.methods, ['POST'])
})

test('apply rejects a provider without its model', () => {
  const { ctx } = fakeContext()
  assert.throws(
    () => apply(ctx, { provider: 'deepseek-account' }),
    /provider and config\.model must be supplied together/,
  )
})

test('the config route reports an unavailable editor instead of pretending to save', async () => {
  const { ctx, routes } = fakeContext()
  apply(ctx, {})
  const configRoute = routes.find(route => route.path === '/api/prompt-optimizer/config')

  const request = new Request('https://example.test', {
    method: 'POST',
    body: JSON.stringify({
      type: 'client-request',
      rpcId: 'r1',
      method: 'prompt-optimizer/config',
      payload: { action: 'save', config: { maxOutputTokens: 2000 } },
    }),
  })
  const response = await configRoute.fetch(request)
  const body = await response.json()
  assert.equal(body.type, 'server-response')
  assert.equal(body.result.ok, false)
  assert.equal(body.result.error.code, 'prompt-optimizer/config-unavailable')
})

test('the config route refuses a half-filled route pair', async () => {
  const { ctx, routes } = fakeContext({
    configEditor: { async edit() {} },
    fiberEntry: { id: 'prompt-optimizer', config: {} },
  })
  apply(ctx, {})
  const configRoute = routes.find(route => route.path === '/api/prompt-optimizer/config')

  const request = new Request('https://example.test', {
    method: 'POST',
    body: JSON.stringify({
      type: 'client-request',
      rpcId: 'r2',
      method: 'prompt-optimizer/config',
      payload: { action: 'save', config: { provider: 'deepseek-account' } },
    }),
  })
  const body = await (await configRoute.fetch(request)).json()
  assert.equal(body.result.ok, false)
  assert.equal(body.result.error.code, 'prompt-optimizer/config-pair')
})

test('the config route writes only known keys through the editor', async () => {
  const written = []
  const { ctx, routes } = fakeContext({
    configEditor: {
      async edit(entry, updater) {
        written.push({ entry, next: updater({ maxOutputTokens: 1200 }) })
      },
    },
    fiberEntry: { id: 'prompt-optimizer' },
  })
  apply(ctx, {})
  const configRoute = routes.find(route => route.path === '/api/prompt-optimizer/config')

  const request = new Request('https://example.test', {
    method: 'POST',
    body: JSON.stringify({
      type: 'client-request',
      rpcId: 'r3',
      method: 'prompt-optimizer/config',
      payload: {
        action: 'save',
        config: { maxOutputTokens: 2000, unknownKey: 'dropped', timeoutMs: '60000' },
      },
    }),
  })
  const body = await (await configRoute.fetch(request)).json()
  assert.equal(body.result.ok, true)
  assert.equal(written.length, 1)
  assert.deepEqual(written[0].next, { maxOutputTokens: 2000, timeoutMs: 60000 })
})

test('the optimize route rejects a malformed envelope', async () => {
  const { ctx, routes } = fakeContext()
  apply(ctx, {})
  const optimizeRoute = routes.find(route => route.path === '/api/prompt-optimizer/optimize')
  const response = await optimizeRoute.fetch(new Request('https://example.test', {
    method: 'POST',
    body: JSON.stringify({ nope: true }),
  }))
  assert.equal(response.status, 400)
})

test('the optimize route reports an empty draft without calling a model', async () => {
  const { ctx, routes } = fakeContext({ llm: { prepareCall() { throw new Error('must not run') } } })
  apply(ctx, {})
  const optimizeRoute = routes.find(route => route.path === '/api/prompt-optimizer/optimize')
  const body = await (await optimizeRoute.fetch(new Request('https://example.test', {
    method: 'POST',
    body: JSON.stringify({
      type: 'client-request',
      rpcId: 'r4',
      method: 'prompt-optimizer/optimize',
      payload: { text: '   ' },
    }),
  }))).json()
  assert.equal(body.result.ok, false)
  assert.equal(body.result.error.code, 'prompt-optimizer/empty')
})