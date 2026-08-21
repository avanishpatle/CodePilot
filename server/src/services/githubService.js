import { GitHubError, mapGitHubTree, parseGitHubRepoUrl } from '../utils/github.js'

const GITHUB_API_BASE = 'https://api.github.com'
const REQUEST_TIMEOUT_MS = 15000

function buildHeaders() {
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'CodePilot',
    'X-GitHub-Api-Version': '2022-11-28',
  }

  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`
  }

  return headers
}

async function githubFetch(path, options = {}) {
  let response

  try {
    response = await fetch(`${GITHUB_API_BASE}${path}`, {
      headers: buildHeaders(),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
  } catch (error) {
    if (error.name === 'TimeoutError' || error.name === 'AbortError') {
      throw new GitHubError('GitHub API request timed out. Try again.', 504)
    }

    throw new GitHubError(
      'Unable to reach GitHub. Check your network connection and try again.',
      503
    )
  }

  let body = {}
  try {
    body = await response.json()
  } catch {
    body = {}
  }

  if (response.ok) {
    return body
  }

  const remaining = response.headers.get('x-ratelimit-remaining')
  const rateLimited =
    response.status === 429 ||
    remaining === '0' ||
    /rate limit/i.test(body.message || '')

  if (rateLimited) {
    throw new GitHubError(
      'GitHub API rate limit exceeded. Try again later.',
      429
    )
  }

  if (response.status === 404) {
    throw new GitHubError(
      options.notFoundMessage ||
        'Repository not found. It may not exist or it may be private.',
      404
    )
  }

  if (response.status === 409 && /empty/i.test(body.message || '')) {
    return { empty: true }
  }

  if (response.status === 403) {
    throw new GitHubError(
      body.message || 'GitHub denied access to this repository.',
      403
    )
  }

  throw new GitHubError(
    body.message || 'GitHub API request failed.',
    response.status >= 400 && response.status < 600 ? response.status : 502
  )
}

export async function getPublicRepository(url) {
  const { owner, name, url: repositoryUrl } = parseGitHubRepoUrl(url)
  const repo = await githubFetch(`/repos/${owner}/${name}`)

  if (repo.private) {
    throw new GitHubError(
      'Repository not found. It may not exist or it may be private.',
      404
    )
  }

  return {
    owner,
    name,
    defaultBranch: repo.default_branch || null,
    url: repositoryUrl,
  }
}

function encodeContentPath(filePath) {
  return filePath.split('/').map(encodeURIComponent).join('/')
}

export async function getRepositoryFile({
  owner,
  name,
  path,
  branch,
  maxFileCharacters,
}) {
  const data = await githubFetch(
    `/repos/${owner}/${name}/contents/${encodeContentPath(path)}?ref=${encodeURIComponent(branch)}`,
    { notFoundMessage: `File not found: ${path}` }
  )

  if (Array.isArray(data) || data.type === 'dir') {
    throw new GitHubError(
      `"${path}" is a directory. Select source files instead.`,
      400
    )
  }

  if (data.type !== 'file') {
    throw new GitHubError(`"${path}" is not a readable source file.`, 400)
  }

  if (typeof maxFileCharacters === 'number' && data.size > maxFileCharacters) {
    throw new GitHubError(
      `"${path}" exceeds the ${maxFileCharacters.toLocaleString()} character limit (${data.size.toLocaleString()} bytes).`,
      400
    )
  }

  if (data.encoding !== 'base64' || typeof data.content !== 'string') {
    throw new GitHubError(`Unable to decode the contents of "${path}".`, 422)
  }

  const content = Buffer.from(data.content.replace(/\n/g, ''), 'base64').toString(
    'utf8'
  )

  if (content.includes('\u0000')) {
    throw new GitHubError(
      `"${path}" appears to be a binary file and cannot be included in context.`,
      400
    )
  }

  return {
    path: data.path || path,
    content,
    size: data.size,
  }
}

export async function getRepositoryFromUrl(url) {
  const { owner, name, defaultBranch, url: repositoryUrl } =
    await getPublicRepository(url)

  if (!defaultBranch) {
    return {
      repository: {
        owner,
        name,
        defaultBranch: null,
        url: repositoryUrl,
      },
      files: [],
    }
  }

  const treeResponse = await githubFetch(
    `/repos/${owner}/${name}/git/trees/${encodeURIComponent(defaultBranch)}?recursive=1`
  )

  if (treeResponse.empty) {
    return {
      repository: {
        owner,
        name,
        defaultBranch,
        url: repositoryUrl,
      },
      files: [],
    }
  }

  return {
    repository: {
      owner,
      name,
      defaultBranch,
      url: repositoryUrl,
    },
    files: mapGitHubTree(treeResponse.tree),
  }
}
