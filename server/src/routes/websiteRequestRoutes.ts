import express from 'express';
import { authMiddleware } from '../middleware/auth';
import { tenantResolver } from '../middleware/tenantResolver';
import { roleGuard } from '../middleware/roleGuard';
import * as ctrl from '../controllers/websiteRequestController';

/**
 * Website Requests page (/website-requests): "Join our team" and "Hire from us" from the website.
 * The gate lets in anyone holding either permission; every handler then checks the permission
 * for the tab (or the entry's kind) it serves, so HR can never open a hiring request by URL.
 */
const router = express.Router();
router.use(authMiddleware);
router.use(tenantResolver);
router.use(roleGuard(['view_job_applications', 'view_hiring_requests', 'view_internship_requests', 'view_campus2career_requests', 'view_project_requests']));

router.get('/meta', ctrl.getMeta);
router.get('/people', ctrl.getPeople);
router.put('/settings', ctrl.putSettings);
router.get('/export.csv', ctrl.exportCsv);
router.get('/suggestions', ctrl.getSuggestions);
router.get('/', ctrl.listRequests);
router.post('/', ctrl.createRequest);
router.get('/:id', ctrl.getRequest);
router.patch('/:id', ctrl.patchRequest);
router.post('/:id/notes', ctrl.postNote);

export default router;
