import { GitHubError } from '../utils/github.js'
import {
  assertFileSize,
  evaluateRequestedFile,
} from '../utils/fileFilter.js'
import { buildContextPackage } from '../utils/contextBuilder.js'
import {
  getPublicRepository,
  getRepositoryFile,
} from './githubService.js'

export const CONTEXT_LIMITS = {
  maxFiles: 20,
  maxFileCharacters: 20_000,
  maxTotalCharacters: 100_000,
}

function validateRequestedFiles(files) {
  if (!Array.isArray(files)) {
    throw new GitHubError('Request body must include a files array.', 400)
  }

  if (files.length === 0) {
    throw new GitHubError('Select at least one source file to build context.', 400)
  }

  if (files.length > CONTEXT_LIMITS.maxFiles) {
    throw new GitHubError(
      `A context request can include at most ${CONTEXT_LIMITS.maxFiles} files. You selected ${files.length}.`,
      400
    )
  }

  const selected = []
  const seen = new Set()

  for (const filePath of files) {
    const evaluated = evaluateRequestedFile(filePath)
    if (seen.has(evaluated.path)) {
      continue
    }
    seen.add(evaluated.path)
    selected.push(evaluated)
  }

  return selected
}

export async function buildRepositoryContext({ url, files }) {
  const selectedFiles = validateRequestedFiles(files)
  const repository = await getPublicRepository(url)

  if (!repository.defaultBranch) {
    throw new GitHubError('This repository has no default branch to read files from.', 400)
  }

  const contextFiles = []
  const skipped = []

  for (const file of selectedFiles) {
    if (!file.supported) {
      skipped.push({ path: file.path, reason: 'Unsupported source file type' })
      continue
    }

    try {
      const fetched = await getRepositoryFile({
        owner: repository.owner,
        name: repository.name,
        path: file.path,
        branch: repository.defaultBranch,
        maxFileCharacters: CONTEXT_LIMITS.maxFileCharacters,
      })
      assertFileSize(file.path, fetched.content, CONTEXT_LIMITS.maxFileCharacters)
      contextFiles.push({
        path: fetched.path,
        language: file.language,
        content: fetched.content,
      })
    } catch (error) {
      if (error instanceof GitHubError && (error.status === 400 || error.status === 404)) {
        skipped.push({ path: file.path, reason: error.message })
        continue
      }
      throw error
    }
  }

  if (contextFiles.length === 0) {
    throw new GitHubError(
      skipped[0]?.reason || 'None of the selected files could be included in context.',
      400
    )
  }

  const context = buildContextPackage(contextFiles)

  if (context.totalCharacters > CONTEXT_LIMITS.maxTotalCharacters) {
    throw new GitHubError(
      `Selected files exceed the ${CONTEXT_LIMITS.maxTotalCharacters.toLocaleString()} character limit (${context.totalCharacters.toLocaleString()} characters). Select fewer or smaller files.`,
      400
    )
  }

  return {
    repository: {
      owner: repository.owner,
      name: repository.name,
      branch: repository.defaultBranch,
    },
    context,
    skipped,
  }
}
