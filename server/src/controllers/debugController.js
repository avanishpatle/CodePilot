import { asyncHandler } from '../utils/asyncHandler.js'
import { generateDebugReport } from '../services/geminiService.js'

export const createDebugReport = asyncHandler(async (req, res) => {
  const result = await generateDebugReport({
    question: req.body?.question,
    errorMessage: req.body?.errorMessage,
    stackTrace: req.body?.stackTrace,
    repository: req.body?.repository,
    files: req.body?.files,
  })

  res.json({
    success: true,
    ...result,
  })
})
