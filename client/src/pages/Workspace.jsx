import { useRef, useState } from 'react'
import AppShell from '../components/AppShell.jsx'
import ChatPanel from '../components/ChatPanel.jsx'
import ContextPreview from '../components/ContextPreview.jsx'
import DiffViewer from '../components/DiffViewer.jsx'
import FileTree from '../components/FileTree.jsx'
import { sendChatMessage } from '../services/chat.js'
import { sendDebugReport } from '../services/debug.js'
import { generateFix, validateChanges } from '../services/fix.js'
import {
  buildRepositoryContext,
  getRepository,
  rankRelevantFiles,
} from '../services/github.js'

function applyChanges(context, changes) {
  const files = context.files.map((file) => {
    const change = changes.find((item) => item.path === file.path)
    if (!change) {
      return file
    }
    return {
      ...file,
      content: file.content.replace(change.oldCode, change.newCode),
    }
  })

  return {
    ...context,
    files,
    totalFiles: files.length,
    totalCharacters: files.reduce((sum, file) => sum + file.content.length, 0),
    text: files.map((file) => `--- FILE: ${file.path} ---\n${file.content}`).join('\n\n'),
  }
}

function Workspace() {
  const [url, setUrl] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [repository, setRepository] = useState(null)
  const [files, setFiles] = useState([])
  const [selectedPaths, setSelectedPaths] = useState([])
  const [suggestions, setSuggestions] = useState([])
  const [relevanceQuestion, setRelevanceQuestion] = useState('')
  const [relevanceLoading, setRelevanceLoading] = useState(false)
  const [relevanceError, setRelevanceError] = useState('')
  const [contextLoading, setContextLoading] = useState(false)
  const [contextError, setContextError] = useState('')
  const [context, setContext] = useState(null)
  const [skippedFiles, setSkippedFiles] = useState([])
  const [mode, setMode] = useState('ask')
  const [question, setQuestion] = useState('')
  const [chatLoading, setChatLoading] = useState(false)
  const [chatError, setChatError] = useState('')
  const [messages, setMessages] = useState([])
  const [debugReport, setDebugReport] = useState(null)
  const [fixLoading, setFixLoading] = useState(false)
  const [proposal, setProposal] = useState(null)
  const [acceptedChanges, setAcceptedChanges] = useState([])
  const [validation, setValidation] = useState(null)
  const [validationLoading, setValidationLoading] = useState(false)
  const askInFlight = useRef(false)
  const debugInFlight = useRef(false)
  const fixInFlight = useRef(false)

  const importStatus = loading ? 'loading' : error ? 'error' : repository ? 'ready' : 'empty'

  function repoPayload() {
    return {
      owner: repository.owner,
      name: repository.name,
      branch: repository.defaultBranch,
    }
  }

  function resetWorkspaceState() {
    setRepository(null)
    setFiles([])
    setSelectedPaths([])
    setSuggestions([])
    setRelevanceQuestion('')
    setRelevanceError('')
    setContext(null)
    setSkippedFiles([])
    setContextError('')
    setQuestion('')
    setChatError('')
    setMessages([])
    setDebugReport(null)
    setProposal(null)
    setAcceptedChanges([])
    setValidation(null)
  }

  async function handleImport(event) {
    event.preventDefault()
    setLoading(true)
    setError('')
    resetWorkspaceState()

    try {
      const result = await getRepository(url.trim())
      setRepository(result.repository)
      setFiles(result.files || [])
    } catch (err) {
      resetWorkspaceState()
      setError(err.message || 'Failed to import repository.')
    } finally {
      setLoading(false)
    }
  }

  function handleToggleFile(path) {
    setSelectedPaths((current) =>
      current.includes(path) ? current.filter((item) => item !== path) : [...current, path]
    )
  }

  async function handleSuggestFiles(event) {
    event.preventDefault()
    if (!files.length) {
      return
    }

    setRelevanceLoading(true)
    setRelevanceError('')

    try {
      const result = await rankRelevantFiles(relevanceQuestion, files)
      const nextSuggestions = result.suggestions || []
      setSuggestions(nextSuggestions)
      setSelectedPaths(nextSuggestions.map((item) => item.path))
      if (relevanceQuestion.trim() && !question.trim()) {
        setQuestion(relevanceQuestion.trim())
      }
    } catch (err) {
      setRelevanceError(err.message || 'Failed to rank relevant files.')
    } finally {
      setRelevanceLoading(false)
    }
  }

  async function handleBuildContext() {
    if (!repository) {
      return
    }

    setContextLoading(true)
    setContextError('')

    try {
      const packageJsons = files
        .filter((file) => file.type === 'file' && file.path.endsWith('package.json'))
        .filter((file) =>
          selectedPaths.some((path) => path.startsWith(file.path.replace(/package\.json$/, '')))
        )
        .map((file) => file.path)
      const result = await buildRepositoryContext(repository.url || url.trim(), [
        ...new Set([...selectedPaths, ...packageJsons]),
      ])
      setContext(result.context)
      setSkippedFiles(result.skipped || [])
      setChatError('')
    } catch (err) {
      setContext(null)
      setSkippedFiles([])
      setContextError(err.message || 'Failed to build context.')
    } finally {
      setContextLoading(false)
    }
  }

  async function handleAsk(event) {
    event.preventDefault()
    if (askInFlight.current || !context?.files?.length || !repository || !question.trim()) {
      return
    }

    const nextQuestion = question.trim()
    askInFlight.current = true
    setChatLoading(true)
    setChatError('')

    try {
      const result = await sendChatMessage({
        question: nextQuestion,
        repository: repoPayload(),
        files: context.files,
      })
      setMessages((current) => [
        ...current,
        {
          question: nextQuestion,
          answer: result.answer,
          references: result.references || [],
          source: result.source,
          fallbackNotice: result.fallbackNotice,
          fallbackReason: result.fallbackReason,
        },
      ])
      setQuestion('')
    } catch (err) {
      setChatError(err.message || 'Failed to get an answer from CodePilot.')
    } finally {
      askInFlight.current = false
      setChatLoading(false)
    }
  }

  async function handleDebug(event) {
    event.preventDefault()
    if (debugInFlight.current || !context?.files?.length || !repository || !question.trim()) {
      return
    }

    debugInFlight.current = true
    setChatLoading(true)
    setChatError('')

    try {
      const result = await sendDebugReport({
        question: question.trim(),
        errorMessage: question.trim(),
        repository: repoPayload(),
        files: context.files,
      })
      setDebugReport(result)
      setQuestion('')
    } catch (err) {
      setChatError(err.message || 'Failed to debug with CodePilot.')
    } finally {
      debugInFlight.current = false
      setChatLoading(false)
    }
  }

  async function handleGenerateFix() {
    if (fixInFlight.current || !context?.files?.length || !repository) {
      return
    }

    fixInFlight.current = true
    setFixLoading(true)
    setChatError('')

    try {
      const result = await generateFix({
        question:
          question.trim() ||
          debugReport?.problem ||
          messages.at(-1)?.question ||
          'Propose a focused fix for the current authentication issue.',
        repository: repoPayload(),
        files: context.files,
      })
      setProposal(result)
    } catch (err) {
      setChatError(err.message || 'Failed to generate a fix.')
    } finally {
      fixInFlight.current = false
      setFixLoading(false)
    }
  }

  function handleAcceptFix() {
    if (!proposal?.changes?.length || !context) {
      return
    }
    setContext(applyChanges(context, proposal.changes))
    setAcceptedChanges(proposal.changes)
    setProposal(null)
    setValidation(null)
  }

  function handleRejectFix() {
    setProposal(null)
  }

  async function handleValidate() {
    if (!context?.files?.length) {
      return
    }

    setValidationLoading(true)
    try {
      const result = await validateChanges({
        files: context.files,
        changes: acceptedChanges,
      })
      setValidation(result)
    } catch (err) {
      setValidation({
        success: false,
        message: err.message || 'Validation failed.',
        staticChecks: [],
        detectedScripts: [],
        wouldRun: [],
        executed: false,
      })
    } finally {
      setValidationLoading(false)
    }
  }

  return (
    <AppShell repository={repository} importStatus={importStatus}>
      <div className="flex min-h-0 flex-1">
        <aside className="flex w-80 shrink-0 flex-col border-r border-zinc-800 bg-zinc-900">
          <div className="border-b border-zinc-800 p-4">
            <h2 className="text-xs font-medium uppercase tracking-wide text-zinc-500">
              Repository
            </h2>
            <form className="mt-3 flex flex-col gap-2" onSubmit={handleImport}>
              <input
                type="text"
                value={url}
                onChange={(event) => setUrl(event.target.value)}
                placeholder="https://github.com/owner/repo"
                className="rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 outline-none placeholder:text-zinc-600 focus:border-zinc-500"
                disabled={loading}
                required
              />
              <button
                type="submit"
                disabled={loading || !url.trim()}
                className="rounded-md bg-zinc-100 px-3 py-2 text-sm font-medium text-zinc-950 disabled:opacity-50"
              >
                {loading ? 'Importing…' : 'Import Repository'}
              </button>
            </form>
            {loading && <p className="mt-2 text-xs text-zinc-400">Loading repository…</p>}
            {error && (
              <p className="mt-2 text-xs text-red-400" role="alert">
                {error}
              </p>
            )}
          </div>

          {repository && (
            <div className="flex min-h-0 flex-1 flex-col">
              <form className="border-b border-zinc-800 p-4" onSubmit={handleSuggestFiles}>
                <label className="text-xs uppercase tracking-wide text-zinc-500">
                  Find relevant files
                </label>
                <input
                  type="text"
                  value={relevanceQuestion}
                  onChange={(event) => setRelevanceQuestion(event.target.value)}
                  placeholder="Why might authentication fail?"
                  className="mt-2 w-full rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 outline-none"
                />
                <button
                  type="submit"
                  disabled={relevanceLoading || !relevanceQuestion.trim()}
                  className="mt-2 w-full rounded-md border border-zinc-700 px-3 py-2 text-sm text-zinc-200 disabled:opacity-50"
                >
                  {relevanceLoading ? 'Ranking…' : 'Suggest files'}
                </button>
                {relevanceError && (
                  <p className="mt-2 text-xs text-red-400">{relevanceError}</p>
                )}
                {suggestions.length > 0 && (
                  <div className="mt-3 space-y-2">
                    <p className="text-xs text-emerald-400">
                      Selected {suggestions.length} relevant file{suggestions.length === 1 ? '' : 's'}.
                    </p>
                    <ul className="max-h-40 space-y-2 overflow-auto text-xs text-zinc-400">
                      {suggestions.map((item) => (
                        <li key={item.path}>
                          <div className="text-zinc-200">{item.path}</div>
                          {item.reasons?.[0] ? (
                            <div className="text-zinc-500">{item.reasons[0]}</div>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </form>

              <div className="min-h-0 flex-1 overflow-auto p-4">
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-xs uppercase tracking-wide text-zinc-500">File tree</h3>
                  <span className="text-xs text-zinc-500">{selectedPaths.length} selected</span>
                </div>
                {contextError && (
                  <p className="mb-2 text-xs text-red-400">{contextError}</p>
                )}
                <FileTree
                  files={files}
                  selectedPaths={selectedPaths}
                  onToggleFile={handleToggleFile}
                  disabled={contextLoading}
                />
              </div>

              <div className="border-t border-zinc-800 p-4">
                <button
                  type="button"
                  onClick={handleBuildContext}
                  disabled={contextLoading || selectedPaths.length === 0}
                  className="w-full rounded-md bg-zinc-100 px-3 py-2 text-sm font-medium text-zinc-950 disabled:opacity-50"
                >
                  {contextLoading ? 'Building context…' : 'Build Context'}
                </button>
              </div>
            </div>
          )}
        </aside>

        <section className="flex min-w-0 flex-1 flex-col overflow-auto border-r border-zinc-800 p-4">
          {!repository && !loading && (
            <div className="flex h-full items-center justify-center rounded-lg border border-dashed border-zinc-800">
              <div className="max-w-md text-center">
                <h2 className="text-base font-medium text-zinc-100">No repository loaded</h2>
                <p className="mt-2 text-sm text-zinc-500">
                  Import a public GitHub repository to inspect code and ask CodePilot.
                </p>
              </div>
            </div>
          )}
          {loading && (
            <div className="flex h-full items-center justify-center text-sm text-zinc-500">
              Loading repository…
            </div>
          )}
          {repository && (
            <div className="space-y-4">
              {context && (
                <p className="text-xs text-emerald-400">
                  Context ready. Ask CodePilot is enabled.
                </p>
              )}
              {skippedFiles.length > 0 && (
                <p className="text-xs text-amber-400">
                  Skipped {skippedFiles.length} oversized or unsupported file
                  {skippedFiles.length === 1 ? '' : 's'}.
                </p>
              )}
              <ContextPreview context={context} />
              <DiffViewer
                proposal={proposal}
                onAccept={handleAcceptFix}
                onReject={handleRejectFix}
                disabled={fixLoading}
              />
              {acceptedChanges.length > 0 && (
                <div className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-4">
                  <div className="mb-2 flex items-center justify-between">
                    <h3 className="text-sm font-medium text-zinc-200">Validation</h3>
                    <button
                      type="button"
                      onClick={handleValidate}
                      disabled={validationLoading}
                      className="rounded-md border border-zinc-700 px-3 py-1.5 text-sm text-zinc-200 disabled:opacity-50"
                    >
                      {validationLoading ? 'Validating…' : 'Validate'}
                    </button>
                  </div>
                  {validation && (
                    <div className="space-y-2 text-sm text-zinc-400">
                      <p className="text-zinc-200">{validation.message}</p>
                      {validation.wouldRun?.length > 0 && (
                        <p>Would run: {validation.wouldRun.join(', ')}</p>
                      )}
                      <ul>
                        {(validation.staticChecks || []).map((check) => (
                          <li key={check.message} className={check.ok ? 'text-emerald-400' : 'text-amber-400'}>
                            {check.ok ? '✓' : '!'} {check.message}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </section>

        <aside className="flex min-h-0 w-[26rem] shrink-0 flex-col overflow-hidden bg-zinc-900 p-4">
          <h2 className="mb-3 text-xs font-medium uppercase tracking-wide text-zinc-500">
            CodePilot
          </h2>
          <ChatPanel
            mode={mode}
            onModeChange={setMode}
            hasContext={Boolean(context?.files?.length)}
            question={question}
            onQuestionChange={setQuestion}
            onAsk={handleAsk}
            onDebug={handleDebug}
            onGenerateFix={handleGenerateFix}
            loading={chatLoading}
            error={chatError}
            messages={messages}
            debugReport={debugReport}
            fixLoading={fixLoading}
          />
        </aside>
      </div>
    </AppShell>
  )
}

export default Workspace
