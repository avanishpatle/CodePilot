import { apiRequest } from './api.js'

export function getRepository(url) {
  const query = new URLSearchParams({ url })
  return apiRequest(`/github/repository?${query.toString()}`)
}

export function buildRepositoryContext(url, files) {
  return apiRequest('/github/context', {
    method: 'POST',
    body: JSON.stringify({ url, files }),
  })
}

export function rankRelevantFiles(question, files) {
  return apiRequest('/github/relevant', {
    method: 'POST',
    body: JSON.stringify({ question, files }),
  })
}
