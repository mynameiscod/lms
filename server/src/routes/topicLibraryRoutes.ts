import { Router } from 'express';
import { authMiddleware } from '../middleware/auth';
import { tenantMiddleware } from '../middleware/tenantMiddleware';
import { roleGuard } from '../middleware/roleGuard';
import * as c from '../controllers/topicLibraryController';

/** The Topic Library: CodeBegun's predefined quiz and assignment for every topic. */
const router = Router();
router.use(authMiddleware);
router.use(tenantMiddleware);

const use = roleGuard(['use_topic_library']);

// Read and use — any role given the Topic Library.
router.get('/tree', use, c.getTree);
router.get('/topics/:topicId/preview', use, c.getPreview);
router.post('/topics/:topicId/use', use, c.useItem);
router.post('/copies/:kind/:copyId/pull', use, c.pullUpdate);

// Manage — the platform super admin.
router.get('/source-options', c.superAdminOnly, c.sourceOptions);
router.post('/nodes', c.superAdminOnly, c.createNode);
router.put('/nodes/:id', c.superAdminOnly, c.updateNode);
router.post('/nodes/:id/move', c.superAdminOnly, c.moveNode);
router.delete('/nodes/:id', c.superAdminOnly, c.deleteNode);
router.post('/topics/:topicId/attach', c.superAdminOnly, c.attach);
router.delete('/topics/:topicId/attach/:kind', c.superAdminOnly, c.detach);
router.get('/access/:tenantId', c.superAdminOnly, c.getAccess);
router.put('/access/:tenantId', c.superAdminOnly, c.saveAccess);

export default router;
