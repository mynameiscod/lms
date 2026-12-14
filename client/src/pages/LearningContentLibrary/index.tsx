import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  learningContentLibraryApi,
  ContentLibraryItem,
  ContentLibraryType,
  CONTENT_TYPE_LABELS,
  CONTENT_TYPE_ICONS,
  CONTENT_TYPE_COLORS,
} from '../../api/learningContentLibraryApi';
import { interactiveLessonApi } from '../../api/interactiveLessonApi';
import ContentPreviewModal from './ContentPreviewModal';

const ALL_TYPES: { key: ContentLibraryType | 'all'; label: string; icon: string }[] = [
  { key: 'all',               label: 'All',              icon: '📚' },
  { key: 'video',             label: 'Videos',           icon: '🎬' },
  { key: 'notes',             label: 'Notes',            icon: '📄' },
  { key: 'tech_qa',           label: 'Tech Q&A',         icon: '💻' },
  { key: 'behavioral_qa',     label: 'Behavioral Q&A',   icon: '🤝' },
  { key: 'practice_coding',   label: 'Practice Coding',  icon: '⌨️' },
  { key: 'practice_theory',   label: 'Practice Theory',  icon: '📝' },
  { key: 'aptitude',          label: 'Aptitude',         icon: '🧠' },
  { key: 'interactive_lesson',label: 'Interactive',      icon: '🎮' },
];

type Product = 'lms' | 'careerpilot' | 'all';
const PRODUCTS: { key: Product; label: string }[] = [
  { key: 'lms',         label: '🏫 LMS' },
  { key: 'careerpilot', label: '🧭 CareerPilot' },
  { key: 'all',         label: 'All content' },
];
const PRODUCT_KEY = 'contentLibrary.product';
/** Cards drawn at a time: the CareerPilot tab alone holds thousands of rows. */
const PAGE = 60;

export default function LearningContentLibrary() {
  const navigate = useNavigate();

  const [items,       setItems]       = useState<ContentLibraryItem[]>([]);
  const [total,       setTotal]       = useState(0);
  const [loading,     setLoading]     = useState(true);
  const [activeType,  setActiveType]  = useState<ContentLibraryType | 'all'>('all');
  const [sourceView,  setSourceView]  = useState<'curriculum' | 'generated'>('curriculum');
  /**
   * LMS / CareerPilot / All. CareerPilot's year-and-track lessons used to sit in "Curriculum
   * content" beside the LMS's own class videos, thousands of them. 'all' is the old view, kept
   * as it was. Remembered per browser; reuse is untouched: the Curriculum Builder's picker
   * still offers every row.
   */
  const [product, setProductState] = useState<Product>(() => {
    try { const v = localStorage.getItem(PRODUCT_KEY); return v === 'careerpilot' || v === 'all' ? v : 'lms'; } catch { return 'lms'; }
  });
  const setProduct = (p: Product) => { setProductState(p); try { localStorage.setItem(PRODUCT_KEY, p); } catch { /* private window */ } };
  const [stage,       setStage]       = useState('');
  const [stages,      setStages]      = useState<{ key: string; label: string }[]>([]);
  const [shown,       setShown]       = useState(PAGE);
  const [search,      setSearch]      = useState('');
  const [topicFilter, setTopicFilter] = useState('');
  const [topicTags,   setTopicTags]   = useState<string[]>([]);
  /**
   * The authoring to-do list.
   *
   * Content with no canonical skill is served by day plans and manual curricula but is
   * invisible to CareerPilot's adaptive plan, and until now nothing in the product said so —
   * an author could fill the library and wonder why students were never given any of it.
   */
  const [onlyUnmapped, setOnlyUnmapped] = useState(false);
  const [deleting,    setDeleting]    = useState<string | null>(null);
  const [toggling,    setToggling]    = useState<string | null>(null);
  const [previewId,   setPreviewId]   = useState<string | null>(null);
  /** The video whose Bunny link is being replaced (Relink dialog). */
  const [relinkItem,  setRelinkItem]  = useState<ContentLibraryItem | null>(null);
  const [checking,    setChecking]    = useState(false);
  /** One-line result of the last status check or relink, shown above the grid. */
  const [notice,      setNotice]      = useState<{ tone: 'ok' | 'warn' | 'error'; text: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const filters: any = {};
      if (activeType !== 'all') filters.type  = activeType;
      if (search)               filters.search = search;
      if (topicFilter)          filters.topic  = topicFilter;
      if (product !== 'lms' && sourceView === 'generated') filters.source = 'generated';
      if (onlyUnmapped)         filters.mapped = 'false';
      if (product !== 'all')    filters.product = product;
      if (product === 'careerpilot' && sourceView === 'curriculum' && stage) filters.stage = stage;
      const res = await learningContentLibraryApi.list(filters);
      setItems(res.items);
      setTotal(res.total);
      if (res.stages) setStages(res.stages);
      setShown(PAGE);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, [activeType, search, topicFilter, sourceView, onlyUnmapped, product, stage]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    learningContentLibraryApi.getTopicTags()
      .then(setTopicTags)
      .catch(() => {});
  }, []);

  const handleDelete = async (item: ContentLibraryItem) => {
    if (!window.confirm(`Delete "${item.title}"? This cannot be undone.`)) return;
    setDeleting(item._id);
    try {
      await learningContentLibraryApi.delete(item._id);
      setItems(prev => prev.filter(i => i._id !== item._id));
      setTotal(prev => prev - 1);
    } catch (e: any) {
      alert(e?.response?.data?.message || 'Failed to delete');
    } finally {
      setDeleting(null);
    }
  };

  const handleTogglePublish = async (item: ContentLibraryItem) => {
    setToggling(item._id);
    try {
      const res = await learningContentLibraryApi.togglePublish(item._id);
      // Sync publish state to the InteractiveLesson document as well
      if (item.type === 'interactive_lesson' && item.conceptLessonId) {
        await interactiveLessonApi.update(item.conceptLessonId, { isPublished: res.isPublished });
      }
      setItems(prev =>
        prev.map(i => i._id === item._id ? { ...i, isPublished: res.isPublished } : i)
      );
    } catch (e) {
      alert('Failed to update publish status');
    } finally {
      setToggling(null);
    }
  };

  /**
   * Ask Bunny now instead of waiting for the 10-minute sweep — e.g. right after pressing
   * Re-encode in the Bunny dashboard.
   */
  const checkVideoStatus = async () => {
    setChecking(true); setNotice(null);
    try {
      const r = await learningContentLibraryApi.refreshBunnyStatus();
      const failed = r.failed.length;
      setNotice({
        tone: failed ? 'warn' : 'ok',
        text: failed
          ? `${failed} video${failed === 1 ? '' : 's'} failed on Bunny and will not play — look for the red "Failed" badge and use Relink or upload again. ${r.pending} still processing.`
          : `All videos checked. None failed${r.pending ? `; ${r.pending} still processing` : ''}.`,
      });
      await load();
    } catch (e: any) {
      setNotice({ tone: 'error', text: e?.response?.data?.message || 'Could not check video status.' });
    } finally {
      setChecking(false);
    }
  };

  const fmtDuration = (mins: number) => {
    if (!mins) return '—';
    if (mins < 60) return `${mins}m`;
    return `${Math.floor(mins / 60)}h ${mins % 60}m`;
  };

  const counts: Record<string, number> = { all: total };
  items.forEach(i => { counts[i.type] = (counts[i.type] || 0) + 1; });

  return (
    <div style={{ padding: '24px', maxWidth: '1400px', margin: '0 auto' }}>

      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '24px', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '24px', fontWeight: 700, color: '#0f172a' }}>
            📚 Content Library
          </h2>
          <p style={{ margin: '4px 0 0', color: '#64748b', fontSize: '14px' }}>
            Reusable content for your 145-day learning plans
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            onClick={() => navigate('/live-class')}
            style={{
              background: '#16a34a', color: '#fff', border: 'none',
              borderRadius: '8px', padding: '10px 20px',
              fontWeight: 600, fontSize: '14px', cursor: 'pointer',
            }}
          >
            🎥 Live Class
          </button>
          <button
            onClick={() => navigate('/learning-library/record')}
            style={{
              background: '#dc2626', color: '#fff', border: 'none',
              borderRadius: '8px', padding: '10px 20px',
              fontWeight: 600, fontSize: '14px', cursor: 'pointer',
            }}
          >
            🔴 Record Class
          </button>
          <button
            onClick={() => navigate('/interactive-lessons/new')}
            style={{
              background: '#ec4899', color: '#fff', border: 'none',
              borderRadius: '8px', padding: '10px 20px',
              fontWeight: 600, fontSize: '14px', cursor: 'pointer',
            }}
          >
            🎮 New Interactive Lesson
          </button>
          <button
            onClick={() => navigate('/learning-library/create')}
            style={{
              background: '#0f172a', color: '#fff', border: 'none',
              borderRadius: '8px', padding: '10px 20px',
              fontWeight: 600, fontSize: '14px', cursor: 'pointer',
            }}
          >
            + Add Content
          </button>
        </div>
      </div>

      {/* Product tabs: LMS content and CareerPilot content, each on its own */}
      <div role="tablist" aria-label="Whose content" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', borderBottom: '1.5px solid #e2e8f0', marginBottom: 14 }}>
        {PRODUCTS.map(p => (
          <button key={p.key} role="tab" aria-selected={product === p.key} onClick={() => setProduct(p.key)}
            style={{ border: 'none', background: 'none', padding: '9px 14px', marginBottom: -1.5, fontSize: 14, fontWeight: 700, cursor: 'pointer',
              color: product === p.key ? '#051D64' : '#64748b', borderBottom: `3px solid ${product === p.key ? '#051D64' : 'transparent'}` }}>
            {p.label}
          </button>
        ))}
      </div>
      {product === 'lms' && (
        <div style={{ fontSize: 12.5, color: '#475569', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8, padding: '8px 12px', marginBottom: 14 }}>
          Content made for your LMS batches. CareerPilot's lessons are in the CareerPilot tab, and you can still pick them in the Curriculum Builder.
        </div>
      )}
      {product === 'careerpilot' && (
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 14 }}>
          <div style={{ display: 'inline-flex', background: '#f1f5f9', borderRadius: 10, padding: 3, flexWrap: 'wrap' }}>
            {([['curriculum', '🧭 Year & track lessons'], ['generated', '🤖 AI-generated']] as const).map(([k, label]) => (
              <button key={k} onClick={() => setSourceView(k)}
                style={{ border: 'none', borderRadius: 8, padding: '7px 14px', fontSize: 13, fontWeight: 700, cursor: 'pointer',
                  background: sourceView === k ? '#fff' : 'transparent', color: sourceView === k ? '#0f172a' : '#64748b',
                  boxShadow: sourceView === k ? '0 1px 3px rgba(0,0,0,.1)' : 'none' }}>
                {label}
              </button>
            ))}
          </div>
          {sourceView === 'curriculum' && (
            <select value={stage} onChange={e => setStage(e.target.value)} aria-label="Year or track"
              style={{ padding: '8px 12px', border: '1.5px solid #e2e8f0', borderRadius: 8, fontSize: 13.5, background: '#fff', minWidth: 190 }}>
              <option value="">All years and tracks</option>
              {stages.map(st => <option key={st.key} value={st.key}>{st.label}</option>)}
            </select>
          )}
          <span style={{ fontSize: 12.5, color: '#64748b', flex: '1 1 220px' }}>Day-to-day editing of these lessons happens in the CareerPilot Content Builder.</span>
        </div>
      )}

      {/* Source toggle (All content): keep CareerPilot's auto-generated content out of the curriculum view */}
      {product === 'all' && <div style={{ display: 'inline-flex', background: '#f1f5f9', borderRadius: 10, padding: 3, marginBottom: 14 }}>
        {([['curriculum', '📚 Curriculum content'], ['generated', '🤖 AI-generated (CareerPilot)']] as const).map(([k, label]) => (
          <button key={k} onClick={() => setSourceView(k)}
            style={{ border: 'none', borderRadius: 8, padding: '7px 14px', fontSize: 13, fontWeight: 700, cursor: 'pointer',
              background: sourceView === k ? '#fff' : 'transparent', color: sourceView === k ? '#0f172a' : '#64748b',
              boxShadow: sourceView === k ? '0 1px 3px rgba(0,0,0,.1)' : 'none' }}>
            {label}
          </button>
        ))}
      </div>}
      {product !== 'lms' && sourceView === 'generated' && (
        <div style={{ fontSize: 12.5, color: '#64748b', background: '#eef2ff', border: '1px solid #e0e7ff', borderRadius: 8, padding: '8px 12px', marginBottom: 14 }}>
          These lessons are auto-generated by the CareerPilot assessment funnel and are hidden from the Curriculum Builder to keep your offline-class content clean.
        </div>
      )}

      {/* Type tabs */}
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '16px' }}>
        {ALL_TYPES.map(t => (
          <button
            key={t.key}
            onClick={() => setActiveType(t.key as any)}
            style={{
              padding: '7px 14px', borderRadius: '20px', fontSize: '13px', fontWeight: 600,
              cursor: 'pointer', border: '1.5px solid',
              borderColor: activeType === t.key ? '#0f172a' : '#e2e8f0',
              background: activeType === t.key ? '#0f172a' : '#fff',
              color: activeType === t.key ? '#fff' : '#475569',
              transition: 'all 0.15s',
            }}
          >
            {t.icon} {t.label}
            {counts[t.key] !== undefined && (
              <span style={{
                marginLeft: '6px', background: activeType === t.key ? 'rgba(255,255,255,0.2)' : '#f1f5f9',
                color: activeType === t.key ? '#fff' : '#64748b',
                borderRadius: '10px', padding: '1px 7px', fontSize: '11px',
              }}>
                {t.key === 'all' ? total : (items.filter(i => i.type === t.key).length)}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Filters */}
      <div style={{ display: 'flex', gap: '12px', marginBottom: '24px', flexWrap: 'wrap' }}>
        <input
          type="text"
          placeholder="Search by title, tag..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          style={{
            flex: 1, minWidth: '200px', padding: '9px 14px',
            border: '1.5px solid #e2e8f0', borderRadius: '8px',
            fontSize: '14px', outline: 'none',
          }}
        />
        <select
          value={topicFilter}
          onChange={e => setTopicFilter(e.target.value)}
          style={{
            padding: '9px 14px', border: '1.5px solid #e2e8f0',
            borderRadius: '8px', fontSize: '14px', minWidth: '180px', background: '#fff',
          }}
        >
          <option value="">All Topics</option>
          {topicTags.map(tag => (
            <option key={tag} value={tag}>{tag}</option>
          ))}
        </select>
        <button
          onClick={() => setOnlyUnmapped(v => !v)}
          title="Content with no canonical skill is invisible to CareerPilot's adaptive plan."
          style={{
            padding: '9px 14px', borderRadius: '8px', fontSize: '14px', fontWeight: 600,
            cursor: 'pointer', whiteSpace: 'nowrap',
            border: `1.5px solid ${onlyUnmapped ? '#b45309' : '#e2e8f0'}`,
            background: onlyUnmapped ? '#fffbeb' : '#fff',
            color: onlyUnmapped ? '#92400e' : '#64748b',
          }}
        >
          ⚠️ Not skill-mapped
        </button>
        <button
          onClick={checkVideoStatus}
          disabled={checking}
          title="Ask Bunny which videos finished, are still processing, or failed. This also runs on its own every 10 minutes."
          style={{
            padding: '9px 14px', borderRadius: '8px', fontSize: '14px', fontWeight: 600,
            cursor: checking ? 'wait' : 'pointer', whiteSpace: 'nowrap',
            border: '1.5px solid #e2e8f0', background: '#fff', color: '#475569',
          }}
        >
          {checking ? 'Checking…' : '🎞️ Check video status'}
        </button>
      </div>

      {notice && (
        <div role="status" style={{
          display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'flex-start',
          marginBottom: 18, padding: '10px 14px', borderRadius: 8, fontSize: 13.5, lineHeight: 1.5,
          background: notice.tone === 'ok' ? '#f0fdf4' : notice.tone === 'warn' ? '#fffbeb' : '#fef2f2',
          border: `1px solid ${notice.tone === 'ok' ? '#bbf7d0' : notice.tone === 'warn' ? '#fde68a' : '#fecaca'}`,
          color: notice.tone === 'ok' ? '#166534' : notice.tone === 'warn' ? '#92400e' : '#991b1b',
        }}>
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)} aria-label="Dismiss"
            style={{ border: 'none', background: 'none', color: 'inherit', cursor: 'pointer', fontSize: 16, lineHeight: 1 }}>×</button>
        </div>
      )}

      {/* Content grid */}
      {loading ? (
        <div style={{ textAlign: 'center', padding: '60px', color: '#94a3b8' }}>
          Loading content library...
        </div>
      ) : items.length === 0 ? (
        <div style={{
          textAlign: 'center', padding: '80px 24px',
          background: '#f8fafc', borderRadius: '12px',
          border: '1.5px dashed #e2e8f0',
        }}>
          <div style={{ fontSize: '48px', marginBottom: '16px' }}>📭</div>
          <h3 style={{ color: '#0f172a', margin: '0 0 8px' }}>No content yet</h3>
          <p style={{ color: '#64748b', margin: '0 0 20px' }}>
            Add your first content item to the library.
          </p>
          <button
            onClick={() => navigate('/learning-library/create')}
            style={{
              background: '#0f172a', color: '#fff', border: 'none',
              borderRadius: '8px', padding: '10px 20px',
              fontWeight: 600, fontSize: '14px', cursor: 'pointer',
            }}
          >
            + Add Content
          </button>
        </div>
      ) : (
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))',
          gap: '16px',
        }}>
          {items.slice(0, shown).map(item => (
            <ContentCard
              key={item._id}
              item={item}
              onEdit={() => item.type === 'interactive_lesson'
                ? navigate(`/interactive-lessons/edit/${item.conceptLessonId || item._id}`)
                : navigate(`/learning-library/edit/${item._id}`)
              }
              onPreview={() => setPreviewId(item._id)}
              onDelete={() => handleDelete(item)}
              onTogglePublish={() => handleTogglePublish(item)}
              onRelink={() => setRelinkItem(item)}
              isDeleting={deleting === item._id}
              isToggling={toggling === item._id}
              fmtDuration={fmtDuration}
            />
          ))}
        </div>
      )}
      {!loading && items.length > shown && (
        <div style={{ textAlign: 'center', margin: '20px 0 4px' }}>
          <button onClick={() => setShown(n => n + PAGE)}
            style={{ border: '1.5px solid #cbd5e1', background: '#fff', color: '#051D64', borderRadius: 8, padding: '9px 18px', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>
            Show more <span style={{ color: '#64748b', fontWeight: 600 }}>({(items.length - shown).toLocaleString('en-IN')} more)</span>
          </button>
        </div>
      )}

      {previewId && <ContentPreviewModal contentId={previewId} onClose={() => setPreviewId(null)} />}
      {relinkItem && (
        <RelinkBunnyModal
          item={relinkItem}
          onClose={() => setRelinkItem(null)}
          onLinked={(updated, message) => {
            setItems(prev => prev.map(i => i._id === updated._id ? { ...i, ...updated } : i));
            setNotice({ tone: 'ok', text: `"${updated.title}": ${message}` });
            setRelinkItem(null);
          }}
        />
      )}
    </div>
  );
}

interface CardProps {
  item: ContentLibraryItem;
  onEdit: () => void;
  onPreview: () => void;
  onDelete: () => void;
  onTogglePublish: () => void;
  onRelink: () => void;
  isDeleting: boolean;
  isToggling: boolean;
  fmtDuration: (m: number) => string;
}

/**
 * Bunny's encode state, as the server last read it. Bunny's own player shows "Processing
 * video" for a failed encode too, so without this a dead recording looked nearly ready.
 * undefined = not checked yet (the sweep runs every 10 minutes).
 */
function bunnyState(item: ContentLibraryItem): 'ready' | 'processing' | 'failed' | 'unknown' | null {
  if (item.type !== 'video' || item.videoSource !== 'bunny' || !item.bunnyVideoId) return null;
  const s = item.bunnyStatus;
  if (s === 4) return 'ready';
  if (s === 5 || s === 6) return 'failed';
  if (typeof s === 'number') return 'processing';
  return 'unknown';
}

function ContentCard({ item, onEdit, onPreview, onDelete, onTogglePublish, onRelink, isDeleting, isToggling, fmtDuration }: CardProps) {
  const color  = CONTENT_TYPE_COLORS[item.type] || '#64748b';
  const icon   = CONTENT_TYPE_ICONS[item.type]  || '📄';
  const label  = CONTENT_TYPE_LABELS[item.type] || item.type;
  const video  = bunnyState(item);
  const canRelink = video !== null && video !== 'ready';

  return (
    <div style={{
      background: '#fff', borderRadius: '12px',
      border: '1.5px solid #e2e8f0',
      overflow: 'hidden',
      transition: 'box-shadow 0.15s',
      boxShadow: '0 1px 4px rgba(0,0,0,0.04)',
    }}>
      {/* Color band */}
      <div style={{ height: '4px', background: color }} />

      {/* Video thumbnail */}
      {item.type === 'video' && item.videoThumbnail && (
        <div style={{ height: '150px', background: '#0f172a', overflow: 'hidden', position: 'relative' }}>
          <img src={item.videoThumbnail} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} onError={e => { (e.currentTarget.parentElement as HTMLElement).style.display = 'none'; }} />
          <span style={{ position: 'absolute', right: '8px', bottom: '8px', background: 'rgba(0,0,0,.6)', color: '#fff', borderRadius: '6px', padding: '2px 8px', fontSize: '12px', fontWeight: 600 }}>▶ Video</span>
        </div>
      )}

      <div style={{ padding: '16px' }}>
        {/* Type badge + publish toggle */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
          <span style={{
            display: 'inline-flex', alignItems: 'center', gap: '5px',
            background: `${color}15`, color, borderRadius: '6px',
            padding: '3px 10px', fontSize: '12px', fontWeight: 600,
          }}>
            {icon} {label}
          </span>
          <button
            onClick={onTogglePublish}
            disabled={isToggling}
            title={item.isPublished ? 'Click to unpublish' : 'Click to publish'}
            style={{
              background: item.isPublished ? '#dcfce7' : '#f1f5f9',
              color:      item.isPublished ? '#16a34a' : '#94a3b8',
              border: 'none', borderRadius: '12px',
              padding: '3px 10px', fontSize: '12px', fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {isToggling ? '...' : item.isPublished ? '● Published' : '○ Draft'}
          </button>
        </div>

        {/* Title */}
        <h3 style={{
          margin: '0 0 6px', fontSize: '15px', fontWeight: 700,
          color: '#0f172a', lineHeight: 1.3,
        }}>
          {item.title}
        </h3>

        {/* Bunny encode state — a failed video must not pass for a published one */}
        {video === 'failed' && (
          <div title="Bunny could not process this upload, so students see an error instead of the class. Relink it to the copy that plays in Bunny, or upload it again."
            style={{ margin: '0 0 8px', display: 'inline-block', background: '#fef2f2', color: '#b91c1c', border: '1px solid #fecaca',
              borderRadius: 4, padding: '2px 8px', fontSize: 11, fontWeight: 700 }}>
            ⛔ Failed on Bunny — won't play
          </div>
        )}
        {video === 'processing' && (
          <div title="Bunny is still preparing this video. If this stays for more than an hour, use Check video status."
            style={{ margin: '0 0 8px', display: 'inline-block', background: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe',
              borderRadius: 4, padding: '2px 8px', fontSize: 11, fontWeight: 700 }}>
            ⏳ Processing on Bunny
          </div>
        )}

        {/* Where a CareerPilot row is taught */}
        {item.cpUnit && (
          <div title={item.cpUnit.unitCode || undefined} style={{ margin: '0 0 8px', fontSize: '12px', color: '#1F6F7E', fontWeight: 600, lineHeight: 1.4 }}>
            🧭 {item.cpUnit.stageLabel}{item.cpUnit.title ? ` · ${item.cpUnit.title}` : ''}
          </div>
        )}

        {/* Description */}
        {item.description && (
          <p style={{
            margin: '0 0 10px', fontSize: '13px', color: '#64748b',
            lineHeight: 1.5, overflow: 'hidden',
            display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical',
          }}>
            {item.description}
          </p>
        )}

        {/* Skill mapping — the difference between content a plan can serve and content it cannot */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginBottom: '10px' }}>
          {(item.skillKeys || []).length > 0 ? (
            <>
              {(item.skillKeys || []).slice(0, 3).map(key => (
                <span key={key} style={{
                  background: '#dcfce7', color: '#166534',
                  borderRadius: '4px', padding: '2px 8px', fontSize: '11px', fontWeight: 600,
                }}>
                  {key}
                </span>
              ))}
              {(item.skillKeys || []).length > 3 && (
                <span style={{ color: '#94a3b8', fontSize: '11px', alignSelf: 'center' }}>
                  +{(item.skillKeys || []).length - 3}
                </span>
              )}
            </>
          ) : (
            <span
              title="No canonical skill — CareerPilot's adaptive plan cannot find this content. Edit it to map a skill."
              style={{
                background: '#fffbeb', color: '#92400e', border: '1px solid #fde68a',
                borderRadius: '4px', padding: '2px 8px', fontSize: '11px', fontWeight: 600,
              }}
            >
              ⚠️ Not skill-mapped
            </span>
          )}
        </div>

        {/* Tags */}
        {item.topicTags?.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginBottom: '10px' }}>
            {item.topicTags.slice(0, 4).map(tag => (
              <span key={tag} style={{
                background: '#f1f5f9', color: '#475569',
                borderRadius: '4px', padding: '2px 8px', fontSize: '11px',
              }}>
                {tag}
              </span>
            ))}
            {item.topicTags.length > 4 && (
              <span style={{ color: '#94a3b8', fontSize: '11px', padding: '2px 4px' }}>
                +{item.topicTags.length - 4}
              </span>
            )}
          </div>
        )}

        {/* Stats row */}
        <div style={{
          display: 'flex', gap: '16px',
          borderTop: '1px solid #f1f5f9', paddingTop: '10px',
          marginTop: '4px', fontSize: '12px', color: '#94a3b8',
        }}>
          {item.estimatedDuration > 0 && (
            <span>⏱ {fmtDuration(item.estimatedDuration)}</span>
          )}
          {item.usageCount > 0 && (
            <span>📋 Used in {item.usageCount} plan{item.usageCount !== 1 ? 's' : ''}</span>
          )}
          {item.viewCount > 0 && (
            <span>👁 {item.viewCount} views</span>
          )}
          {item.difficulty && (
            <span style={{ textTransform: 'capitalize' }}>
              {item.difficulty === 'beginner' ? '🟢' : item.difficulty === 'intermediate' ? '🟡' : '🔴'}{' '}
              {item.difficulty}
            </span>
          )}
        </div>

        {/* Actions */}
        <div style={{ display: 'flex', gap: '8px', marginTop: '12px' }}>
          <button
            onClick={onPreview}
            title="Preview exactly how students see this"
            style={{
              flex: 1, padding: '8px', border: '1.5px solid #c7d2fe',
              borderRadius: '7px', background: '#eef2ff', color: '#4f46e5',
              fontSize: '13px', fontWeight: 600, cursor: 'pointer',
            }}
          >
            👁️ Preview
          </button>
          <button
            onClick={onEdit}
            style={{
              flex: 1, padding: '8px', border: '1.5px solid #e2e8f0',
              borderRadius: '7px', background: '#fff', color: '#374151',
              fontSize: '13px', fontWeight: 600, cursor: 'pointer',
            }}
          >
            ✏️ Edit
          </button>
          {canRelink && (
            <button
              onClick={onRelink}
              title="Point this video at a different Bunny video — the copy that plays"
              style={{
                padding: '8px 10px', border: '1.5px solid #fecaca',
                borderRadius: '7px', background: video === 'failed' ? '#fef2f2' : '#fff', color: '#b91c1c',
                fontSize: '13px', fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap',
              }}
            >
              🔗 Relink
            </button>
          )}
          <button
            onClick={onDelete}
            disabled={isDeleting}
            style={{
              padding: '8px 12px', border: '1.5px solid #fecaca',
              borderRadius: '7px', background: '#fff', color: '#dc2626',
              fontSize: '13px', fontWeight: 600, cursor: 'pointer',
            }}
          >
            {isDeleting ? '...' : '🗑'}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Relink a library video to a different Bunny video.
 *
 * The usual case: the upload the row points at failed, and the class was uploaded again
 * (or straight into Bunny) under a new Video ID. The server checks the new ID with Bunny
 * and refuses one that is missing or failed too.
 */
function RelinkBunnyModal({ item, onClose, onLinked }: {
  item: ContentLibraryItem;
  onClose: () => void;
  onLinked: (updated: ContentLibraryItem, message: string) => void;
}) {
  const [videoId, setVideoId] = useState('');
  const [saving,  setSaving]  = useState(false);
  const [error,   setError]   = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!videoId.trim()) { setError('Paste the Video ID of the copy that plays in Bunny.'); return; }
    setSaving(true); setError('');
    try {
      const r = await learningContentLibraryApi.relinkBunnyVideo(item._id, videoId.trim());
      onLinked(r.item, r.message);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not relink the video.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="relink-title" onClick={onClose}
      style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,.45)', zIndex: 1050, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <form onSubmit={submit} onClick={e => e.stopPropagation()}
        style={{ background: '#fff', borderRadius: 12, width: '100%', maxWidth: 520, padding: 22, boxShadow: '0 20px 50px rgba(0,0,0,.25)' }}>
        <h3 id="relink-title" style={{ margin: '0 0 4px', fontSize: 18, fontWeight: 700, color: '#0f172a' }}>🔗 Relink Bunny video</h3>
        <div style={{ fontSize: 14, color: '#334155', fontWeight: 600, marginBottom: 14 }}>{item.title}</div>

        <div style={{ fontSize: 12.5, color: '#64748b', marginBottom: 4 }}>Links to now</div>
        <code style={{ display: 'block', fontSize: 12.5, background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 6, padding: '6px 10px', marginBottom: 14, wordBreak: 'break-all' }}>
          {item.bunnyVideoId}
        </code>

        <label htmlFor="relink-id" style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#0f172a', marginBottom: 6 }}>
          Video ID of the copy that plays
        </label>
        <input id="relink-id" autoFocus value={videoId} onChange={e => { setVideoId(e.target.value); setError(''); }}
          placeholder="e.g. 4078a323-edd1-4de2-8b90-b77a7b1a17c9, or a Bunny link"
          style={{ width: '100%', padding: '9px 12px', border: `1.5px solid ${error ? '#fca5a5' : '#cbd5e1'}`, borderRadius: 8, fontSize: 14, boxSizing: 'border-box' }} />
        <div style={{ fontSize: 12.5, color: '#64748b', marginTop: 6, lineHeight: 1.5 }}>
          In the Bunny dashboard, open the video that plays and copy its <b>Video ID</b>. A link with the ID in it works too.
          We check it with Bunny before saving.
        </div>
        {error && <div role="alert" style={{ marginTop: 10, fontSize: 13, color: '#b91c1c', lineHeight: 1.5 }}>{error}</div>}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 18 }}>
          <button type="button" onClick={onClose}
            style={{ border: '1.5px solid #e2e8f0', background: '#fff', color: '#475569', borderRadius: 8, padding: '9px 16px', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
            Cancel
          </button>
          <button type="submit" disabled={saving}
            style={{ border: 'none', background: '#051D64', color: '#fff', borderRadius: 8, padding: '9px 18px', fontSize: 14, fontWeight: 700, cursor: saving ? 'wait' : 'pointer' }}>
            {saving ? 'Checking with Bunny…' : 'Check & relink'}
          </button>
        </div>
      </form>
    </div>
  );
}
