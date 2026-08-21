import { Router } from 'express'
import healthRoutes from './healthRoutes.js'
import githubRoutes from './githubRoutes.js'
import chatRoutes from './chatRoutes.js'
import debugRoutes from './debugRoutes.js'
import fixRoutes from './fixRoutes.js'
import validationRoutes from './validationRoutes.js'

const router = Router()

router.use('/health', healthRoutes)
router.use('/github', githubRoutes)
router.use('/chat', chatRoutes)
router.use('/debug', debugRoutes)
router.use('/fix', fixRoutes)
router.use('/validate', validationRoutes)

export default router
