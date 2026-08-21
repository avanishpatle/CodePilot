import { GitHubError } from './github.js'

const IGNORED_DIRECTORIES = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  'coverage',
  '.next',
])

const IGNORED_FILES = new Set([
  'package-lock.json',
  'yarn.lock',
  'pnpm-lock.yaml',
])

const BINARY_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.ico',
  '.bmp',
  '.svg',
  '.tif',
  '.tiff',
  '.mp4',
  '.webm',
  '.mov',
  '.avi',
  '.mkv',
  '.zip',
  '.tar',
  '.gz',
  '.tgz',
  '.rar',
  '.7z',
  '.exe',
  '.dll',
  '.so',
  '.dylib',
  '.bin',
  '.wasm',
  '.class',
  '.o',
  '.a',
  '.woff',
  '.woff2',
  '.ttf',
  '.eot',
  '.pdf',
])

const SUPPORTED_EXTENSIONS = new Set([
  '.js',
  '.jsx',
  '.ts',
  '.tsx',
  '.json',
  '.html',
  '.css',
  '.scss',
  '.md',
  '.py',
  '.java',
  '.php',
  '.c',
  '.cpp',
  '.h',
  '.hpp',
  '.sql',
  '.yaml',
  '.yml',
])

const SUPPORTED_FILENAMES = new Set(['.env.example'])

const LANGUAGE_BY_EXTENSION = {
  '.js': 'javascript',
  '.jsx': 'javascript',
  '.ts': 'typescript',
  '.tsx': 'typescript',
  '.json': 'json',
  '.html': 'html',
  '.css': 'css',
  '.scss': 'scss',
  '.md': 'markdown',
  '.py': 'python',
  '.java': 'java',
  '.php': 'php',
  '.c': 'c',
  '.cpp': 'cpp',
  '.h': 'c',
  '.hpp': 'cpp',
  '.sql': 'sql',
  '.yaml': 'yaml',
  '.yml': 'yaml',
}

function getFileName(filePath) {
  return filePath.split('/').filter(Boolean).at(-1) || ''
}

function getExtension(filePath) {
  const fileName = getFileName(filePath)
  const index = fileName.lastIndexOf('.')
  if (index <= 0) {
    return ''
  }
  return fileName.slice(index).toLowerCase()
}

export function normalizeFilePath(filePath) {
  if (typeof filePath !== 'string' || !filePath.trim()) {
    throw new GitHubError('Each selected item must be a valid file path.', 400)
  }

  const normalized = filePath.replaceAll('\\', '/').replace(/^\/+/, '').trim()

  if (!normalized || normalized.split('/').some((part) => part === '.' || part === '..')) {
    throw new GitHubError(`Invalid file path: "${filePath}".`, 400)
  }

  return normalized
}

export function isIgnoredPath(filePath) {
  const segments = filePath.split('/')
  const fileName = segments.at(-1)

  if (IGNORED_FILES.has(fileName)) {
    return true
  }

  return segments.some((segment) => IGNORED_DIRECTORIES.has(segment))
}

export function isBinaryPath(filePath) {
  return BINARY_EXTENSIONS.has(getExtension(filePath))
}

export function isSupportedSourceFile(filePath) {
  const fileName = getFileName(filePath)
  return SUPPORTED_FILENAMES.has(fileName) || SUPPORTED_EXTENSIONS.has(getExtension(filePath))
}

export function getFileLanguage(filePath) {
  const fileName = getFileName(filePath)
  if (fileName === '.env.example') {
    return 'env'
  }
  return LANGUAGE_BY_EXTENSION[getExtension(filePath)] || 'text'
}

export function evaluateRequestedFile(filePath) {
  const path = normalizeFilePath(filePath)

  if (isIgnoredPath(path)) {
    throw new GitHubError(
      `"${path}" is ignored because it is a generated, dependency, or lock file.`,
      400
    )
  }

  if (isBinaryPath(path)) {
    throw new GitHubError(
      `"${path}" looks like a binary or media file and cannot be included in context.`,
      400
    )
  }

  return {
    path,
    language: getFileLanguage(path),
    supported: isSupportedSourceFile(path),
  }
}

export function assertFileSize(path, content, maxCharacters) {
  if (content.length > maxCharacters) {
    throw new GitHubError(
      `"${path}" exceeds the ${maxCharacters.toLocaleString()} character limit (${content.length.toLocaleString()} characters).`,
      400
    )
  }
}
