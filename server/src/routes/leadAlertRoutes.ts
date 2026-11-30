import express from 'express';
import { authMiddleware } from '../middleware/auth';
import { tenantResolver } from '../middleware/tenantResolver';
import * as ctrl from '../controllers/leadAlertController';

/** /lead-alerts — see controllers/leadAlertController.ts for who may call what. */
const router = express.Router();
router.use(authMiddleware, tenantResolver);

router.get('/me', ctrl.me);
router.post('/push', ctrl.subscribe);
router.delete('/push', ctrl.unsubscribe);

router.get('/settings', ctrl.getSettings);
router.put('/settings', ctrl.saveSettings);
router.put('/people/:userId', ctrl.savePerson);
router.get('/log', ctrl.getLog);
router.post('/test', ctrl.sendTest);

export default router;
