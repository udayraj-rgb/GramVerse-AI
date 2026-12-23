import type { AuthSession, Village, Complaint, Household, InfrastructureAsset, PanchayatNotice } from '../types';

export interface Snapshot {
  session: AuthSession;
  seedHouseholdIds?: string[];
  villages: Village[];
  complaints: (Complaint & { hasPhoto?: boolean })[];
  households: Household[];
  infrastructure: InfrastructureAsset[];
  notices: PanchayatNotice[];
}

const root = (import.meta.env.VITE_API_BASE_URL ||
  (['localhost', '127.0.0.1'].includes(location.hostname) ? 'http://localhost:8000/api/v1' : '/api/v1')
).replace(/\/$/, '') + '/portal';

export class PortalError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function request(path: string, token: string, method = 'GET', body?: unknown, signal?: AbortSignal) {
  const response = await fetch(root + path, {
    method, cache: 'no-store', signal: signal ?? AbortSignal.timeout(20000),
    headers: {
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {})
    },
    body: body ? JSON.stringify(body) : undefined
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new PortalError(response.status, typeof error.detail === 'string'
      ? error.detail : error.detail?.[0]?.msg || 'Unable to save. Check your details and retry.');
  }
  return response;
}

export async function portal(path: string, token: string, method = 'GET', body?: unknown) {
  return (await request(path, token, method, body)).json();
}
