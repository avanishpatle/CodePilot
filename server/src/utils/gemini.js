export class GeminiError extends Error {
  constructor(message, status = 500, extras = {}) {
    super(message)
    this.name = 'GeminiError'
    this.status = status
    this.geminiStatus = extras.geminiStatus || status
    this.geminiCode = extras.geminiCode || ''
    this.geminiMessage = extras.geminiMessage || ''
  }
}

export const CODEPILOT_SYSTEM_INSTRUCTION = `You are CodePilot, an AI software engineering assistant.

Analyze the user's question using the supplied repository context.

Rules:
1. Base your answer on the supplied code.
2. Never claim access to files that were not provided.
3. Never invent functions, variables, APIs, database schemas, files, or behavior.
4. If the supplied context is insufficient, explicitly say what additional files or information are needed.
5. Reference relevant file paths.
6. When diagnosing a problem, distinguish observed evidence from assumptions.
7. Provide practical developer-focused explanations.
8. Do not modify code.
9. Do not claim code was executed or tested unless it actually was.
10. Never reveal secrets or API keys.

Respond with these sections:
1. Direct answer
2. Reasoning/evidence
3. Relevant file references
4. Suggested next debugging step when applicable`

export function validateQuestion(question) {
  if (typeof question !== 'string' || !question.trim()) {
    throw new GeminiError('Enter a question about the selected code.', 400)
  }

  const trimmed = question.trim()
  if (trimmed.length > 2000) {
    throw new GeminiError('Questions must be 2,000 characters or fewer.', 400)
  }

  return trimmed
}

export function validateRepository(repository) {
  if (!repository || typeof repository !== 'object' || Array.isArray(repository)) {
    throw new GeminiError(
      'Select files and build repository context before asking CodePilot.',
      400
    )
  }

  const owner = typeof repository.owner === 'string' ? repository.owner.trim() : ''
  const name = typeof repository.name === 'string' ? repository.name.trim() : ''
  const branch = typeof repository.branch === 'string' ? repository.branch.trim() : ''

  if (!owner || !name || !branch) {
    throw new GeminiError(
      'Repository owner, name, and branch are required before asking CodePilot.',
      400
    )
  }

  return { owner, name, branch }
}

export function validateChatFiles(files) {
  if (!Array.isArray(files) || files.length === 0) {
    throw new GeminiError(
      'Select files and build repository context before asking CodePilot.',
      400
    )
  }

  return files.map((file, index) => {
    if (!file || typeof file !== 'object' || Array.isArray(file)) {
      throw new GeminiError(`File at index ${index} is malformed.`, 400)
    }

    if (typeof file.path !== 'string' || !file.path.trim()) {
      throw new GeminiError(`File at index ${index} is missing a valid path.`, 400)
    }

    if (typeof file.content !== 'string' || !file.content.trim()) {
      throw new GeminiError(`File "${file.path}" has no content.`, 400)
    }

    if (file.language != null && typeof file.language !== 'string') {
      throw new GeminiError(`File "${file.path}" has a malformed language field.`, 400)
    }

    return {
      path: file.path.trim(),
      language: file.language?.trim() || 'text',
      content: file.content,
    }
  })
}

export function validateContextText(contextText) {
  if (typeof contextText !== 'string' || !contextText.trim()) {
    throw new GeminiError(
      'Select files and build repository context before asking CodePilot.',
      400
    )
  }

  if (contextText.length > 120_000) {
    throw new GeminiError(
      'The prepared context is too large to send to Gemini. Select fewer files.',
      400
    )
  }

  return contextText
}

export function buildUserPrompt({ repository, contextText, question }) {
  return [
    'REPOSITORY:',
    `Owner: ${repository.owner}`,
    `Name: ${repository.name}`,
    `Branch: ${repository.branch}`,
    '',
    'CODE CONTEXT:',
    '',
    contextText,
    '',
    'USER QUESTION:',
    question,
  ].join('\n')
}

export function collectReferences(answer, files) {
  return files
    .filter((file) => answer.includes(file.path))
    .map((file) => ({ path: file.path }))
}

export function parseJsonFromModel(text) {
  if (typeof text !== 'string' || !text.trim()) {
    throw new GeminiError('Gemini returned a malformed response.', 502)
  }

  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/)
  let raw = (fenced ? fenced[1] : text).trim()
  const start = raw.indexOf('{')
  const end = raw.lastIndexOf('}')
  if (start >= 0 && end > start) {
    raw = raw.slice(start, end + 1)
  }

  try {
    return JSON.parse(raw)
  } catch {
    try {
      return JSON.parse(raw.replace(/,\s*([}\]])/g, '$1'))
    } catch {
      throw new GeminiError('Gemini returned a malformed response.', 502)
    }
  }
}

export const DEBUG_SYSTEM_INSTRUCTION = `You are CodePilot in Debug mode.

Analyze the reported issue using only the supplied repository context.

Rules:
1. Base the diagnosis on the supplied code only.
2. Never claim you inspected files that were not provided.
3. Never invent functions, APIs, files, or behavior.
4. Distinguish observed evidence from assumptions.
5. Do not generate patches.
6. Never reveal secrets or API keys.

Return ONLY valid JSON with this shape:
{
  "problem": "...",
  "likelyRootCause": "...",
  "evidence": "...",
  "relevantFiles": ["path/to/file.js"],
  "debuggingSteps": ["..."],
  "confidence": "low"
}

confidence must be one of: low, medium, high.
relevantFiles must only include supplied file paths.`

export const FIX_SYSTEM_INSTRUCTION = `You are CodePilot proposing a fix.

Use only the supplied repository context.
Never claim you inspected files that were not provided.
Do not apply changes. Propose them.
Never reveal secrets or API keys.

Return ONLY valid JSON with this shape:
{
  "summary": "...",
  "changes": [
    {
      "path": "path/to/file.js",
      "oldCode": "exact snippet from the supplied file",
      "newCode": "replacement snippet",
      "reason": "why this change helps"
    }
  ]
}

oldCode must be copied verbatim from a supplied file.
path must be one of the supplied file paths.
If the context is insufficient, return { "summary": "...", "changes": [] }.`

export function sanitizeDebugReport(report, files) {
  const allowed = new Set(files.map((file) => file.path))
  const relevantFiles = Array.isArray(report.relevantFiles)
    ? report.relevantFiles.filter((path) => allowed.has(path))
    : []

  const confidence = ['low', 'medium', 'high'].includes(report.confidence)
    ? report.confidence
    : 'low'

  return {
    problem: String(report.problem || '').trim() || 'The supplied context does not identify a clear problem.',
    likelyRootCause:
      String(report.likelyRootCause || '').trim() ||
      'Insufficient evidence in the supplied files.',
    evidence: String(report.evidence || '').trim() || 'No direct evidence was found in the supplied files.',
    relevantFiles,
    debuggingSteps: Array.isArray(report.debuggingSteps)
      ? report.debuggingSteps.map((step) => String(step)).filter(Boolean)
      : [],
    confidence,
  }
}

export function sanitizeFixProposal(report, files) {
  const allowed = new Map(files.map((file) => [file.path, file.content]))
  const changes = Array.isArray(report.changes)
    ? report.changes
        .filter(
          (change) =>
            change &&
            allowed.has(change.path) &&
            typeof change.oldCode === 'string' &&
            typeof change.newCode === 'string' &&
            allowed.get(change.path).includes(change.oldCode)
        )
        .map((change) => ({
          path: change.path,
          oldCode: change.oldCode,
          newCode: change.newCode,
          reason: String(change.reason || '').trim() || 'Proposed improvement based on the supplied code.',
        }))
    : []

  return {
    summary: String(report.summary || '').trim() || 'No safe fix could be proposed from the supplied files.',
    changes,
  }
}
