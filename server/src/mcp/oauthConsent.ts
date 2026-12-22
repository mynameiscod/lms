import { McpIdentity } from './identity';
import { McpClient, McpError, parseScopes } from './oauthPolicy';
import { canUseTool, tools } from './tools';

/** A separate, explicit consent choice when a cached request omits usable read
 * domains. The normal approval retains the exact request. Never apply this
 * offer to an existing grant or a refresh request. */
export function readConsentOffer(identity: McpIdentity, client: McpClient, requested: string[]) {
  const reads = [...new Set(tools.filter(tool => tool.annotations.readOnlyHint && canUseTool(identity, client.scopes, tool)).map(tool => tool.scope))];
  if (!reads.some(scope => !requested.includes(scope))) return [];
  // A cached mixed request can opt in to additional reads without gaining any
  // unrequested write or offline scope. Preserve its exact original scopes.
  if (requested.includes('mcp_attendance_write')) {
    if (!requested.every(scope => client.scopes.includes(scope) && (scope === 'offline_access' || identity.permissions.includes(scope)))) return [];
    return [...new Set([...requested, ...reads])];
  }
  return ['mcp_connect', ...reads, ...(client.scopes.includes('offline_access') ? ['offline_access'] : [])];
}

/** Use only the server-stored offer shown at login, and recheck current access.
 * Newly added permissions must never expand what the user saw on that page. */
export function acceptReadConsent(offered: unknown, identity: McpIdentity, client: McpClient, requested: string[]) {
  const current = readConsentOffer(identity, client, requested);
  if (!Array.isArray(offered) || offered.length < 2 || !offered.includes('mcp_connect') ||
      !offered.some(scope => scope !== 'mcp_connect' && scope !== 'offline_access') ||
      !offered.every(scope => typeof scope === 'string' && current.includes(scope))) throw new McpError('invalid_scope', 403);
  if (requested.includes('mcp_attendance_write') && !requested.every(scope => offered.includes(scope))) throw new McpError('invalid_scope', 403);
  return parseScopes(offered.join(' '), client).join(' ');
}
