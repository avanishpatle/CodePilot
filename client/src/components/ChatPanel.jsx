function FallbackBanner({ source, notice, reason }) {
  if (source !== 'fallback') {
    return null
  }

  return (
    <div className="rounded-md border border-amber-800 bg-amber-950/40 px-3 py-2 text-xs text-amber-200">
      <div className="font-medium">Demo/Fallback response</div>
      <div>{notice || 'Gemini was not used.'}</div>
      {reason ? <div className="mt-1 text-amber-300/80">{reason}</div> : null}
    </div>
  )
}

function DebugReport({ report }) {
  if (!report) {
    return null
  }

  return (
    <div className="space-y-3 rounded-md border border-zinc-800 bg-zinc-950 p-4 text-sm">
      <FallbackBanner
        source={report.source}
        notice={report.fallbackNotice}
        reason={report.fallbackReason}
      />
      <div>
        <div className="text-xs uppercase tracking-wide text-zinc-500">Problem</div>
        <p className="mt-1 text-zinc-200">{report.problem}</p>
      </div>
      <div>
        <div className="text-xs uppercase tracking-wide text-zinc-500">Likely root cause</div>
        <p className="mt-1 text-zinc-200">{report.likelyRootCause}</p>
      </div>
      <div>
        <div className="text-xs uppercase tracking-wide text-zinc-500">Evidence</div>
        <p className="mt-1 text-zinc-200">{report.evidence}</p>
      </div>
      <div>
        <div className="text-xs uppercase tracking-wide text-zinc-500">Relevant files</div>
        <ul className="mt-1 space-y-1 text-zinc-400">
          {(report.relevantFiles || []).map((path) => (
            <li key={path}>- {path}</li>
          ))}
        </ul>
      </div>
      <div>
        <div className="text-xs uppercase tracking-wide text-zinc-500">Debugging steps</div>
        <ol className="mt-1 list-decimal space-y-1 pl-4 text-zinc-300">
          {(report.debuggingSteps || []).map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </div>
      <div className="text-xs text-zinc-500">Confidence: {report.confidence}</div>
    </div>
  )
}

function ChatPanel({
  mode,
  onModeChange,
  hasContext,
  question,
  onQuestionChange,
  onAsk,
  onDebug,
  onGenerateFix,
  loading,
  error,
  messages,
  debugReport,
  fixLoading,
}) {
  const canSubmit = hasContext && question.trim() && !loading

  function handleKeyDown(event) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      if (canSubmit) {
        event.currentTarget.form?.requestSubmit()
      }
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="mb-3 flex gap-2">
        <button
          type="button"
          onClick={() => onModeChange('ask')}
          className={`rounded-md px-3 py-1.5 text-xs ${
            mode === 'ask' ? 'bg-zinc-100 text-zinc-950' : 'bg-zinc-800 text-zinc-400'
          }`}
        >
          Ask
        </button>
        <button
          type="button"
          onClick={() => onModeChange('debug')}
          className={`rounded-md px-3 py-1.5 text-xs ${
            mode === 'debug' ? 'bg-zinc-100 text-zinc-950' : 'bg-zinc-800 text-zinc-400'
          }`}
        >
          Debug
        </button>
      </div>

      {!hasContext && (
        <p className="mb-3 text-sm text-zinc-500">
          Select files and build repository context before asking CodePilot.
        </p>
      )}

      <div className="min-h-0 flex-1 space-y-3 overflow-auto">
        {messages.map((message, index) => (
          <div key={`${message.question}-${index}`} className="space-y-2">
            <div className="rounded-md border border-zinc-800 bg-zinc-950 p-3">
              <div className="text-xs uppercase tracking-wide text-zinc-500">User</div>
              <p className="mt-1 whitespace-pre-wrap text-sm text-zinc-200">{message.question}</p>
            </div>
            <div className="rounded-md border border-zinc-800 bg-zinc-950 p-3">
              <div className="text-xs uppercase tracking-wide text-zinc-500">CodePilot</div>
              <FallbackBanner
                source={message.source}
                notice={message.fallbackNotice}
                reason={message.fallbackReason}
              />
              <p className="mt-1 whitespace-pre-wrap text-sm text-zinc-200">{message.answer}</p>
              {message.references?.length > 0 && (
                <ul className="mt-2 space-y-1 text-xs text-zinc-500">
                  {message.references.map((reference) => (
                    <li key={reference.path}>- {reference.path}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        ))}
        <DebugReport report={debugReport} />
      </div>

      <form className="mt-3 space-y-3" onSubmit={mode === 'debug' ? onDebug : onAsk}>
        <textarea
          value={question}
          onChange={(event) => onQuestionChange(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={
            mode === 'debug'
              ? 'Debug this authentication issue: users receive 401 even with valid credentials.'
              : 'Why might authentication fail?'
          }
          rows={4}
          disabled={!hasContext || loading}
          className="w-full resize-y rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 outline-none placeholder:text-zinc-600 focus:border-zinc-500"
        />
        <div className="flex flex-wrap gap-2">
          <button
            type="submit"
            disabled={!canSubmit}
            className="rounded-md bg-zinc-100 px-3 py-2 text-sm font-medium text-zinc-950 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? 'Analyzing…' : mode === 'debug' ? 'Debug' : 'Ask CodePilot'}
          </button>
          <button
            type="button"
            onClick={onGenerateFix}
            disabled={!hasContext || loading || fixLoading}
            className="rounded-md border border-zinc-700 px-3 py-2 text-sm text-zinc-200 disabled:opacity-50"
          >
            {fixLoading ? 'Generating fix…' : 'Generate Fix'}
          </button>
        </div>
      </form>

      {loading && (
        <p className="mt-2 text-sm text-zinc-400">CodePilot is analyzing your code...</p>
      )}
      {error && (
        <p className="mt-2 text-sm text-red-400" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}

export default ChatPanel
