import { asyncHandler } from '../utils/asyncHandler.js'
import { validateAcceptedChanges } from '../services/validationService.js'

export const createValidation = asyncHandler(async (req, res) => {
  const result = validateAcceptedChanges({
    files: req.body?.files || [],
    changes: req.body?.changes || [],
  })

  res.json({
    success: true,
    ...result,
  })
})
