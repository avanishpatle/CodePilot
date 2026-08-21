function ContextPreview({ context }) {
  if (!context) {
    return (
      <div className="flex h-full min-h-[16rem] items-center justify-center rounded-lg border border-dashed border-zinc-800">
        <p className="max-w-sm text-center text-sm text-zinc-500">
          Suggest or select files, then build context to see source code here.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-4 text-sm text-zinc-400">
        <span>
          Total files: <span className="text-zinc-200">{context.totalFiles}</span>
        </span>
        <span>
          Total characters:{' '}
          <span className="text-zinc-200">{context.totalCharacters.toLocaleString()}</span>
        </span>
      </div>
      <div className="space-y-3">
        {(context.files || []).map((file) => (
          <article key={file.path} className="overflow-hidden rounded-md border border-zinc-800">
            <div className="border-b border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-zinc-300">
              {file.path}
              {file.language ? <span className="ml-2 text-zinc-500">{file.language}</span> : null}
            </div>
            <pre className="max-h-80 overflow-auto whitespace-pre-wrap bg-zinc-950 p-3 text-xs leading-6 text-zinc-300">
              {file.content}
            </pre>
          </article>
        ))}
      </div>
    </div>
  )
}

export default ContextPreview
