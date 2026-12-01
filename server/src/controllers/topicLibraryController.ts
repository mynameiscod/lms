import { Response } from 'express';
import mongoose from 'mongoose';
import Tenant from '../models/Tenant';
import * as lib from '../services/topicLibraryService';
import { LibraryError, LibraryKind } from '../services/topicLibraryService';

/**
 * /topic-library — see services/topicLibraryService.
 * Reading and using need use_topic_library (the routes check it); managing is the super admin's,
 * by role, like Content access — not a permission a tenant admin could be handed.
 */

const ctx = (req: any) => ({
  tenantId: String(req.tenantId || req.user?.tenantId || ''),
  userId: String(req.userId || req.user?.id || req.user?._id || ''),
  isSuper: req.user?.role === 'SUPER_ADMIN',
});
const kindOf = (v: any): LibraryKind => (v === 'assignment' ? 'assignment' : 'quiz');

const handle = (fn: (req: any) => Promise<any>, okStatus = 200) => async (req: any, res: Response) => {
  try {
    res.status(okStatus).json({ success: true, data: await fn(req) });
  } catch (e: any) {
    if (e instanceof LibraryError) return res.status(e.status).json({ success: false, message: e.message });
    console.error('[topic-library]', e);
    res.status(500).json({ success: false, message: e?.message || 'Something went wrong' });
  }
};

export const superAdminOnly = (req: any, res: Response, next: any) =>
  req.user?.role === 'SUPER_ADMIN' ? next() : res.status(403).json({ success: false, message: 'Only the platform super admin manages the Topic Library.' });

export const getTree = handle((req) => { const c = ctx(req); return lib.tree(c.tenantId, c.isSuper); });
export const getPreview = handle((req) => { const c = ctx(req); return lib.preview(req.params.topicId, kindOf(req.query.kind), c.tenantId, c.isSuper); });
export const useItem = handle((req) => lib.useTopicItem(req.params.topicId, kindOf(req.body?.kind), { ...ctx(req), fresh: !!req.body?.fresh }), 201);
export const pullUpdate = handle((req) => lib.pullUpdate(kindOf(req.params.kind), req.params.copyId, ctx(req)));

export const createNode = handle((req) => lib.createNode(req.body, ctx(req).userId), 201);
export const updateNode = handle((req) => lib.updateNode(req.params.id, req.body || {}, ctx(req).userId));
export const moveNode = handle((req) => lib.moveNode(req.params.id, req.body?.direction === 'up' ? 'up' : 'down'));
export const deleteNode = handle((req) => lib.deleteNode(req.params.id));
export const attach = handle((req) => lib.attachMaster(req.params.topicId, kindOf(req.body?.kind), String(req.body?.sourceId || ''), ctx(req)));
export const detach = handle((req) => lib.detachMaster(req.params.topicId, kindOf(req.params.kind)));
export const sourceOptions = handle((req) => lib.sourceOptions(kindOf(req.query.kind), ctx(req).tenantId, String(req.query.q || '').slice(0, 80)));

/** Tenant Management → Content access → Topic Library. */
export const getAccess = handle(async (req) => {
  const { tenantId } = req.params;
  const tenant: any = mongoose.isValidObjectId(tenantId) ? await Tenant.findById(tenantId).select('name').lean() : null;
  if (!tenant) throw new LibraryError(404, 'Institute not found');
  const [access, all] = await Promise.all([lib.accessOf(tenantId), lib.tree('', true)]);
  return {
    tenant: { id: tenantId, name: tenant.name },
    access,
    tracks: all.tracks.map((t) => ({ _id: t._id, title: t.title, icon: t.icon, status: t.status, topics: t.counts.topics })),
  };
});

export const saveAccess = handle(async (req) => {
  const { tenantId } = req.params;
  if (!mongoose.isValidObjectId(tenantId) || !(await Tenant.exists({ _id: tenantId }))) throw new LibraryError(404, 'Institute not found');
  const by = { id: String(req.user?.id || ''), name: [req.user?.firstName, req.user?.lastName].filter(Boolean).join(' ') || req.user?.email || 'super admin' };
  return lib.saveAccess(tenantId, req.body || {}, by);
});
