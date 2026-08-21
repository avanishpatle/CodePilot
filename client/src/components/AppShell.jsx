function AppShell({ children, repository, importStatus }) {
  const statusLabel = {
    empty: 'No repository',
    loading: 'Importing…',
    error: 'Import failed',
    ready: 'Imported',
  }[importStatus] || 'No repository'

  return (
    <div className="flex h-screen flex-col bg-zinc-950 text-zinc-200">
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-zinc-800 bg-zinc-900 px-6">
        <div className="flex items-center gap-6">
          <div>
            <div className="text-sm font-semibold tracking-wide text-zinc-100">
              CodePilot
            </div>
            <div className="text-xs text-zinc-500">Codebase intelligence</div>
          </div>
          <div className="text-sm text-zinc-300">
            {repository?.name || 'Workspace'}
            {repository?.defaultBranch ? (
              <span className="ml-2 text-xs text-zinc-500">{repository.defaultBranch}</span>
            ) : null}
          </div>
        </div>
        <div
          className={`text-xs ${
            importStatus === 'error'
              ? 'text-red-400'
              : importStatus === 'ready'
                ? 'text-emerald-400'
                : 'text-zinc-500'
          }`}
        >
          {statusLabel}
        </div>
      </header>
      <div className="flex min-h-0 flex-1">{children}</div>
    </div>
  )
}

export default AppShell
