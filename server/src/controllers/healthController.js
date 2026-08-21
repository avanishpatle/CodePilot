import { getHealthStatus } from '../services/healthService.js'

export const getHealth = (_req, res) => {
  res.json(getHealthStatus())
}
