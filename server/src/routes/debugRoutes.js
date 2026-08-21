import { Router } from 'express'
import { createDebugReport } from '../controllers/debugController.js'

const router = Router()

router.post('/', createDebugReport)

export default router
