/** Fetch helpers shared by the lab Progress views. */
export const base = () => (process.env.REACT_APP_API_URL || '/api/v1');
export const headers = () => {
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  const t = localStorage.getItem('token'); if (t) h.Authorization = `Bearer ${t}`;
  const x = localStorage.getItem('tenantId'); if (x) h['X-Tenant-Id'] = x;
  return h;
};
export async function get(path: string) {
  const r = await fetch(`${base()}${path}`, { headers: headers() });
  const b = await r.json().catch(() => ({}));
  if (!r.ok || b.success === false) throw new Error(b.message || 'Failed');
  return b.data;
}

/** 'YYYY-MM-DD' in IST, `back` days ago. */
export const istDay = (back = 0) => new Date(Date.now() + 5.5 * 3600_000 - back * 86_400_000).toISOString().slice(0, 10);
