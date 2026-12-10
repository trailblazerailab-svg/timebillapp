import type { ClientLookup, LookupsResponse } from '@timebill/shared';

export const projectKey = (clientId: number, projectId: number) => `${clientId}:${projectId}`;

export function allKeys(l: LookupsResponse): string[] {
  return l.clients.flatMap((c) => c.projects.map((p) => projectKey(c.id, p.id)));
}

/** Selection is stored as the set of UNCHECKED keys, so new projects default to checked. */
export type Deselected = ReadonlySet<string>;

export function clientState(c: ClientLookup, deselected: Deselected): 'all' | 'some' | 'none' {
  const total = c.projects.length;
  const off = c.projects.filter((p) => deselected.has(projectKey(c.id, p.id))).length;
  if (off === 0) return 'all';
  if (off === total) return 'none';
  return 'some';
}
export function toggleClient(c: ClientLookup, deselected: Deselected, checked: boolean): Set<string> {
  const next = new Set(deselected);
  for (const p of c.projects) {
    const k = projectKey(c.id, p.id);
    if (checked) next.delete(k);
    else next.add(k);
  }
  return next;
}
export function toggleProject(key: string, deselected: Deselected, checked: boolean): Set<string> {
  const next = new Set(deselected);
  if (checked) next.delete(key);
  else next.add(key);
  return next;
}
export const selectAll = (): Set<string> => new Set();
export const clearAll = (l: LookupsResponse): Set<string> => new Set(allKeys(l));

export function selectedKeys(l: LookupsResponse, deselected: Deselected): string[] {
  return allKeys(l).filter((k) => !deselected.has(k));
}
/** The `projects` query value. undefined means "everything" (nothing unchecked). */
export function projectsParam(l: LookupsResponse, deselected: Deselected): string[] | undefined {
  const keys = allKeys(l);
  if (!keys.some((k) => deselected.has(k))) return undefined;
  return keys.filter((k) => !deselected.has(k));
}
