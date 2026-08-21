import { Router } from 'express'
import { createValidation } from '../controllers/validationController.js'

const router = Router()

router.post('/', createValidation)

export default router
