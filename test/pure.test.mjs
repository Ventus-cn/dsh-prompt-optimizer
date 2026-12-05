import assert from 'node:assert/strict'
import test from 'node:test'

import {
  cleanOutput,
  formatAnswers,
  markReferences,
  parseQuestions,
  positiveInt,
  resolveSettings,
  restoreReferences,
} from '../lib/pure.js'

test('positiveInt accepts usable numbers and clamps them', () => {
  assert.equal(positiveInt('42', 7, 100), 42)
  assert.equal(positiveInt(1000, 7, 100), 100)
  assert.equal(positiveInt('abc', 7, 100), 7)
  assert.equal(positiveInt(0, 7, 100), 7)
  assert.equal(positiveInt(-3, 7, 100), 7)
  assert.equal(positiveInt(undefined, 7, 100), 7)
  assert.equal(positiveInt(3.9, 7, 100), 3)
})

test('cleanOutput removes fences and framing labels', () => {
  assert.equal(cleanOutput('  plain prompt  '), 'plain prompt')
  assert.equal(cleanOutput('```markdown\n# Title\nbody\n```'), '# Title\nbody')
  assert.equal(cleanOutput('优化后的提示词：\n## 目标'), '## 目标')
  assert.equal(cleanOutput('Prompt: do the thing'), 'do the thing')
  assert.equal(cleanOutput(''), '')
})

test('resolveSettings fills defaults and validates the route pair', () => {
  const defaults = resolveSettings(undefined)
  assert.equal(defaults.maxInputChars, 6000)
  assert.equal(defaults.maxOutputTokens, 1200)
  assert.equal(defaults.timeoutMs, 90000)
  assert.equal(defaults.clarify, true)
  assert.equal(defaults.provider, undefined)

  const custom = resolveSettings({
    maxInputChars: '1200',
    maxOutputTokens: 2000,
    timeoutMs: 1000,
    clarify: false,
    provider: 'deepseek-account',
    model: 'deepseek-chat',
    fallbackProvider: 'deepseek-account',
    fallbackModel: 'deepseek-chat',
  })
  assert.equal(custom.maxInputChars, 1200)
  assert.equal(custom.maxOutputTokens, 2000)
  assert.equal(custom.timeoutMs, 1000)
  assert.equal(custom.clarify, false)
  assert.equal(custom.provider, 'deepseek-account')
  assert.equal(custom.model, 'deepseek-chat')
  assert.equal(custom.fallbackModel, 'deepseek-chat')

  // A model without its provider never resolves: the pair travels together.
  assert.equal(resolveSettings({ model: 'deepseek-chat' }).model, undefined)
  assert.equal(resolveSettings({ provider: 'x' }).model, undefined)
  assert.equal(resolveSettings({ fallbackModel: 'y' }).fallbackModel, undefined)
})

test('parseQuestions keeps well-formed questions and drops the rest', () => {
  const raw = JSON.stringify({
    questions: [
      { id: 'scope', ask: '范围？', options: ['一个文件', '整条链路'], custom: true },
      { id: 'scope', ask: '重复的 id', options: ['a'] },
      { id: 'bad id!', ask: '非法 id 但可修正', options: [] },
      { ask: '', options: ['空问题会被丢弃'] },
      { id: 'x', ask: '选项过多', options: ['1', '2', '3', '4', '5', '6'] },
    ],
  })
  const questions = parseQuestions(raw, 5)
  assert.equal(questions.length, 4, 'the empty-ask question is dropped')
  assert.equal(questions[0].id, 'scope')
  assert.equal(questions[1].id, 'q2', 'a repeated id is re-keyed')
  assert.equal(questions[2].id, 'q3', 'an unusable id is replaced')
  assert.deepEqual(questions[2].options, [], 'a question may carry no options')
  assert.deepEqual(questions[3].options, ['1', '2', '3', '4'], 'options are capped at four')

  // The accepted count honours the caller's limit.
  assert.equal(parseQuestions(raw, 2).length, 2)
})

test('parseQuestions defaults to multi-select and honours an opt-out', () => {
  const raw = JSON.stringify({
    questions: [
      { id: 'requirements', ask: '需要哪些保障？', options: ['幂等', '限流', '审计'] },
      { id: 'scope', ask: '范围？', options: ['一个文件', '整条链路'], multiple: false },
    ],
  })
  const questions = parseQuestions(raw, 3)
  assert.equal(questions[0].multiple, true, 'multi-select is the default')
  assert.equal(questions[1].multiple, false, 'a mutually exclusive question opts out')
})

test('parseQuestions tolerates prose and broken output', () => {
  assert.deepEqual(parseQuestions('not json at all', 3), [])
  assert.deepEqual(parseQuestions('', 3), [])
  assert.deepEqual(parseQuestions('{"questions":[]}', 3), [])
  assert.deepEqual(parseQuestions('{"questions":"nope"}', 3), [])
  const withProse = parseQuestions('好的：\n{"questions":[{"ask":"要做多细？"}]}\n以上', 3)
  assert.equal(withProse.length, 1)
  assert.equal(withProse[0].ask, '要做多细？')
  assert.deepEqual(withProse[0].options, [])
  assert.equal(withProse[0].custom, true)
})

test('formatAnswers renders both accepted shapes', () => {
  assert.equal(formatAnswers('  只看后端  '), '只看后端')
  assert.equal(formatAnswers(''), '')
  assert.equal(formatAnswers(undefined), '')
  assert.equal(
    formatAnswers([{ ask: '范围？', answer: '只看后端' }, { answer: '不要改测试' }, { ask: 'x', answer: '  ' }]),
    '- 范围？ → 只看后端\n- 不要改测试',
  )
})

test('formatAnswers joins multi-select picks with free text', () => {
  assert.equal(
    formatAnswers([
      { ask: '需要哪些保障？', picked: ['幂等', '限流'], text: '还要审计日志' },
      { ask: '交付形式？', picked: ['补丁'], text: '' },
      { ask: '空答案？', picked: [], text: '   ' },
    ]),
    '- 需要哪些保障？ → 幂等、限流、还要审计日志\n- 交付形式？ → 补丁',
  )
})

test('markReferences replaces spans, keeping their text for restoration', () => {
  const text = '请检查 @a.ts 和 @b.ts 的调用'
  const refs = [
    { offset: text.indexOf('@a.ts'), length: 5, text: '@a.ts' },
    { offset: text.indexOf('@b.ts'), length: 5, text: '@b.ts' },
  ]
  const marked = markReferences(text, refs)
  assert.equal(marked.text, '请检查 \u27e61\u27e7 和 \u27e62\u27e7 的调用')
  assert.deepEqual(marked.entries, [
    { token: '\u27e61\u27e7', value: '@a.ts' },
    { token: '\u27e62\u27e7', value: '@b.ts' },
  ])

  const restored = restoreReferences('请检查 \u27e61\u27e7 和 \u27e62\u27e7 的调用', marked.entries)
  assert.equal(restored.text, text)
  assert.deepEqual(restored.missing, [])
})

test('markReferences ignores unusable spans and keeps the rest in order', () => {
  const text = 'abc def'
  assert.deepEqual(markReferences(text, []), { text, entries: [] })
  assert.deepEqual(markReferences(text, [{ offset: -1, length: 2, text: 'x' }]).entries, [])
  assert.deepEqual(markReferences(text, [{ offset: 4, length: 99, text: 'x' }]).entries, [])
  assert.deepEqual(markReferences(text, [{ offset: 0, length: 3, text: '  ' }]).entries, [])

  const overlapping = markReferences(text, [
    { offset: 0, length: 3, text: 'abc' },
    { offset: 2, length: 3, text: 'c d' },
    { offset: 4, length: 3, text: 'def' },
  ])
  assert.equal(overlapping.entries.length, 2, 'an overlapping span is skipped')
  assert.equal(overlapping.text, '\u27e61\u27e7 \u27e62\u27e7')
})

test('restoreReferences appends a dropped reference instead of losing it', () => {
  const restored = restoreReferences('body without placeholder', [
    { token: '\u27e61\u27e7', value: '@a.ts' },
    { token: '\u27e62\u27e7', value: '@b.ts' },
  ])
  assert.equal(restored.text, 'body without placeholder\n\n@a.ts @b.ts')
  assert.deepEqual(restored.missing, ['@a.ts', '@b.ts'])
})