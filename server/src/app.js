import 'dotenv/config'
import express from 'express'
import cors from 'cors'
import routes from './routes/index.js'

const app = express()
const PORT = process.env.PORT || 5000

app.use(cors())
app.use(express.json({ limit: '256kb' }))

app.use('/api', routes)

app.use((err, _req, res, _next) => {
  const status = err.status || 500
  const known = err.name === 'GeminiError' || err.name === 'GitHubError'
  const message =
    status === 500 && !known ? 'Internal server error' : err.message || 'Internal server error'

  if (status >= 500) {
    console.error(err.name || 'Error', status)
  }

  res.status(status).json({
    status: 'error',
    message,
  })
})


app.listen(PORT, '0.0.0.0', () => {
  console.log(`CodePilot server running on port ${PORT}`)
})

export default app
