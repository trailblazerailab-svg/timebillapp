import type { LookupsResponse, ProjectLookup, TaskLookup, ClientLookup } from '@timebill/shared';

export const norm = (s: string) => s.trim().toLowerCase();

export function findClient(l: LookupsResponse, name: string): ClientLookup | undefined {
  const n = norm(name);
  return n ? l.clients.find((c) => norm(c.name) === n) : undefined;
}
export function findProject(l: LookupsResponse, client: string, name: string): ProjectLookup | undefined {
  const n = norm(name);
  return n ? findClient(l, client)?.projects.find((p) => norm(p.name) === n) : undefined;
}
export function findTask(l: LookupsResponse, client: string, project: string, name: string): TaskLookup | undefined {
  const n = norm(name);
  return n ? findProject(l, client, project)?.tasks.find((t) => norm(t.name) === n) : undefined;
}
export const clientNames = (l: LookupsResponse) => l.clients.map((c) => c.name);
/** Narrowed: only projects under the chosen client. A new client gives an empty list. */
export const projectNames = (l: LookupsResponse, client: string) =>
  findClient(l, client)?.projects.map((p) => p.name) ?? [];
/** Narrowed: only tasks under the chosen project. */
export const taskNames = (l: LookupsResponse, client: string, project: string) =>
  findProject(l, client, project)?.tasks.map((t) => t.name) ?? [];
