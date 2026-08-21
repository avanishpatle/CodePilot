import { apiRequest } from './api.js'

export function sendDebugReport({ question, errorMessage, stackTrace, repository, files }) {
  return apiRequest('/debug', {
    method: 'POST',
    body: JSON.stringify({
      question,
      errorMessage,
      stackTrace,
      repository,
      files,
    }),
  })
}
