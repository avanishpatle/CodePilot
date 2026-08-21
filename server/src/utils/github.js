const GITHUB_HOSTS = new Set(['github.com', 'www.github.com'])
const NAME_PATTERN = /^[A-Za-z0-9_.-]+$/

export class GitHubError extends Error {
  constructor(message, status = 400) {
    super(message)
    this.name = 'GitHubError'
    this.status = status
  }
}

export function parseGitHubRepoUrl(input) {
  if (typeof input !== 'string' || !input.trim()) {
    throw new GitHubError('A GitHub repository URL is required.', 400)
  }

  const trimmed = input.trim()
  let parsed

  try {
    parsed = new URL(trimmed.includes('://') ? trimmed : `https://${trimmed}`)
  } catch {
    throw new GitHubError(
      'Enter a valid GitHub repository URL, for example https://github.com/owner/repo.',
      400
    )
  }

  if (!GITHUB_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new GitHubError('URL must point to a GitHub repository on github.com.', 400)
  }

  const [owner, rawName] = parsed.pathname.split('/').filter(Boolean)

  if (!owner || !rawName) {
    throw new GitHubError(
      'URL must include both the repository owner and name.',
      400
    )
  }

  const name = rawName.replace(/\.git$/i, '')

  if (!NAME_PATTERN.test(owner) || !NAME_PATTERN.test(name)) {
    throw new GitHubError('Enter a valid GitHub owner and repository name.', 400)
  }

  return {
    owner,
    name,
    url: `https://github.com/${owner}/${name}`,
  }
}

export function mapGitHubTree(tree = []) {
  return tree
    .filter((item) => item.type === 'blob' || item.type === 'tree')
    .map((item) => ({
      path: item.path,
      type: item.type === 'tree' ? 'directory' : 'file',
    }))
}
