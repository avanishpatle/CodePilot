import { asyncHandler } from '../utils/asyncHandler.js'
import { generateFixProposal } from '../services/geminiService.js'

export const createFix = asyncHandler(async (req, res) => {
  const result = await generateFixProposal({
    question: req.body?.question,
    repository: req.body?.repository,
    files: req.body?.files,
  })

  res.json({
    success: true,
    ...result,
  })
})
