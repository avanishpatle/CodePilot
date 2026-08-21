import { apiRequest } from './api.js'

export function sendChatMessage({ question, repository, files }) {
  return apiRequest('/chat', {
    method: 'POST',
    body: JSON.stringify({
      question,
      repository,
      files,
    }),
  })
}
