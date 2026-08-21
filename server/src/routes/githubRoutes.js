import { Router } from 'express'
import { buildContext, getRepository, rankRelevant } from '../controllers/githubController.js'

const router = Router()

router.get('/repository', getRepository)
router.post('/context', buildContext)
router.post('/relevant', rankRelevant)

export default router
