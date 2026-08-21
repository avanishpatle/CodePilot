import { asyncHandler } from '../utils/asyncHandler.js'
import { getRepositoryFromUrl } from '../services/githubService.js'
import { buildRepositoryContext } from '../services/repositoryContextService.js'
import { getRelevantFiles } from '../services/relevanceService.js'

export const getRepository = asyncHandler(async (req, res) => {
  const result = await getRepositoryFromUrl(req.query.url)

  res.json({
    success: true,
    ...result,
  })
})

export const buildContext = asyncHandler(async (req, res) => {
  const result = await buildRepositoryContext({
    url: req.body?.url,
    files: req.body?.files,
  })

  res.json({
    success: true,
    ...result,
  })
})

export const rankRelevant = asyncHandler(async (req, res) => {
  const result = getRelevantFiles({
    question: req.body?.question,
    files: req.body?.files,
  })

  res.json({
    success: true,
    ...result,
  })
})
