import { asyncHandler } from '../utils/asyncHandler.js'
import { generateChatAnswer } from '../services/geminiService.js'

export const createChat = asyncHandler(async (req, res) => {
  const result = await generateChatAnswer({
    question: req.body?.question,
    repository: req.body?.repository,
    files: req.body?.files,
  })

  res.json({
    success: true,
    answer: result.answer,
    references: result.references,
    source: result.source,
    fallbackNotice: result.fallbackNotice,
    fallbackReason: result.fallbackReason,
  })
})
