window.__ModuleLoader__.load({
  id: '@ventus-cn/dsh-prompt-optimizer',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    /**
     * Portals keep the panels outside the composer's paint containment, which
     * the Conversation shell requires of fixed overlays registered into an
     * input slot. Without a portal the panels still render, anchored inline.
     */
    let createPortal = null
    try {
      const reactDom = require('react-dom')
      if (reactDom !== null && typeof reactDom.createPortal === 'function') {
        createPortal = reactDom.createPortal.bind(reactDom)
      }
    } catch {
      createPortal = null
    }

    /** Locale namespace for every visible string of this entry. */
    const NS = 'prompt-optimizer'
    /** Shared authenticated API channel and this bundle's endpoints inside it. */
    const CHANNEL = '/api'
    const ENDPOINT = 'prompt-optimizer/optimize'
    const CONFIG_ENDPOINT = 'prompt-optimizer/config'

    const zh = {
      optimize: '优化提示词',
      optimizeHint: '先问几个关键问题，再把草稿改写成 AI 更容易执行的提示词；用当前会话的模型，失败时自动改用官方模型。',
      busy: '正在优化提示词…',
      thinking: '正在分析草稿…',
      cancel: '取消优化',
      undo: '还原上一次的改写',
      apply: '应用优化结果',
      optimized: '已优化，可还原',
      empty: '先写点内容再优化。',
      locked: '正在发送，稍后再试。',
      failed: '优化失败，请重试。',
      unavailable: '优化服务暂不可用，请稍后重试。',
      emptyResult: '模型没有返回内容，请重试。',
      noModel: '请先在输入框上方选择模型。',
      tooLong: '草稿太长，请先精简。',
      detail: '详情',
      detailTitle: '失败详情',
      close: '关闭',
      clarifyTitle: '先确认几件事',
      clarifyHint: '回答得越具体，改写的提示词越贴合你的意图。标了「可多选」的问题可以同时选多项；留空即跳过该问题。',
      clarifySkip: '跳过，直接改写',
      clarifyGo: '按这些要求改写',
      multi: '可多选',
      customPlaceholder: '其他（自己填写）',
      compareTitle: '对比：改写前 / 改写后',
      compareBefore: '改写前',
      compareAfter: '改写后',
      compareApply: '应用',
      compareHint: '灰底为删除，绿底为新增。',
      refsNote: '草稿里有 {n} 个引用，应用后它们会变成普通文本（内容保留）。',
      settings: '插件设置',
      settingsTitle: '提示词优化 · 设置',
      save: '保存',
      saving: '保存中…',
      saved: '已保存，插件正在重新加载。',
      settingMaxInput: '草稿字符上限',
      settingMaxOutput: '输出 token 上限',
      settingTimeout: '超时（毫秒）',
      settingClarify: '先提问再改写',
      settingProvider: 'provider（留空表示用会话模型）',
      settingModel: 'model',
      configHint: '保存会写入 profile 配置并重新加载插件。',
    }

    const en = {
      optimize: 'Optimize prompt',
      optimizeHint: 'Ask a few key questions first, then rewrite the draft into an executable prompt. Uses the session model, falling back to the official one.',
      busy: 'Optimizing prompt…',
      thinking: 'Reading the draft…',
      cancel: 'Cancel optimization',
      undo: 'Undo the last rewrite',
      apply: 'Apply the optimized prompt',
      optimized: 'Optimized. Undo is available.',
      empty: 'Write something first.',
      locked: 'Sending right now. Try again in a moment.',
      failed: 'Optimization failed. Try again.',
      unavailable: 'The optimization service is unavailable. Try again shortly.',
      emptyResult: 'The model returned nothing. Try again.',
      noModel: 'Choose a model above the composer first.',
      tooLong: 'The draft is too long. Shorten it first.',
      detail: 'Details',
      detailTitle: 'Failure details',
      close: 'Close',
      clarifyTitle: 'A few questions first',
      clarifyHint: 'The more concrete the answer, the closer the rewrite lands. Questions marked multi-select accept several answers at once; leave one empty to skip it.',
      clarifySkip: 'Skip and rewrite',
      clarifyGo: 'Rewrite with these answers',
      multi: 'multi-select',
      customPlaceholder: 'Other (type your own)',
      compareTitle: 'Before / after',
      compareBefore: 'Before',
      compareAfter: 'After',
      compareApply: 'Apply',
      compareHint: 'Grey lines were removed, green lines are new.',
      refsNote: '{n} reference(s) in the draft become plain text when applied (their content is kept).',
      settings: 'Plugin settings',
      settingsTitle: 'Prompt polish · settings',
      save: 'Save',
      saving: 'Saving…',
      saved: 'Saved. The plugin is reloading.',
      settingMaxInput: 'Draft character limit',
      settingMaxOutput: 'Output token limit',
      settingTimeout: 'Timeout (ms)',
      settingClarify: 'Ask questions before rewriting',
      settingProvider: 'provider (empty = the session model)',
      settingModel: 'model',
      configHint: 'Saving writes this row’s profile configuration and reloads the plugin.',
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
      'prompt-optimizer/config-unavailable': 'failed',
      'prompt-optimizer/config-rejected': 'failed',
      'prompt-optimizer/config-empty': 'failed',
      'prompt-optimizer/config-pair': 'failed',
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
      '.dspo-ghost{background:transparent;color:var(--dsw-alias-label-tertiary,currentColor);opacity:.72;}',
      '.dspo-ghost:hover{opacity:1;}',
      '.dspo-status{min-width:0;max-width:200px;font-size:12px;line-height:1.35;',
      'overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;',
      '-webkit-line-clamp:2;line-clamp:2;overflow:hidden;}',
      '.dspo-status[data-kind=hint]{color:var(--dsw-alias-label-tertiary,currentColor);}',
      '.dspo-status[data-kind=error]{color:var(--dsw-alias-state-error-primary,#d9480f);}',
      '.dspo-status[data-kind=success]{color:var(--dsw-alias-state-success-primary,#2f9e44);}',
      '.dspo-spin{animation:dspo-spin 1s linear infinite;transform-origin:8px 8px;}',
      '@keyframes dspo-spin{to{transform:rotate(360deg)}}',
      '@media (prefers-reduced-motion: reduce){.dspo-spin{animation:none}}',
      '.dspo-detail{background:transparent;border:none;padding:0 2px;font:inherit;font-size:11px;',
      'color:var(--dsw-alias-state-error-primary,#d9480f);cursor:pointer;text-decoration:underline;}',
      '.dspo-card{position:fixed;z-index:9999;box-sizing:border-box;display:flex;flex-direction:column;gap:10px;',
      'padding:14px;border-radius:14px;font-size:13px;line-height:1.5;text-align:left;',
      'background:var(--dsw-alias-card-fill,var(--dsw-alias-toast-bg,Canvas));',
      'color:var(--dsw-alias-label-primary,CanvasText);',
      'border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.32));',
      'box-shadow:var(--dsw-elevation-panel,0 16px 40px rgba(0,0,0,.22));max-height:min(72vh,640px);}',
      '.dspo-card *{box-sizing:border-box;}',
      '.dspo-head{display:flex;align-items:center;gap:8px;font-weight:600;font-size:13px;}',
      '.dspo-head-title{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.dspo-x{flex:none;width:24px;height:24px;border:none;border-radius:999px;cursor:pointer;',
      'background:transparent;color:var(--dsw-alias-label-secondary,currentColor);font-size:16px;line-height:1;}',
      '.dspo-x:hover{background:var(--dsw-alias-interactive-bg-hover-solid,rgba(127,127,127,.14));}',
      '.dspo-body{overflow:auto;min-height:0;display:flex;flex-direction:column;gap:12px;padding-right:2px;}',
      '.dspo-q{display:flex;flex-direction:column;gap:6px;}',
      '.dspo-q-label{font-size:12.5px;color:var(--dsw-alias-label-primary,CanvasText);}',
      '.dspo-q-hint{font-size:11px;color:var(--dsw-alias-label-tertiary,currentColor);}',
      '.dspo-chips{display:flex;flex-wrap:wrap;gap:6px;}',
      '.dspo-chip{padding:4px 10px;border-radius:999px;cursor:pointer;font:inherit;font-size:12px;',
      'border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.32));',
      'background:transparent;color:var(--dsw-alias-label-primary,CanvasText);}',
      '.dspo-chip[data-on=true]{background:var(--dsw-alias-state-business-primary,#4c6ef5);border-color:transparent;',
      'color:var(--dsw-alias-label-on-color,#fff);}',
      '.dspo-input{width:100%;padding:6px 8px;border-radius:8px;font:inherit;font-size:12.5px;',
      'border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.32));',
      'background:transparent;color:inherit;}',
      '.dspo-foot{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;align-items:center;}',
      '.dspo-act{padding:6px 12px;border-radius:8px;cursor:pointer;font:inherit;font-size:12.5px;',
      'border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.32));background:transparent;color:inherit;}',
      '.dspo-act:hover{background:var(--dsw-alias-interactive-bg-hover-solid,rgba(127,127,127,.14));}',
      '.dspo-act[data-primary=true]{background:var(--dsw-alias-state-business-primary,#4c6ef5);border-color:transparent;',
      'color:var(--dsw-alias-label-on-color,#fff);}',
      '.dspo-act[data-primary=true]:hover{filter:brightness(1.06);}',
      '.dspo-cols{display:grid;grid-template-columns:1fr 1fr;gap:10px;min-height:0;}',
      '.dspo-col{display:flex;flex-direction:column;gap:4px;min-width:0;}',
      '.dspo-col-title{font-size:11px;letter-spacing:.04em;text-transform:uppercase;',
      'color:var(--dsw-alias-label-tertiary,currentColor);}',
      '.dspo-pre{margin:0;max-height:34vh;overflow:auto;padding:8px;border-radius:8px;',
      'font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11.5px;line-height:1.45;',
      'white-space:pre-wrap;overflow-wrap:anywhere;',
      'background:var(--dsw-alias-fill-secondary,rgba(127,127,127,.08));}',
      '.dspo-line{display:block;}',
      '.dspo-line[data-t=add]{background:rgba(47,158,68,.16);}',
      '.dspo-line[data-t=del]{background:rgba(217,72,15,.12);opacity:.72;}',
      '.dspo-note{font-size:12px;color:var(--dsw-alias-label-tertiary,currentColor);}',
      '.dspo-warn{font-size:12px;color:var(--dsw-alias-state-error-primary,#d9480f);}',
      '.dspo-field{display:flex;flex-direction:column;gap:4px;min-width:0;}',
      '.dspo-field-label{font-size:12px;color:var(--dsw-alias-label-secondary,currentColor);}',
      '.dspo-row{display:flex;gap:8px;}',
      '.dspo-row>.dspo-field{flex:1;min-width:0;}',
      '.dspo-check{display:flex;align-items:center;gap:6px;font-size:12.5px;}',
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
          fill: 'none', stroke: 'currentColor', strokeWidth: 1.6,
          strokeLinecap: 'round', strokeLinejoin: 'round', d: 'M3.2 4.4v3.2h3.2',
        }),
        h('path', {
          fill: 'none', stroke: 'currentColor', strokeWidth: 1.6,
          strokeLinecap: 'round', d: 'M3.5 7.4a5 5 0 1 1 1.3 4.6',
        }))
    }

    function GearIcon() {
      return h('svg', { viewBox: '0 0 16 16', width: 14, height: 14, 'aria-hidden': true },
        h('path', {
          fill: 'none', stroke: 'currentColor', strokeWidth: 1.4,
          d: 'M8 10.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4z',
        }),
        h('path', {
          fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinejoin: 'round',
          d: 'M6.6 1.8h2.8l.3 1.5c.5.2 1 .5 1.4.8l1.4-.6 1.4 2.4-1.2 1c.1.3.1.6.1.9s0 .6-.1.9l1.2 1-1.4 2.4-1.4-.6c-.4.3-.9.6-1.4.8l-.3 1.5H6.6l-.3-1.5c-.5-.2-1-.5-1.4-.8l-1.4.6-1.4-2.4 1.2-1c-.1-.3-.1-.6-.1-.9s0-.6.1-.9l-1.2-1 1.4-2.4 1.4.6c.4-.3.9-.6 1.4-.8z',
        }))
    }

    /**
     * Line-level diff of two texts, good enough to show what changed without a
     * diff library. Falls back to "everything is new" on very large inputs.
     * @param before - original text.
     * @param after - rewritten text.
     * @returns ordered rows tagged `same`, `del`, or `add`.
     */
    function diffLines(before, after) {
      const left = String(before).split('\n')
      const right = String(after).split('\n')
      if (left.length * right.length > 160000) {
        return right.map(text => ({ type: 'add', text }))
      }
      const rows = []
      const table = Array.from({ length: left.length + 1 }, () => new Uint32Array(right.length + 1))
      for (let i = left.length - 1; i >= 0; i -= 1) {
        for (let j = right.length - 1; j >= 0; j -= 1) {
          table[i][j] = left[i] === right[j]
            ? table[i + 1][j + 1] + 1
            : Math.max(table[i + 1][j], table[i][j + 1])
        }
      }
      let i = 0
      let j = 0
      while (i < left.length && j < right.length) {
        if (left[i] === right[j]) {
          rows.push({ type: 'same', text: left[i] })
          i += 1
          j += 1
        } else if (table[i + 1][j] >= table[i][j + 1]) {
          rows.push({ type: 'del', text: left[i] })
          i += 1
        } else {
          rows.push({ type: 'add', text: right[j] })
          j += 1
        }
      }
      while (i < left.length) {
        rows.push({ type: 'del', text: left[i] })
        i += 1
      }
      while (j < right.length) {
        rows.push({ type: 'add', text: right[j] })
        j += 1
      }
      return rows
    }

    /**
     * Fixed-position card anchored above the composer button. The Conversation
     * shell requires fixed overlays from an input slot to leave the composer's
     * paint containment, so this renders through a portal onto `document.body`.
     * @param props - children, anchor element ref, label, and close callback.
     */
    function Panel(props) {
      const { anchor, label, onClose, children } = props
      const [box, setBox] = React.useState(null)

      React.useLayoutEffect(() => {
        const measure = () => {
          const width = Math.min(560, Math.max(280, window.innerWidth - 24))
          const node = anchor?.current
          let left = Math.max(12, Math.min((window.innerWidth - width) / 2, window.innerWidth - width - 12))
          let bottom = 120
          if (node !== null && node !== undefined && typeof node.getBoundingClientRect === 'function') {
            const rect = node.getBoundingClientRect()
            if (rect.width > 0 && rect.height > 0) {
              left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12))
              bottom = Math.max(12, window.innerHeight - rect.top + 10)
            }
          }
          setBox({ left, bottom, width })
        }
        measure()
        window.addEventListener('resize', measure)
        return () => { window.removeEventListener('resize', measure) }
      }, [anchor])

      React.useEffect(() => {
        const onKey = event => {
          if (event.key === 'Escape') {
            event.stopPropagation()
            onClose()
          }
        }
        window.addEventListener('keydown', onKey, true)
        return () => { window.removeEventListener('keydown', onKey, true) }
      }, [onClose])

      const style = box === null
        ? {
          left: '50%',
          bottom: 120,
          width: Math.min(560, Math.max(280, window.innerWidth - 24)),
          transform: 'translateX(-50%)',
        }
        : { left: box.left, bottom: box.bottom, width: box.width }

      const card = h('div', { className: 'dspo-card', style, role: 'dialog', 'aria-label': label },
        h('style', null, CSS),
        children,
      )

      if (createPortal !== null && typeof document !== 'undefined') return createPortal(card, document.body)
      return card
    }

    /** Card header with a close control. */
    function CardHead(props) {
      return h('div', { className: 'dspo-head' },
        h('span', { className: 'dspo-head-title' }, props.title),
        h('button', {
          type: 'button',
          className: 'dspo-x',
          'aria-label': props.closeLabel,
          title: props.closeLabel,
          onClick: props.onClose,
        }, '\u00d7'),
      )
    }

    /**
     * Composer control that asks a few questions, then shows the rewrite for
     * review. It never overwrites text the user typed while a rewrite was
     * running: the result waits in the panel until it is applied.
     * @param props - composer entry props plus the injected operations.
     */
    function PromptOptimizer(props) {
      const { sessionId, useInput, inputActions, optimize, configure, t } = props
      const copy = React.useCallback((key, vars) => {
        const raw = typeof t === 'function' ? t(key, vars) : key
        if (vars === undefined || typeof raw !== 'string') return raw
        return Object.entries(vars).reduce(
          (text, [name, value]) => text.split(`{${name}}`).join(String(value)),
          raw,
        )
      }, [t])

      const draftSource = useInput(state => state.draft)
      const occurrences = useInput(state => state.occurrences)
      const submitting = useInput(state => state.phase !== 'plain' && state.phase !== 'claimed')
      const draft = typeof draftSource === 'string' ? draftSource : ''
      const sessionKey = sessionId === undefined || sessionId === null ? undefined : String(sessionId)

      const [busy, setBusy] = React.useState(null)
      const [notice, setNotice] = React.useState(null)
      const [error, setError] = React.useState(null)
      const [panel, setPanel] = React.useState(null)
      const [answers, setAnswers] = React.useState({})
      const [undoText, setUndoText] = React.useState(null)
      const [showSettings, setShowSettings] = React.useState(false)

      const anchor = React.useRef(null)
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

      // A pending panel and a restore point belong to one Session's draft.
      React.useEffect(() => {
        setUndoText(null)
        setPanel(null)
        setAnswers({})
        setNotice(null)
        setError(null)
        controller.current?.abort()
        setBusy(null)
      }, [sessionId])

      // A successful rewrite leaves one chance to go back; the first edit ends it.
      React.useEffect(() => {
        if (undoText !== null && optimizedText.current !== null && draft !== optimizedText.current) {
          setUndoText(null)
        }
      }, [draft, undoText])

      React.useEffect(() => {
        if (notice === null || notice.sticky === true) return undefined
        const timer = setTimeout(() => {
          setNotice(current => (current === notice ? null : current))
        }, notice.kind === 'success' ? 6000 : 12000)
        return () => { clearTimeout(timer) }
      }, [notice])

      const blockedReason = submitting ? copy('locked')
        : draft.trim() === '' ? copy('empty')
          : null

      /** Freeze the draft and its reference spans, ignoring surrounding space. */
      const captureDraft = () => {
        const raw = draft
        const lead = raw.length - raw.trimStart().length
        const text = raw.trim()
        const refs = []
        for (const occurrence of Array.isArray(occurrences) ? occurrences : []) {
          const offset = occurrence.offset - lead
          if (offset < 0 || offset + occurrence.length > text.length) continue
          refs.push({ offset, length: occurrence.length, text: occurrence.clipboardText })
        }
        return { raw, text, refs }
      }

      const reportFailure = (failure) => {
        const code = typeof failure?.code === 'string' ? failure.code : ''
        const key = FAILURE_COPY[code]
        setError({
          text: copy(typeof key === 'string' ? key : 'failed'),
          detail: failure instanceof Error ? failure.message : String(failure ?? ''),
        })
      }

      /** Phase two: rewrite with whatever the user answered. */
      const runRewrite = async (snapshot, answerRows, abort) => {
        if (!mounted.current || abort.signal.aborted) return
        setBusy('rewrite')
        setPanel(null)
        const result = await optimize({
          mode: 'rewrite',
          text: snapshot.text,
          refs: snapshot.refs,
          answers: answerRows,
          sessionId: sessionKey,
        }, abort.signal)
        if (!mounted.current || abort.signal.aborted) return
        const after = typeof result?.text === 'string' ? result.text.trim() : ''
        if (after === '') throw coded('prompt-optimizer/empty-result')
        setPanel({
          kind: 'compare',
          snapshot,
          before: snapshot.text,
          after,
          refs: snapshot.refs.length,
          warnings: Array.isArray(result?.warnings) ? result.warnings : [],
        })
        setBusy(null)
      }

      /** Phase one: ask for questions, or go straight to the rewrite. */
      const start = async () => {
        if (busy !== null) {
          controller.current?.abort()
          return
        }
        if (blockedReason !== null) {
          setNotice({ kind: 'hint', text: blockedReason })
          return
        }
        const snapshot = captureDraft()
        controller.current?.abort()
        const abort = new AbortController()
        controller.current = abort
        setError(null)
        setNotice(null)
        setPanel(null)
        setAnswers({})
        setBusy('clarify')
        try {
          const result = await optimize({
            mode: 'clarify',
            text: snapshot.text,
            refs: snapshot.refs,
            sessionId: sessionKey,
          }, abort.signal)
          if (!mounted.current || abort.signal.aborted) return
          const questions = Array.isArray(result?.questions) ? result.questions : []
          if (questions.length === 0) {
            await runRewrite(snapshot, [], abort)
            return
          }
          setPanel({ kind: 'clarify', snapshot, questions })
        } catch (failure) {
          if (!mounted.current || abort.signal.aborted) return
          reportFailure(failure)
        } finally {
          if (mounted.current) setBusy(null)
          if (controller.current === abort) controller.current = null
        }
      }

      /** Submit the clarification answers. */
      const submitAnswers = () => {
        if (panel === null || panel.kind !== 'clarify') return
        const rows = []
        for (const question of panel.questions) {
          const entry = answers[question.id] ?? { picked: [], text: '' }
          const picked = Array.isArray(entry.picked) ? entry.picked : []
          const text = typeof entry.text === 'string' ? entry.text : ''
          if (picked.length === 0 && text.trim() === '') continue
          rows.push({ ask: question.ask, picked, text })
        }
        const abort = new AbortController()
        controller.current = abort
        setBusy('rewrite')
        runRewrite(panel.snapshot, rows, abort).catch(failure => {
          if (!mounted.current || abort.signal.aborted) return
          setBusy(null)
          reportFailure(failure)
        }).finally(() => {
          if (controller.current === abort) controller.current = null
        })
      }

      /** Skip the questions and rewrite immediately. */
      const skipQuestions = () => {
        if (panel === null || panel.kind !== 'clarify') return
        const abort = new AbortController()
        controller.current = abort
        setBusy('rewrite')
        runRewrite(panel.snapshot, [], abort).catch(failure => {
          if (!mounted.current || abort.signal.aborted) return
          setBusy(null)
          reportFailure(failure)
        }).finally(() => {
          if (controller.current === abort) controller.current = null
        })
      }

      const applyResult = () => {
        if (panel === null || panel.kind !== 'compare') return
        const previous = draftRef.current
        inputActions.setDraft(panel.after)
        optimizedText.current = panel.after
        setUndoText(previous)
        setPanel(null)
        setNotice({ kind: 'success', text: copy('optimized') })
      }

      const restore = () => {
        if (undoText === null) return
        inputActions.setDraft(undoText)
        optimizedText.current = null
        setUndoText(null)
        setNotice(null)
      }

      const keepFocus = event => { event.preventDefault() }
      const disabled = busy === null ? blockedReason !== null : false
      const label = busy !== null ? copy('cancel') : copy('optimize')
      const status = busy !== null
        ? { kind: 'hint', text: busy === 'clarify' ? copy('thinking') : copy('busy') }
        : notice ?? (error === null ? null : { kind: 'error', text: error.text })

      const selectOption = (question, option) => {
        setAnswers(current => {
          const previous = current[question.id] ?? { picked: [], text: '' }
          const has = previous.picked.includes(option)
          const picked = question.multiple === false
            ? (has ? [] : [option])
            : (has ? previous.picked.filter(item => item !== option) : [...previous.picked, option])
          return { ...current, [question.id]: { ...previous, picked } }
        })
      }

      const writeAnswer = (question, text) => {
        setAnswers(current => {
          const previous = current[question.id] ?? { picked: [], text: '' }
          return { ...current, [question.id]: { ...previous, text } }
        })
      }

      /** One clarification question: chips (multi or single) plus free text. */
      const renderQuestion = question => {
        const entry = answers[question.id] ?? { picked: [], text: '' }
        const picked = Array.isArray(entry.picked) ? entry.picked : []
        return h('div', { className: 'dspo-q', key: question.id },
          h('div', { className: 'dspo-q-label' },
            question.ask,
            question.multiple === false ? null : h('span', { className: 'dspo-q-hint' }, ` · ${copy('multi')}`),
          ),
          question.options.length === 0 ? null : h('div', { className: 'dspo-chips' },
            question.options.map(option => h('button', {
              key: option,
              type: 'button',
              className: 'dspo-chip',
              'data-on': picked.includes(option) ? 'true' : 'false',
              'aria-pressed': picked.includes(option) ? 'true' : 'false',
              onClick: () => { selectOption(question, option) },
            }, option)),
          ),
          question.custom === false ? null : h('input', {
            className: 'dspo-input',
            type: 'text',
            value: typeof entry.text === 'string' ? entry.text : '',
            placeholder: copy('customPlaceholder'),
            'aria-label': question.ask,
            onChange: event => { writeAnswer(question, event.target.value) },
          }),
        )
      }

      return h('div', { className: 'dspo-root', ref: anchor },
        h('style', null, CSS),
        h('button', {
          type: 'button',
          className: 'dspo-btn',
          'aria-label': label,
          'aria-disabled': disabled ? 'true' : undefined,
          'aria-busy': busy !== null ? 'true' : undefined,
          'data-busy': busy !== null ? '' : undefined,
          title: busy !== null ? copy('cancel') : (blockedReason ?? copy('optimizeHint')),
          onMouseDown: keepFocus,
          onClick: () => { void start() },
        }, busy !== null ? h(SpinnerIcon) : h(SparkleIcon)),
        undoText === null ? null : h('button', {
          type: 'button',
          className: 'dspo-btn dspo-undo',
          'aria-label': copy('undo'),
          title: copy('undo'),
          disabled: busy !== null,
          onMouseDown: keepFocus,
          onClick: restore,
        }, h(UndoIcon)),
        h('button', {
          type: 'button',
          className: 'dspo-btn dspo-ghost',
          'aria-label': copy('settings'),
          title: copy('settings'),
          onMouseDown: keepFocus,
          onClick: () => { setShowSettings(true) },
        }, h(GearIcon)),
        status === null ? null : h('span', {
          className: 'dspo-status',
          role: 'status',
          'data-kind': status.kind,
          title: error?.detail ?? undefined,
        }, status.text),
        status === null || status.kind !== 'error' ? null : h('button', {
          type: 'button',
          className: 'dspo-detail',
          onClick: () => { setPanel({ kind: 'error' }) },
        }, copy('detail')),

        panel !== null && panel.kind === 'clarify' ? h(Panel, {
          anchor,
          label: copy('clarifyTitle'),
          onClose: () => { setPanel(null) },
        },
          h(CardHead, { title: copy('clarifyTitle'), closeLabel: copy('close'), onClose: () => { setPanel(null) } }),
          h('div', { className: 'dspo-note' }, copy('clarifyHint')),
          h('div', { className: 'dspo-body' },
            panel.questions.map(renderQuestion),
          ),
          h('div', { className: 'dspo-foot' },
            h('button', {
              type: 'button',
              className: 'dspo-act',
              onClick: skipQuestions,
            }, copy('clarifySkip')),
            h('button', {
              type: 'button',
              className: 'dspo-act',
              'data-primary': 'true',
              onClick: submitAnswers,
            }, copy('clarifyGo')),
          ),
        ) : null,

        panel !== null && panel.kind === 'compare' ? h(Panel, {
          anchor,
          label: copy('compareTitle'),
          onClose: () => { setPanel(null) },
        },
          h(CardHead, { title: copy('compareTitle'), closeLabel: copy('close'), onClose: () => { setPanel(null) } }),
          panel.refs > 0 ? h('div', { className: 'dspo-note' }, copy('refsNote', { n: panel.refs })) : null,
          panel.warnings.length === 0 ? null : h('div', { className: 'dspo-warn' }, panel.warnings.join(' ')),
          h('div', { className: 'dspo-cols' },
            h('div', { className: 'dspo-col' },
              h('div', { className: 'dspo-col-title' }, copy('compareBefore')),
              h('pre', { className: 'dspo-pre' }, panel.before),
            ),
            h('div', { className: 'dspo-col' },
              h('div', { className: 'dspo-col-title' }, copy('compareAfter')),
              h('pre', { className: 'dspo-pre' },
                diffLines(panel.before, panel.after).map((row, index) => h('span', {
                  key: index,
                  className: 'dspo-line',
                  'data-t': row.type,
                }, `${row.type === 'add' ? '+ ' : row.type === 'del' ? '- ' : '  '}${row.text}\n`)),
              ),
            ),
          ),
          h('div', { className: 'dspo-note' }, copy('compareHint')),
          h('div', { className: 'dspo-foot' },
            h('button', { type: 'button', className: 'dspo-act', onClick: () => { setPanel(null) } }, copy('close')),
            h('button', {
              type: 'button',
              className: 'dspo-act',
              'data-primary': 'true',
              onClick: applyResult,
            }, copy('compareApply')),
          ),
        ) : null,

        panel !== null && panel.kind === 'error' ? h(Panel, {
          anchor,
          label: copy('detailTitle'),
          onClose: () => { setPanel(null) },
        },
          h(CardHead, { title: copy('detailTitle'), closeLabel: copy('close'), onClose: () => { setPanel(null) } }),
          h('pre', { className: 'dspo-pre' }, error?.detail ?? ''),
          h('div', { className: 'dspo-foot' },
            h('button', { type: 'button', className: 'dspo-act', onClick: () => { setPanel(null) } }, copy('close')),
          ),
        ) : null,

        showSettings ? h(SettingsCard, {
          anchor,
          t: copy,
          configure,
          onClose: () => { setShowSettings(false) },
        }) : null,
      )
    }

    /**
     * Settings card: reads the row's current configuration and writes the
     * changed keys back through the Host's config editor.
     * @param props - anchor, translator, the configure operation, and close.
     */
    function SettingsCard(props) {
      const { anchor, t, configure, onClose } = props
      const [state, setState] = React.useState({ status: 'loading', settings: null, error: '' })
      const [saving, setSaving] = React.useState(false)
      const [saved, setSaved] = React.useState(false)

      React.useEffect(() => {
        let live = true
        configure({ action: 'read' })
          .then(result => {
            if (!live) return
            if (result?.settings === undefined) {
              setState({ status: 'error', settings: null, error: t('unavailable') })
              return
            }
            setState({ status: 'ready', settings: result.settings, error: '' })
          })
          .catch(failure => {
            if (!live) return
            setState({
              status: 'error',
              settings: null,
              error: failure instanceof Error ? failure.message : String(failure),
            })
          })
        return () => { live = false }
      }, [configure, t])

      const edit = (key, value) => {
        setState(current => current.settings === null ? current : ({
          ...current,
          settings: { ...current.settings, [key]: value },
        }))
      }

      const save = async () => {
        if (state.settings === null) return
        setSaving(true)
        setSaved(false)
        try {
          await configure({ action: 'save', config: state.settings })
          setSaved(true)
        } catch (failure) {
          setState(current => ({
            ...current,
            error: failure instanceof Error ? failure.message : String(failure),
          }))
        } finally {
          setSaving(false)
        }
      }

      const settings = state.settings
      return h(Panel, { anchor, label: t('settingsTitle'), onClose },
        h(CardHead, { title: t('settingsTitle'), closeLabel: t('close'), onClose }),
        state.status === 'loading' ? h('div', { className: 'dspo-note' }, '\u2026') : null,
        state.error === '' ? null : h('div', { className: 'dspo-warn' }, state.error),
        settings === null ? null : h('div', { className: 'dspo-body' },
          h('div', { className: 'dspo-row' },
            h('label', { className: 'dspo-field' },
              h('span', { className: 'dspo-field-label' }, t('settingMaxInput')),
              h('input', {
                className: 'dspo-input',
                type: 'number',
                min: 1,
                value: settings.maxInputChars,
                onChange: event => { edit('maxInputChars', Number(event.target.value)) },
              }),
            ),
            h('label', { className: 'dspo-field' },
              h('span', { className: 'dspo-field-label' }, t('settingMaxOutput')),
              h('input', {
                className: 'dspo-input',
                type: 'number',
                min: 1,
                value: settings.maxOutputTokens,
                onChange: event => { edit('maxOutputTokens', Number(event.target.value)) },
              }),
            ),
          ),
          h('div', { className: 'dspo-row' },
            h('label', { className: 'dspo-field' },
              h('span', { className: 'dspo-field-label' }, t('settingTimeout')),
              h('input', {
                className: 'dspo-input',
                type: 'number',
                min: 1000,
                step: 1000,
                value: settings.timeoutMs,
                onChange: event => { edit('timeoutMs', Number(event.target.value)) },
              }),
            ),
          ),
          h('label', { className: 'dspo-check' },
            h('input', {
              type: 'checkbox',
              checked: settings.clarify === true,
              onChange: event => { edit('clarify', event.target.checked) },
            }),
            h('span', null, t('settingClarify')),
          ),
          h('label', { className: 'dspo-field' },
            h('span', { className: 'dspo-field-label' }, t('settingProvider')),
            h('input', {
              className: 'dspo-input',
              type: 'text',
              value: settings.provider ?? '',
              onChange: event => { edit('provider', event.target.value) },
            }),
          ),
          h('label', { className: 'dspo-field' },
            h('span', { className: 'dspo-field-label' }, t('settingModel')),
            h('input', {
              className: 'dspo-input',
              type: 'text',
              value: settings.model ?? '',
              onChange: event => { edit('model', event.target.value) },
            }),
          ),
          h('div', { className: 'dspo-note' }, t('configHint')),
        ),
        h('div', { className: 'dspo-foot' },
          saved ? h('span', { className: 'dspo-note' }, t('saved')) : null,
          h('button', { type: 'button', className: 'dspo-act', onClick: onClose }, t('close')),
          h('button', {
            type: 'button',
            className: 'dspo-act',
            'data-primary': 'true',
            disabled: saving || settings === null,
            onClick: () => { void save() },
          }, saving ? t('saving') : t('save')),
        ),
      )
    }

    /** Attach a stable failure code, which the entry maps back to local copy. */
    function coded(code, message) {
      const failure = new Error(message ?? code)
      failure.code = code
      return failure
    }

    /**
     * Client half: mounts the composer control and forwards calls to the Host
     * over the shared API channel.
     * @param ctx - client Cordis context.
     */
    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { zh, en }))

      /** Ask the Host for one phase; rejects with a coded failure. */
      const optimize = async (payload, signal) => {
        const connection = ctx.get('connection')
        if (connection?.rpc?.call === undefined) throw coded('prompt-optimizer/unavailable')
        let result
        try {
          result = await connection.rpc.call(CHANNEL, ENDPOINT, payload, signal)
        } catch (failure) {
          if (signal?.aborted === true) throw failure
          const message = failure instanceof Error ? failure.message : String(failure)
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

      /** Read or save this row's configuration. */
      const configure = async (payload) => {
        const connection = ctx.get('connection')
        if (connection?.rpc?.call === undefined) throw coded('prompt-optimizer/unavailable')
        const result = await connection.rpc.call(CHANNEL, CONFIG_ENDPOINT, payload)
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
        inject: () => ({ optimize, configure }),
      }, PromptOptimizer))
    }

    return {
      inject: ['slots', 'locale'],
      apply,
    }
  },
})