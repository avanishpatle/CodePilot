import { isIgnoredPath, isSupportedSourceFile } from './fileFilter.js'
import { GitHubError } from './github.js'

const STOP_WORDS = new Set([
  'the',
  'a',
  'an',
  'and',
  'or',
  'to',
  'of',
  'in',
  'on',
  'for',
  'this',
  'that',
  'with',
  'from',
  'why',
  'how',
  'what',
  'when',
  'might',
  'would',
  'could',
  'should',
  'does',
  'into',
  'about',
  'code',
  'file',
  'files',
  'please',
  'fail',
  'fails',
  'failing',
  'even',
  'valid',
  'receive',
  'users',
])

const AUTH_TOKENS = [
  'auth',
  'authentication',
  'login',
  'logout',
  'jwt',
  'token',
  'password',
  'session',
  'credential',
  'credentials',
  'unauthorized',
  '401',
  'middleware',
]

const SYNONYMS = {
  auth: AUTH_TOKENS,
  user: ['user', 'register', 'signup', 'account'],
  merchant: ['merchant', 'seller', 'vendor'],
  product: ['product', 'products', 'catalog', 'item'],
  cart: ['cart', 'basket'],
  order: ['order', 'orders', 'checkout'],
  review: ['review', 'rating'],
}

export function tokenizeQuestion(question) {
  if (typeof question !== 'string' || !question.trim()) {
    throw new GitHubError('Enter a question so CodePilot can suggest relevant files.', 400)
  }

  const tokens = question
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length > 1 && !STOP_WORDS.has(token))

  const expanded = new Set(tokens)
  for (const token of tokens) {
    for (const group of Object.values(SYNONYMS)) {
      if (group.includes(token)) {
        group.forEach((item) => expanded.add(item))
      }
    }
  }

  return [...expanded]
}

function detectTopic(tokens) {
  if (tokens.some((token) => AUTH_TOKENS.includes(token))) {
    return 'auth'
  }
  return 'general'
}

function uniqueReasons(reasons) {
  return [...new Set(reasons)]
}

export function scoreFilePath(filePath, tokens, content = '') {
  const lowerPath = filePath.toLowerCase()
  const fileName = lowerPath.split('/').pop() || ''
  const segments = lowerPath.split('/').filter(Boolean)
  const reasons = []
  let score = 0
  const topic = detectTopic(tokens)

  for (const token of tokens) {
    if (fileName.includes(token)) {
      score += 8
      reasons.push(`Filename matches “${token}”`)
    } else if (segments.some((segment) => segment.includes(token))) {
      score += 5
      reasons.push(`Path contains “${token}”`)
    }
  }

  if (topic === 'auth') {
    if (/authmiddleware|auth\.middleware|middleware\/auth/i.test(lowerPath)) {
      score += 24
      reasons.push('Authentication middleware')
    } else if (/auth/i.test(fileName)) {
      score += 18
      reasons.push('Auth-specific source file')
    }

    if (/login/i.test(fileName) && !/success|modal/i.test(fileName)) {
      score += 12
      reasons.push('Login form or login handler')
    }

    if (/usercontroller/i.test(fileName)) {
      score += 20
      reasons.push('User controller typically implements login')
    }
    if (/usermodel/i.test(fileName)) {
      score += 20
      reasons.push('User model stores credentials')
    }
    if (/userroute/i.test(fileName)) {
      score += 20
      reasons.push('User routes expose login endpoints')
    }
    if (/(^|\/)server\.(js|ts)$/.test(lowerPath) || /(^|\/)app\.(js|ts)$/.test(lowerPath)) {
      score += 16
      reasons.push('Server entry point')
    }
    if (lowerPath.startsWith('backend/')) {
      score += 8
      reasons.push('Backend source is preferred for authentication')
    }
  }

  if (content) {
    const lowerContent = content.toLowerCase()
    for (const token of tokens.slice(0, 8)) {
      if (lowerContent.includes(token)) {
        score += 2
      }
    }
  }

  return {
    score,
    reasons: uniqueReasons(reasons),
    topic,
  }
}

export function rankSourceFiles({ question, files }) {
  if (!Array.isArray(files) || files.length === 0) {
    throw new GitHubError('Import a repository before asking CodePilot to rank files.', 400)
  }

  const tokens = tokenizeQuestion(question)
  const ranked = files
    .filter((file) => file && file.type !== 'directory' && file.path)
    .filter((file) => isSupportedSourceFile(file.path) && !isIgnoredPath(file.path))
    .map((file) => {
      const scored = scoreFilePath(file.path, tokens, file.content || '')
      return {
        path: file.path,
        score: scored.score,
        reasons: scored.reasons,
      }
    })
    .filter((file) => file.score >= 10)
    .sort((a, b) => b.score - a.score || a.path.localeCompare(b.path))
    .slice(0, 6)

  return {
    question: question.trim(),
    suggestions: ranked,
  }
}
