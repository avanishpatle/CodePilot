export const getHealthStatus = () => ({
  status: 'ok',
  message: 'CodePilot server is running',
  timestamp: new Date().toISOString(),
})
