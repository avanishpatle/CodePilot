function DiffBlock({ change }) {
  return (
    <div className="rounded-md border border-zinc-800 bg-zinc-950 p-3">
      <div className="text-xs font-medium text-zinc-300">{change.path}</div>
      <p className="mt-1 text-xs text-zinc-500">{change.reason}</p>
      <div className="mt-3 text-[11px] uppercase tracking-wide text-red-300">Removed</div>
      <pre className="mt-1 overflow-auto whitespace-pre-wrap rounded bg-red-950/40 p-2 text-xs text-red-200">
        {change.oldCode}
      </pre>
      <div className="mt-2 text-[11px] uppercase tracking-wide text-emerald-300">Added</div>
      <pre className="mt-1 overflow-auto whitespace-pre-wrap rounded bg-emerald-950/40 p-2 text-xs text-emerald-200">
        {change.newCode}
      </pre>
    </div>
  )
}

function DiffViewer({ proposal, onAccept, onReject, disabled }) {
  if (!proposal) {
    return null
  }

  return (
    <div className="space-y-3">
      {proposal.source === 'fallback' && (
        <div className="rounded-md border border-amber-800 bg-amber-950/40 px-3 py-2 text-xs text-amber-200">
          <div className="font-medium">Demo/Fallback response</div>
          <div>{proposal.fallbackNotice || 'Gemini was not used.'}</div>
        </div>
      )}
      <div>
        <h4 className="text-xs uppercase tracking-wide text-zinc-500">Proposed fix</h4>
        <p className="mt-1 text-sm text-zinc-200">{proposal.summary}</p>
      </div>
      {proposal.changes?.length ? (
        <div className="space-y-3">
          {proposal.changes.map((change) => (
            <DiffBlock key={`${change.path}-${change.reason}`} change={change} />
          ))}
        </div>
      ) : (
        <p className="text-sm text-zinc-500">No safe file changes were proposed.</p>
      )}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={onAccept}
          disabled={disabled || !proposal.changes?.length}
          className="rounded-md bg-zinc-100 px-3 py-2 text-sm font-medium text-zinc-950 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Accept Fix
        </button>
        <button
          type="button"
          onClick={onReject}
          disabled={disabled}
          className="rounded-md border border-zinc-700 px-3 py-2 text-sm text-zinc-200 disabled:opacity-50"
        >
          Reject Fix
        </button>
      </div>
    </div>
  )
}

export default DiffViewer
