import { apiRequest } from './api.js'

export function generateFix({ question, repository, files }) {
  return apiRequest('/fix', {
    method: 'POST',
    body: JSON.stringify({
      question,
      repository,
      files,
    }),
  })
}

export function validateChanges({ files, changes }) {
  return apiRequest('/validate', {
    method: 'POST',
    body: JSON.stringify({
      files,
      changes,
    }),
  })
}
