import { Router } from 'express'
import { createFix } from '../controllers/fixController.js'

const router = Router()

router.post('/', createFix)

export default router
