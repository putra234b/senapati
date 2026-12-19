import type {
  AdminAuthStatus,
  AdminStateResponse,
  BusinessSettings,
  MenuItem,
  Order,
  OrderStatus,
  OrderType,
  PublicCatalogResponse,
  RamadanConfig,
  RamadanItem,
} from '../../shared/types.ts';

const TOKEN_STORAGE_KEY = 'senapati_admin_token';

export function getStoredAdminToken(): string | null {
  try {
    return window.sessionStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredAdminToken(token: string | null) {
  try {
    if (token) {
      window.sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      window.sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage unavailability
  }
}

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredAdminToken();
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string> | undefined),
  };
  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(url, {
    ...options,
    headers,
    credentials: 'include',
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (typeof data?.error === 'string') message = data.error;
    } catch {
      // Ignore parse error
    }
    throw new Error(message);
  }
  return res.json() as Promise<T>;
}

export interface SubmitOrderItemPayload {
  menuItemId: string;
  isRamadan: boolean;
  quantity: number;
  selectedVariant?: string;
  addonIds: string[];
  notes?: string;
}

export interface SubmitOrderPayload {
  customerName: string;
  customerPhone: string;
  orderType: OrderType;
  tableNumber?: string;
  customerNotes?: string;
  items: SubmitOrderItemPayload[];
}

export interface TrackedOrder {
  orderCode: string;
  customerName: string;
  orderType: OrderType;
  tableNumber?: string;
  items: Order['items'];
  totalK: number;
  status: OrderStatus;
  createdAt: string;
  updatedAt: string;
}

export const api = {
  getCatalog: () => request<PublicCatalogResponse>('/api/public/catalog'),

  submitOrder: (payload: SubmitOrderPayload) =>
    request<Order>('/api/orders', { method: 'POST', body: JSON.stringify(payload) }),

  lookupOrder: (orderCode: string) =>
    request<TrackedOrder>(`/api/orders/${encodeURIComponent(orderCode.trim())}`),

  // Admin auth
  getAdminAuthStatus: () => request<AdminAuthStatus>('/api/admin/auth/status'),

  setupAdmin: async (username: string, password: string) => {
    const res = await request<{ username: string; token: string }>('/api/admin/auth/setup', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
    setStoredAdminToken(res.token);
    return res;
  },

  loginAdmin: async (username: string, password: string) => {
    const res = await request<{ username: string; token: string }>('/api/admin/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
    setStoredAdminToken(res.token);
    return res;
  },

  logoutAdmin: async () => {
    try {
      await request<{ ok: boolean }>('/api/admin/auth/logout', { method: 'POST' });
    } finally {
      setStoredAdminToken(null);
    }
  },

  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ ok: boolean }>('/api/admin/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),

  // Admin data
  getAdminState: () => request<AdminStateResponse>('/api/admin/state'),

  updateSettings: (settings: Partial<BusinessSettings>) =>
    request<BusinessSettings>('/api/admin/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    }),

  createMenuItem: (item: Partial<MenuItem>) =>
    request<MenuItem>('/api/admin/menu', { method: 'POST', body: JSON.stringify(item) }),

  updateMenuItem: (id: string, item: Partial<MenuItem>) =>
    request<MenuItem>(`/api/admin/menu/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(item),
    }),

  deleteMenuItem: (id: string) =>
    request<{ ok: boolean }>(`/api/admin/menu/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  updateRamadanConfig: (config: Partial<RamadanConfig>) =>
    request<RamadanConfig>('/api/admin/ramadan/config', {
      method: 'PUT',
      body: JSON.stringify(config),
    }),

  createRamadanItem: (item: Partial<RamadanItem>) =>
    request<RamadanItem>('/api/admin/ramadan/items', {
      method: 'POST',
      body: JSON.stringify(item),
    }),

  updateRamadanItem: (id: string, item: Partial<RamadanItem>) =>
    request<RamadanItem>(`/api/admin/ramadan/items/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(item),
    }),

  deleteRamadanItem: (id: string) =>
    request<{ ok: boolean }>(`/api/admin/ramadan/items/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  updateOrderStatus: (id: string, status: OrderStatus) =>
    request<Order>(`/api/admin/orders/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),

  deleteOrder: (id: string) =>
    request<{ ok: boolean }>(`/api/admin/orders/${encodeURIComponent(id)}`, { method: 'DELETE' }),
};
