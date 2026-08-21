import { buildContextText } from '../utils/contextBuilder.js'
import {
  CODEPILOT_SYSTEM_INSTRUCTION,
  DEBUG_SYSTEM_INSTRUCTION,
  FIX_SYSTEM_INSTRUCTION,
  GeminiError,
  buildUserPrompt,
  collectReferences,
  parseJsonFromModel,
  sanitizeDebugReport,
  sanitizeFixProposal,
  validateChatFiles,
  validateContextText,
  validateQuestion,
  validateRepository,
} from '../utils/gemini.js'
import {
  buildFallbackChat,
  buildFallbackDebug,
  buildFallbackFix,
} from './fallbackService.js'

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models'
const REQUEST_TIMEOUT_MS = 45000
const RETRY_DELAY_MS = 800

const geminiCircuit = {
  open: false,
  status: null,
  code: '',
  message: '',
}

function getGeminiConfig() {
  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) {
    throw new GeminiError(
      'Gemini is not configured. Set GEMINI_API_KEY in the server environment.',
      503
    )
  }

  const requested = process.env.GEMINI_MODEL || 'gemini-3.6-flash'
  const retired = new Set(['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash'])
  const model = retired.has(requested) ? 'gemini-3.6-flash' : requested

  return {
    apiKey,
    model,
  }
}

function sanitizeGoogleMessage(message) {
  if (typeof message !== 'string') {
    return ''
  }

  return message.replace(/key[=:][^\s&]+/gi, '[redacted]').replace(/AIza[0-9A-Za-z_-]+/g, '[redacted]').slice(0, 280)
}

function forceFallbackMode() {
  return String(process.env.CODEPILOT_AI_MODE || '').toLowerCase() === 'fallback'
}

function fallbackReasonFromCircuit() {
  if (forceFallbackMode()) {
    return 'CODEPILOT_AI_MODE=fallback'
  }

  const status = geminiCircuit.status || 429
  const code = geminiCircuit.code ? `, ${geminiCircuit.code}` : ''
  return `Gemini unavailable (HTTP ${status}${code}). Using Demo/Fallback.`
}

function openCircuit(error) {
  geminiCircuit.open = true
  geminiCircuit.status = error.geminiStatus || error.status || 429
  geminiCircuit.code = error.geminiCode || ''
  geminiCircuit.message = error.geminiMessage || error.message || ''
}

function extractAnswer(payload) {
  const candidate = payload?.candidates?.[0]
  const parts = candidate?.content?.parts || []
  const text = parts
    .map((part) => part.text)
    .filter(Boolean)
    .join('\n')
    .trim()

  if (text) {
    return text
  }

  const blockReason = payload?.promptFeedback?.blockReason
  if (blockReason) {
    throw new GeminiError(
      'Gemini blocked this question. Try a more specific, code-focused question.',
      400
    )
  }

  const finishReason = candidate?.finishReason
  if (finishReason && finishReason !== 'STOP') {
    throw new GeminiError(
      'Gemini stopped before finishing. Try fewer files or a narrower question.',
      502
    )
  }

  throw new GeminiError('Gemini returned an empty response.', 502)
}

function mapGeminiHttpError(status, payload) {
  const googleStatus = payload?.error?.status || ''
  const googleMessage = sanitizeGoogleMessage(payload?.error?.message)
  const extras = {
    geminiStatus: status,
    geminiCode: googleStatus,
    geminiMessage: googleMessage,
  }

  if (status === 429 || googleStatus === 'RESOURCE_EXHAUSTED') {
    throw new GeminiError(
      `Gemini rate limit exceeded (HTTP ${status}${googleStatus ? `, ${googleStatus}` : ''}). Try again later.`,
      429,
      extras
    )
  }

  if (status === 404 || googleStatus === 'NOT_FOUND') {
    throw new GeminiError(
      `Gemini model is unavailable (HTTP ${status}${googleStatus ? `, ${googleStatus}` : ''}).`,
      404,
      extras
    )
  }

  if (status === 400 || status === 401 || status === 403) {
    throw new GeminiError(
      `Gemini rejected the request (HTTP ${status}${googleStatus ? `, ${googleStatus}` : ''}).`,
      status === 400 ? 400 : 401,
      extras
    )
  }

  throw new GeminiError(
    `Gemini API request failed (HTTP ${status}${googleStatus ? `, ${googleStatus}` : ''}).`,
    status >= 400 ? status : 502,
    extras
  )
}

async function requestGemini({ systemInstruction, userPrompt, jsonMode = false }) {
  const { apiKey, model } = getGeminiConfig()

  let response
  try {
    response = await fetch(`${GEMINI_API_BASE}/${model}:generateContent`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemInstruction }],
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: userPrompt }],
          },
        ],
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: jsonMode ? 4096 : 2048,
          ...(jsonMode ? { responseMimeType: 'application/json' } : {}),
        },
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
  } catch (error) {
    if (error.name === 'TimeoutError' || error.name === 'AbortError') {
      throw new GeminiError('Gemini request timed out. Try again.', 504)
    }

    throw new GeminiError(
      'Unable to reach Gemini. Check your network connection and try again.',
      503
    )
  }

  let payload = {}
  try {
    payload = await response.json()
  } catch {
    throw new GeminiError('Gemini returned a malformed response.', 502)
  }

  if (!response.ok) {
    mapGeminiHttpError(response.status, payload)
  }

  return extractAnswer(payload)
}

function delay(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

function isQuotaError(error) {
  return (
    error instanceof GeminiError &&
    (error.status === 429 ||
      error.geminiCode === 'RESOURCE_EXHAUSTED' ||
      error.status === 401 ||
      error.status === 403 ||
      error.status === 404 ||
      error.geminiCode === 'NOT_FOUND')
  )
}

async function runGeminiOnceOrRetry(produce) {
  try {
    return await produce()
  } catch (error) {
    if (isQuotaError(error)) {
      throw error
    }

    if (error instanceof GeminiError && (error.status === 502 || error.status === 504)) {
      await delay(RETRY_DELAY_MS)
      return produce()
    }

    throw error
  }
}

async function withGeminiOrFallback({ produceGemini, produceFallback }) {
  if (forceFallbackMode() || geminiCircuit.open) {
    return produceFallback(fallbackReasonFromCircuit())
  }

  try {
    const result = await runGeminiOnceOrRetry(produceGemini)
    return {
      ...result,
      source: 'gemini',
    }
  } catch (error) {
    if (isQuotaError(error) || (error instanceof GeminiError && (error.status === 502 || error.status === 504 || error.status === 503))) {
      openCircuit(error)
      return produceFallback(
        error.geminiStatus
          ? `Gemini HTTP ${error.geminiStatus}${error.geminiCode ? `, ${error.geminiCode}` : ''}. ${error.geminiMessage || error.message}`
          : error.message
      )
    }

    throw error
  }
}

async function callGemini(question, repository, files) {
  const contextText = validateContextText(buildContextText(files))
  const userPrompt = buildUserPrompt({ repository, contextText, question })
  const answer = await requestGemini({
    systemInstruction: CODEPILOT_SYSTEM_INSTRUCTION,
    userPrompt,
  })

  return {
    answer,
    references: collectReferences(answer, files),
  }
}

function selectFixFiles(files) {
  const ranked = [...files].sort((left, right) => {
    const score = (file) => {
      const path = file.path.toLowerCase()
      if (/authmiddleware|auth\.middleware/.test(path)) return 5
      if (/usercontroller|usermodel|userroute/.test(path)) return 4
      if (/auth|login/.test(path)) return 3
      if (/server\.js$|app\.js$/.test(path)) return 2
      return 1
    }
    return score(right) - score(left)
  })
  return ranked.slice(0, 4)
}

export async function generateChatAnswer({ question, repository, files }) {
  const normalizedQuestion = validateQuestion(question)
  const normalizedRepository = validateRepository(repository)
  const normalizedFiles = validateChatFiles(files)

  return withGeminiOrFallback({
    produceGemini: () => callGemini(normalizedQuestion, normalizedRepository, normalizedFiles),
    produceFallback: (reason) =>
      buildFallbackChat({
        question: normalizedQuestion,
        files: normalizedFiles,
        reason,
      }),
  })
}

export async function generateDebugReport({
  question,
  errorMessage,
  stackTrace,
  repository,
  files,
}) {
  const issue = [question, errorMessage, stackTrace]
    .filter((part) => typeof part === 'string' && part.trim())
    .join('\n\n')
  if (!issue) {
    throw new GeminiError('Enter an error message, stack trace, or bug description.', 400)
  }

  const normalizedRepository = validateRepository(repository)
  const normalizedFiles = validateChatFiles(files)
  const contextText = validateContextText(buildContextText(normalizedFiles))
  const userPrompt = [
    buildUserPrompt({
      repository: normalizedRepository,
      contextText,
      question: issue,
    }),
    '',
    'Return JSON only.',
  ].join('\n')

  return withGeminiOrFallback({
    produceGemini: async () => {
      const raw = await requestGemini({
        systemInstruction: DEBUG_SYSTEM_INSTRUCTION,
        userPrompt,
        jsonMode: true,
      })
      return sanitizeDebugReport(parseJsonFromModel(raw), normalizedFiles)
    },
    produceFallback: (reason) =>
      buildFallbackDebug({
        question: issue,
        files: normalizedFiles,
        reason,
      }),
  })
}

export async function generateFixProposal({ question, repository, files }) {
  const normalizedQuestion = validateQuestion(
    question || 'Propose a focused fix for the issue described in the supplied files.'
  )
  const normalizedRepository = validateRepository(repository)
  const normalizedFiles = selectFixFiles(validateChatFiles(files))
  const contextText = validateContextText(buildContextText(normalizedFiles))
  const userPrompt = [
    buildUserPrompt({
      repository: normalizedRepository,
      contextText,
      question: normalizedQuestion,
    }),
    '',
    'Return JSON only. oldCode must appear verbatim in a supplied file.',
  ].join('\n')

  return withGeminiOrFallback({
    produceGemini: async () => {
      const raw = await requestGemini({
        systemInstruction: FIX_SYSTEM_INSTRUCTION,
        userPrompt,
        jsonMode: true,
      })
      return sanitizeFixProposal(parseJsonFromModel(raw), normalizedFiles)
    },
    produceFallback: (reason) => buildFallbackFix({ files: normalizedFiles, reason }),
  })
}

export function getGeminiRuntimeInfo() {
  return {
    model: process.env.GEMINI_MODEL || 'gemini-3.6-flash',
    mode: forceFallbackMode() ? 'fallback' : geminiCircuit.open ? 'fallback-after-gemini-error' : 'gemini',
    geminiCircuit,
  }
}
