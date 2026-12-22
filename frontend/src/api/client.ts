import { getApiBaseUrl, IS_MOCK_MODE } from '@/config/env';
import type {
  ApiErrorBody,
  AuthResponse,
  FriendRequest,
  GameMode,
  Group,
  MatchSummary,
  Outing,
  Payment,
  RefreshResponse,
  User,
} from '@/types/contract';

const STORAGE_KEYS = {
  access: 'billbite_access_token',
  refresh: 'billbite_refresh_token',
  user: 'billbite_user',
} as const;

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export const tokenStorage = {
  getAccess(): string | null {
    return localStorage.getItem(STORAGE_KEYS.access);
  },
  getRefresh(): string | null {
    return localStorage.getItem(STORAGE_KEYS.refresh);
  },
  getUser(): User | null {
    const raw = localStorage.getItem(STORAGE_KEYS.user);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as User;
    } catch {
      return null;
    }
  },
  setSession(access: string, refresh: string, user?: User): void {
    localStorage.setItem(STORAGE_KEYS.access, access);
    localStorage.setItem(STORAGE_KEYS.refresh, refresh);
    if (user) {
      localStorage.setItem(STORAGE_KEYS.user, JSON.stringify(user));
    }
  },
  clear(): void {
    localStorage.removeItem(STORAGE_KEYS.access);
    localStorage.removeItem(STORAGE_KEYS.refresh);
    localStorage.removeItem(STORAGE_KEYS.user);
  },
};

type AuthClearedListener = () => void;
const authClearedListeners = new Set<AuthClearedListener>();

export function onAuthCleared(listener: AuthClearedListener): () => void {
  authClearedListeners.add(listener);
  return () => authClearedListeners.delete(listener);
}

function notifyAuthCleared(): void {
  tokenStorage.clear();
  for (const listener of authClearedListeners) {
    listener();
  }
}

let refreshPromise: Promise<string | null> | null = null;

export async function refreshAccessToken(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    const refresh = tokenStorage.getRefresh();
    if (!refresh) return null;

    if (IS_MOCK_MODE) {
      const { mockApi } = await import('@/mocks/mockBackend');
      try {
        const res = await mockApi.refresh(refresh);
        tokenStorage.setSession(res.access, res.refresh ?? refresh);
        return res.access;
      } catch {
        notifyAuthCleared();
        return null;
      }
    }

    try {
      const response = await fetch(`${getApiBaseUrl()}/api/v1/auth/refresh/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh }),
      });
      if (!response.ok) {
        notifyAuthCleared();
        return null;
      }
      const data = (await response.json()) as RefreshResponse;
      tokenStorage.setSession(data.access, data.refresh ?? refresh);
      return data.access;
    } catch {
      return null;
    }
  })();

  try {
    return await refreshPromise;
  } finally {
    refreshPromise = null;
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  auth?: boolean;
  retryOn401?: boolean;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, auth = true, retryOn401 = true } = options;

  if (IS_MOCK_MODE) {
    const { mockRequest } = await import('@/mocks/mockBackend');
    return mockRequest<T>(path, { method, body, auth });
  }

  const headers: Record<string, string> = {};
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (auth) {
    const access = tokenStorage.getAccess();
    if (access) {
      headers.Authorization = `Bearer ${access}`;
    }
  }

  const response = await fetch(`${getApiBaseUrl()}/api/v1${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (response.status === 401 && auth && retryOn401) {
    const nextAccess = await refreshAccessToken();
    if (nextAccess) {
      return request<T>(path, { method, body, auth, retryOn401: false });
    }
    notifyAuthCleared();
  }

  if (!response.ok) {
    let code = 'SERVER_ERROR';
    let message = `Request failed (${response.status})`;
    try {
      const parsed = (await response.json()) as Partial<ApiErrorBody>;
      if (parsed.error?.code) code = parsed.error.code;
      if (parsed.error?.message) message = parsed.error.message;
    } catch {
      // Ignore non-JSON error body
    }
    throw new ApiError(response.status, code, message);
  }

  return (await response.json()) as T;
}

export const api = {
  signup(payload: { username: string; display_name: string; password: string }): Promise<AuthResponse> {
    return request<AuthResponse>('/auth/signup/', {
      method: 'POST',
      body: payload,
      auth: false,
    });
  },

  login(payload: { username: string; password: string }): Promise<AuthResponse> {
    return request<AuthResponse>('/auth/login/', {
      method: 'POST',
      body: payload,
      auth: false,
    });
  },

  async logout(): Promise<{ ok: true }> {
    const refresh = tokenStorage.getRefresh();
    try {
      if (refresh) {
        return await request<{ ok: true }>('/auth/logout/', {
          method: 'POST',
          body: { refresh },
          retryOn401: false,
        });
      }
      return { ok: true };
    } finally {
      tokenStorage.clear();
    }
  },

  getMe(): Promise<User> {
    return request<User>('/me/');
  },

  searchUsers(q: string): Promise<User[]> {
    const params = new URLSearchParams({ q });
    return request<User[]>(`/users/?${params.toString()}`);
  },

  getFriends(): Promise<User[]> {
    return request<User[]>('/friends/');
  },

  getFriendRequests(): Promise<FriendRequest[]> {
    return request<FriendRequest[]>('/friend-requests/');
  },

  sendFriendRequest(recipientId: string): Promise<FriendRequest> {
    return request<FriendRequest>('/friend-requests/', {
      method: 'POST',
      body: { recipient_id: recipientId },
    });
  },

  respondFriendRequest(requestId: string, action: 'accept' | 'decline'): Promise<FriendRequest> {
    return request<FriendRequest>(`/friend-requests/${requestId}/respond/`, {
      method: 'POST',
      body: { action },
    });
  },

  removeFriend(userId: string): Promise<{ ok: true }> {
    return request<{ ok: true }>(`/friends/${userId}/`, {
      method: 'DELETE',
    });
  },

  getGroups(): Promise<Group[]> {
    return request<Group[]>('/groups/');
  },

  createGroup(payload: { name?: string; member_ids: string[] }): Promise<Group> {
    return request<Group>('/groups/', {
      method: 'POST',
      body: payload,
    });
  },

  getGroup(groupId: string): Promise<Group> {
    return request<Group>(`/groups/${groupId}/`);
  },

  getGroupOutings(groupId: string): Promise<Outing[]> {
    return request<Outing[]>(`/groups/${groupId}/outings/`);
  },

  getGroupPayments(groupId: string): Promise<Payment[]> {
    return request<Payment[]>(`/groups/${groupId}/payments/`);
  },

  createOuting(
    groupId: string,
    payload: {
      treat: string;
      mode: GameMode;
      participant_ids: string[];
      exempt_ids: string[];
    }
  ): Promise<Outing> {
    return request<Outing>(`/groups/${groupId}/outings/`, {
      method: 'POST',
      body: payload,
    });
  },

  getOuting(outingId: string): Promise<Outing> {
    return request<Outing>(`/outings/${outingId}/`);
  },

  updateOuting(
    outingId: string,
    payload: {
      treat: string;
      mode: GameMode;
      participant_ids: string[];
      exempt_ids: string[];
    }
  ): Promise<Outing> {
    return request<Outing>(`/outings/${outingId}/`, {
      method: 'PATCH',
      body: payload,
    });
  },

  getOutingMatches(outingId: string): Promise<MatchSummary[]> {
    return request<MatchSummary[]>(`/outings/${outingId}/matches/`);
  },

  confirmPayment(
    outingId: string,
    payload: { amount: string; note?: string }
  ): Promise<Payment> {
    return request<Payment>(`/outings/${outingId}/payment/`, {
      method: 'POST',
      body: payload,
    });
  },
};
