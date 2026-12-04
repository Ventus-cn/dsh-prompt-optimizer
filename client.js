window.__ModuleLoader__.load({
  id: '@ventus-cn/dsh-prompt-optimizer',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    /** Locale namespace for every visible string of this entry. */
    const NS = 'prompt-optimizer'
    /** Shared authenticated API channel and this bundle's endpoint inside it. */
    const CHANNEL = '/api'
    const ENDPOINT = 'prompt-optimizer/optimize'

    const zh = {
      optimize: '优化提示词',
      optimizeHint: '把草稿改写成 AI 更容易执行的提示词：用当前会话的模型，失败时自动改用官方模型；每次多一次模型请求。',
      busy: '正在优化提示词…',
      cancel: '取消优化',
      undo: '还原上一次的改写',
      apply: '应用优化结果',
      optimized: '已优化，可还原',
      held: '草稿已改动，优化结果待应用',
      empty: '先写点内容再优化。',
      hasReferences: '草稿里有 @ 引用，优化会丢掉它们。请先去掉引用再试。',
      locked: '正在发送，稍后再试。',
      failed: '优化失败，请重试。',
      unavailable: '优化服务暂不可用，请稍后重试。',
      emptyResult: '模型没有返回内容，请重试。',
      noModel: '请先在输入框上方选择模型。',
      tooLong: '草稿太长，请先精简。',
    }

    const en = {
      optimize: 'Optimize prompt',
      optimizeHint: 'Rewrite the draft into a prompt a model can execute. It uses the session model and falls back to the official one; each use adds one model request.',
      busy: 'Optimizing prompt…',
      cancel: 'Cancel optimization',
      undo: 'Undo the last rewrite',
      apply: 'Apply the optimized prompt',
      optimized: 'Optimized. Undo is available.',
      held: 'Draft changed; the result is waiting to be applied.',
      empty: 'Write something first.',
      hasReferences: 'The draft contains @ references, which rewriting would drop. Remove them first.',
      locked: 'Sending right now. Try again in a moment.',
      failed: 'Optimization failed. Try again.',
      unavailable: 'The optimization service is unavailable. Try again shortly.',
      emptyResult: 'The model returned nothing. Try again.',
      noModel: 'Choose a model above the composer first.',
      tooLong: 'The draft is too long. Shorten it first.',
    }

    /** Localized copy for every failure code the Host can report. */
    const FAILURE_COPY = {
      'prompt-optimizer/empty': 'empty',
      'prompt-optimizer/too-long': 'tooLong',
      'prompt-optimizer/no-model': 'noModel',
      'prompt-optimizer/no-llm': 'unavailable',
      'prompt-optimizer/unavailable': 'unavailable',
      'prompt-optimizer/empty-result': 'emptyResult',
      'prompt-optimizer/failed': 'failed',
      'prompt-optimizer/bad-request': 'failed',
    }

    const CSS = [
      '.dspo-root{display:flex;align-items:center;gap:6px;min-width:0;flex:none}',
      '.dspo-btn{display:grid;place-items:center;flex:none;width:28px;height:28px;padding:0;',
      'border:none;border-radius:999px;cursor:pointer;',
      'background:var(--dsw-specific-selector,var(--dsw-alias-fill-secondary,transparent));',
      'color:var(--dsw-alias-label-primary,currentColor);}',
      '.dspo-btn:hover:not([aria-disabled=true]){background:var(--dsw-alias-interactive-bg-hover-solid,rgba(127,127,127,.14));}',
      '.dspo-btn[aria-disabled=true]{opacity:.5;cursor:default;}',
      '.dspo-btn:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary,#4c6ef5);outline-offset:2px;}',
      '.dspo-btn[data-busy]{cursor:progress;}',
      '.dspo-undo{background:transparent;color:var(--dsw-alias-label-secondary,currentColor);}',
      '.dspo-status{min-width:0;max-width:200px;font-size:12px;line-height:1.35;',
      'overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;',
      '-webkit-line-clamp:2;line-clamp:2;overflow:hidden;}',
      '.dspo-status[data-kind=hint]{color:var(--dsw-alias-label-tertiary,currentColor);}',
      '.dspo-status[data-kind=error]{color:var(--dsw-alias-state-error-primary,#d9480f);}',
      '.dspo-status[data-kind=success]{color:var(--dsw-alias-state-success-primary,#2f9e44);}',
      '.dspo-spin{animation:dspo-spin 1s linear infinite;transform-origin:8px 8px;}',
      '@keyframes dspo-spin{to{transform:rotate(360deg)}}',
      '@media (prefers-reduced-motion: reduce){.dspo-spin{animation:none}}',
    ].join('')

    /** Four-point sparkle: the prompt-improvement mark, drawn at 16px. */
    function SparkleIcon() {
      return h('svg', { viewBox: '0 0 16 16', width: 14, height: 14, 'aria-hidden': true },
        h('path', {
          fill: 'currentColor',
          d: 'M7.1 1.9c.45 2.35 1.65 3.55 4 4-2.35.45-3.55 1.65-4 4-.45-2.35-1.65-3.55-4-4 2.35-.45 3.55-1.65 4-4z',
        }),
        h('path', {
          fill: 'currentColor',
          d: 'M12.2 9.2c.22 1.15.8 1.73 1.95 1.95-1.15.22-1.73.8-1.95 1.95-.22-1.15-.8-1.73-1.95-1.95 1.15-.22 1.73-.8 1.95-1.95z',
        }))
    }

    function SpinnerIcon() {
      return h('svg', { viewBox: '0 0 16 16', width: 14, height: 14, 'aria-hidden': true, className: 'dspo-spin' },
        h('circle', {
          cx: 8, cy: 8, r: 6, fill: 'none', stroke: 'currentColor',
          strokeOpacity: 0.3, strokeWidth: 2,
        }),
        h('path', {
          d: 'M8 2a6 6 0 0 1 6 6', fill: 'none', stroke: 'currentColor',
          strokeWidth: 2, strokeLinecap: 'round',
        }))
    }

    function UndoIcon() {
      return h('svg', { viewBox: '0 0 16 16', width: 14, height: 14, 'aria-hidden': true },
        h('path', {
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.6,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          d: 'M3.2 4.4v3.2h3.2',
        }),
        h('path', {
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.6,
          strokeLinecap: 'round',
          d: 'M3.5 7.4a5 5 0 1 1 1.3 4.6',
        }))
    }

    function CheckIcon() {
      return h('svg', { viewBox: '0 0 16 16', width: 14, height: 14, 'aria-hidden': true },
        h('path', {
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.8,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          d: 'M3.4 8.6l3 3 6.2-7',
        }))
    }

    /**
     * Composer control that rewrites the current draft in place. It never
     * overwrites text the user typed while a rewrite was running: that result
     * waits behind an explicit apply control instead.
     * @param props - composer entry props plus the injected optimize operation.
     */
    function PromptOptimizer(props) {
      const { sessionId, useInput, inputActions, optimize, t } = props
      const copy = (key, vars) => (typeof t === 'function' ? t(key, vars) : key)

      const draftSource = useInput(state => state.draft)
      const referenceCount = useInput(state => state.occurrences.length)
      const submitting = useInput(state => state.phase !== 'plain' && state.phase !== 'claimed')
      const draft = typeof draftSource === 'string' ? draftSource : ''

      const [busy, setBusy] = React.useState(false)
      const [notice, setNotice] = React.useState(null)
      const [undoText, setUndoText] = React.useState(null)
      const [heldText, setHeldText] = React.useState(null)
      const controller = React.useRef(null)
      const optimizedText = React.useRef(null)
      const draftRef = React.useRef(draft)
      const mounted = React.useRef(true)
      draftRef.current = draft

      React.useEffect(() => {
        mounted.current = true
        return () => {
          mounted.current = false
          controller.current?.abort()
        }
      }, [])

      // A held result and a restore point belong to one Session's draft.
      React.useEffect(() => {
        setUndoText(null)
        setHeldText(null)
        setNotice(null)
        controller.current?.abort()
      }, [sessionId])

      // A successful rewrite leaves one chance to go back; the first edit ends it.
      React.useEffect(() => {
        if (undoText !== null && optimizedText.current !== null && draft !== optimizedText.current) {
          setUndoText(null)
        }
      }, [draft, undoText])

      React.useEffect(() => {
        if (notice === null || notice.sticky === true) return undefined
        const timer = setTimeout(() => { setNotice(current => (current === notice ? null : current)) }, notice.kind === 'success' ? 6000 : 12000)
        return () => { clearTimeout(timer) }
      }, [notice])

      const blockedReason = referenceCount > 0 ? copy('hasReferences')
        : submitting ? copy('locked')
          : draft.trim() === '' ? copy('empty')
            : null

      const rewrite = async () => {
        if (busy) {
          // A second click cancels rather than queueing behind a slow model.
          controller.current?.abort()
          return
        }
        if (blockedReason !== null) {
          setNotice({ kind: 'hint', text: blockedReason })
          return
        }
        const sent = draft.trim()
        const previous = draft
        controller.current?.abort()
        const abort = new AbortController()
        controller.current = abort
        setBusy(true)
        setNotice(null)
        try {
          const value = await optimize(sent, String(sessionId), abort.signal)
          const optimized = value !== null && typeof value === 'object' && typeof value.text === 'string'
            ? value.text.trim()
            : ''
          if (optimized === '') throw coded('prompt-optimizer/empty-result')
          if (!mounted.current || abort.signal.aborted) return
          if (draftRef.current !== previous) {
            // The user kept typing: never overwrite that. Park the result.
            setHeldText(optimized)
            setNotice({ kind: 'success', text: copy('held') })
            return
          }
          inputActions.setDraft(optimized)
          optimizedText.current = optimized
          setUndoText(previous)
          setNotice({ kind: 'success', text: copy('optimized') })
        } catch (failure) {
          if (!mounted.current || abort.signal.aborted) return
          const code = typeof failure?.code === 'string' ? failure.code : ''
          const key = FAILURE_COPY[code]
          setNotice({
            kind: 'error',
            text: copy(typeof key === 'string' ? key : 'failed'),
            detail: failure instanceof Error ? failure.message : String(failure),
          })
        } finally {
          if (mounted.current) setBusy(false)
          if (controller.current === abort) controller.current = null
        }
      }

      const restore = () => {
        if (undoText === null) return
        inputActions.setDraft(undoText)
        optimizedText.current = null
        setUndoText(null)
        setNotice(null)
      }

      const applyHeld = () => {
        if (heldText === null) return
        const previous = draftRef.current
        inputActions.setDraft(heldText)
        optimizedText.current = heldText
        setHeldText(null)
        setUndoText(previous)
        setNotice({ kind: 'success', text: copy('optimized') })
      }

      const keepFocus = event => { event.preventDefault() }
      const disabled = busy ? false : blockedReason !== null
      const label = busy ? copy('cancel') : copy('optimize')

      return h('div', { className: 'dspo-root' },
        h('style', null, CSS),
        h('button', {
          type: 'button',
          className: 'dspo-btn',
          'aria-label': label,
          'aria-disabled': disabled ? 'true' : undefined,
          'aria-busy': busy ? 'true' : undefined,
          'data-busy': busy ? '' : undefined,
          title: busy ? copy('cancel') : (blockedReason ?? copy('optimizeHint')),
          onMouseDown: keepFocus,
          onClick: () => { void rewrite() },
        }, busy ? h(SpinnerIcon) : h(SparkleIcon)),
        undoText === null ? null : h('button', {
          type: 'button',
          className: 'dspo-btn dspo-undo',
          'aria-label': copy('undo'),
          title: copy('undo'),
          disabled: busy,
          onMouseDown: keepFocus,
          onClick: restore,
        }, h(UndoIcon)),
        heldText === null ? null : h('button', {
          type: 'button',
          className: 'dspo-btn dspo-undo',
          'aria-label': copy('apply'),
          title: copy('apply'),
          disabled: busy,
          onMouseDown: keepFocus,
          onClick: applyHeld,
        }, h(CheckIcon)),
        notice === null ? null : h('span', {
          className: 'dspo-status',
          role: 'status',
          'data-kind': notice.kind,
          title: notice.detail ?? undefined,
        }, notice.text))
    }

    /**
     * Client half: mounts the composer control and forwards one call to the
     * Host operation over the shared API channel.
     * @param ctx - client Cordis context.
     */
    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { zh, en }))

      /** Attach a stable failure code, which the entry maps back to local copy. */
      const coded = (code, message) => {
        const failure = new Error(message ?? code)
        failure.code = code
        return failure
      }

      /** Ask the Host to rewrite one draft; rejects with a coded failure. */
      const optimize = async (text, sessionId, signal) => {
        const connection = ctx.get('connection')
        if (connection?.rpc?.call === undefined) throw coded('prompt-optimizer/unavailable')
        let result
        try {
          result = await connection.rpc.call(CHANNEL, ENDPOINT, { text, sessionId }, signal)
        } catch (failure) {
          if (signal?.aborted === true) throw failure
          const message = failure instanceof Error ? failure.message : String(failure)
          // A missing route or a dropped carrier is "the service is not there",
          // not a transport string the user could act on.
          throw coded(message.startsWith('transport failure')
            ? 'prompt-optimizer/unavailable'
            : 'prompt-optimizer/failed', message)
        }
        if (result === null || typeof result !== 'object') throw coded('prompt-optimizer/unavailable')
        if (result.ok !== true) {
          throw coded(
            typeof result.error?.code === 'string' ? result.error.code : 'prompt-optimizer/failed',
            typeof result.error?.message === 'string' ? result.error.message : undefined,
          )
        }
        return result.value
      }

      ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
        name: 'conversation.input.left',
        id: 'prompt-optimizer',
        order: 0,
        locale: NS,
        inject: () => ({ optimize }),
      }, PromptOptimizer))
    }

    return {
      inject: ['slots', 'locale'],
      apply,
    }
  },
})