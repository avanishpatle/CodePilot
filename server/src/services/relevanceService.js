import { rankSourceFiles } from '../utils/relevance.js'

export function getRelevantFiles({ question, files }) {
  return rankSourceFiles({ question, files })
}
