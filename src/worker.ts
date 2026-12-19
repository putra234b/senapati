
import {
  SEED_CATEGORIES,
  SEED_MENU_ITEMS,
  SEED_RAMADAN_CONFIG,
  SEED_SETTINGS,
  SEED_UPLOADED_ASSETS,
} from '../shared/seedData.ts';

import type {
  Order,
  OrderItem,
  OrderStatus,
  OrderType,
  MenuItem,
  RamadanItem,
} from '../shared/types.ts';

interface Env {
  DB: any;
  ASSETS: { fetch: (request: Request) => Promise<Response> };
}

interface Store {
  settings: any;
  menuItems: MenuItem[];
  ramadanConfig: any;
  ramadanItems: RamadanItem[];
  orders: Order[];
  orderSeq: number;
  uploadedAssets: any[];
  adminAuth: null | {
    username: string;
    salt: string;
    hash: string;
    iterations: number;
  };
  sessions: {
    tokenHash: string;
    username: string;
    expiresAt: number;
  }[];
}

const SESSION_COOKIE = 'senapati_admin_session';
const SESSION_TTL = 7 * 24 * 60 * 60 * 1000;

function json(data: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...headers,
    },
  });
}

function error(message: string, status = 400) {
  return json({ error: message }, status);
}

function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

async function sha256(value: string) {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(digest), b =>
    b.toString(16).padStart(2, '0'),
  ).join('');
}

async function passwordHash(password: string, salt: string, iterations = 120000) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );

  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: new TextEncoder().encode(salt),
      iterations,
      hash: 'SHA-256',
    },
    key,
    256,
  );

  return Array.from(new Uint8Array(bits), b =>
    b.toString(16).padStart(2, '0'),
  ).join('');
}

function equal(a: string, b: string) {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return result === 0;
}

async function getStore(env: Env): Promise<Store> {
  const row = await env.DB.prepare(
    'SELECT data FROM app_state WHERE id = 1',
  ).first();

  let store: Store;

  try {
    store = JSON.parse(row?.data || '{}');
  } catch {
    store = {} as Store;
  }

  if (!store.settings || !Array.isArray(store.menuItems)) {
    store = {
      settings: SEED_SETTINGS,
      menuItems: SEED_MENU_ITEMS,
      ramadanConfig: SEED_RAMADAN_CONFIG,
      ramadanItems: [],
      orders: [],
      orderSeq: 1001,
      uploadedAssets: SEED_UPLOADED_ASSETS,
      adminAuth: null,
      sessions: [],
    };
    await saveStore(env, store);
  }

  store.sessions ??= [];
  store.ramadanItems ??= [];
  store.orders ??= [];
  store.uploadedAssets ??= SEED_UPLOADED_ASSETS;
  store.orderSeq ??= 1001;

  return store;
}

async function saveStore(env: Env, store: Store) {
  await env.DB.prepare(`
    INSERT INTO app_state (id, data, updated_at)
    VALUES (1, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(id) DO UPDATE SET
      data = excluded.data,
      updated_at = CURRENT_TIMESTAMP
  `).bind(JSON.stringify(store)).run();
}

function getCookie(request: Request, name: string) {
  const cookie = request.headers.get('Cookie') || '';
  const found = cookie.split(';').map(v => v.trim())
    .find(v => v.startsWith(name + '='));
  return found ? found.slice(name.length + 1) : '';
}

async function getSession(request: Request, store: Store) {
  const bearer = request.headers.get('Authorization') || '';
  const token = bearer.startsWith('Bearer ')
    ? bearer.slice(7)
    : getCookie(request, SESSION_COOKIE);

  if (!token) return null;

  const tokenHash = await sha256(token);
  const session = store.sessions.find(
    s => s.tokenHash === tokenHash && s.expiresAt > Date.now(),
  );

  return session || null;
}

async function requireAdmin(request: Request, store: Store) {
  return await getSession(request, store);
}

async function createSession(store: Store, username: string) {
  const token = randomToken();

  store.sessions = store.sessions.filter(
    s => s.expiresAt > Date.now(),
  );

  store.sessions.push({
    tokenHash: await sha256(token),
    username,
    expiresAt: Date.now() + SESSION_TTL,
  });

  if (store.sessions.length > 20) store.sessions.shift();

  return token;
}

function sessionCookie(token: string) {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=604800`;
}

function clearCookie() {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

async function body(request: Request): Promise<any> {
  try {
    return await request.json();
  } catch {
    return {};
  }
}

function makeId(prefix = 'item') {
  return `${prefix}-${crypto.randomUUID()}`;
}

async function handleApi(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;

  const store = await getStore(env);

  // PUBLIC CATALOG
  if (path === '/api/public/catalog' && method === 'GET') {
    return json({
      settings: store.settings,
      categories: SEED_CATEGORIES,
      menuItems: store.menuItems.filter(item => item.available),
      addons: store.menuItems.filter(
        item => item.category === 'additional' && item.available,
      ),
      uploadedAssets: store.uploadedAssets,
      ramadan: {
        enabled: store.ramadanConfig.enabled,
        ...(store.ramadanConfig.enabled
          ? {
              config: store.ramadanConfig,
              items: store.ramadanItems.filter(item => item.available),
            }
          : {}),
      },
    });
  }

  // ORDER SUBMISSION
  if (path === '/api/orders' && method === 'POST') {
    const input = await body(request);

    if (!store.settings.orderingOpen) {
      return error('Pemesanan sedang ditutup.', 403);
    }

    if (!input.customerName?.trim()) {
      return error('Nama pelanggan wajib diisi.');
    }

    if (!['dine-in', 'takeaway'].includes(input.orderType)) {
      return error('Jenis pesanan tidak valid.');
    }

    if (input.orderType === 'dine-in' && !input.tableNumber) {
      return error('Nomor meja wajib diisi.');
    }

    if (!Array.isArray(input.items) || input.items.length === 0 || input.items.length > 50) {
      return error('Daftar pesanan tidak valid.');
    }

    const orderItems: OrderItem[] = [];

    for (const requested of input.items) {
      const quantity = Number(requested.quantity);

      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
        return error('Jumlah item tidak valid.');
      }

      const menu = requested.isRamadan
        ? store.ramadanItems.find(
            item => item.id === requested.menuItemId && item.available,
          )
        : store.menuItems.find(
            item => item.id === requested.menuItemId && item.available,
          );

      if (!menu || (requested.isRamadan && !store.ramadanConfig.enabled)) {
        return error('Menu tidak tersedia.');
      }

      const unitPriceK = menu.priceK;
      const addons = [];

      if (!requested.isRamadan && menu.allowAddons && Array.isArray(requested.addonIds)) {
        for (const addonId of requested.addonIds) {
          const addon = store.menuItems.find(
            item => item.id === addonId &&
              item.category === 'additional' &&
              item.available,
          );
          if (addon) {
            addons.push({
              id: addon.id,
              name: addon.name,
              priceK: addon.priceK,
            });
          }
        }
      }

      const addonTotal = addons.reduce((sum, a) => sum + a.priceK, 0);
      const lineTotalK = (unitPriceK + addonTotal) * quantity;

      orderItems.push({
        menuItemId: menu.id,
        isRamadan: Boolean(requested.isRamadan),
        name: menu.name,
        unitPriceK,
        quantity,
        selectedVariant: requested.selectedVariant,
        addons,
        notes: requested.notes || '',
        lineTotalK,
      });
    }

    const totalK = orderItems.reduce((sum, item) => sum + item.lineTotalK, 0);
    const now = new Date().toISOString();
    const orderCode = `SNP-${store.orderSeq++}`;

    const order: Order = {
      id: crypto.randomUUID(),
      orderCode,
      customerName: String(input.customerName).trim().slice(0, 100),
      customerPhone: String(input.customerPhone || '').slice(0, 30),
      orderType: input.orderType as OrderType,
      tableNumber: input.tableNumber,
      customerNotes: String(input.customerNotes || '').slice(0, 500),
      items: orderItems,
      totalK,
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    };

    store.orders.unshift(order);
    await saveStore(env, store);
    return json(order, 201);
  }

  // ORDER TRACKING
  const trackMatch = path.match(/^\/api\/orders\/([^/]+)$/);
  if (trackMatch && method === 'GET') {
    const code = decodeURIComponent(trackMatch[1]);
    const order = store.orders.find(o => o.orderCode === code);
    if (!order) return error('Pesanan tidak ditemukan.', 404);

    return json({
      orderCode: order.orderCode,
      customerName: order.customerName,
      orderType: order.orderType,
      tableNumber: order.tableNumber,
      items: order.items,
      totalK: order.totalK,
      status: order.status,
      createdAt: order.createdAt,
      updatedAt: order.updatedAt,
    });
  }

  // AUTH STATUS
  if (path === '/api/admin/auth/status' && method === 'GET') {
    const session = await getSession(request, store);
    return json({
      needsSetup: !store.adminAuth,
      authenticated: Boolean(session),
      ...(session ? { username: session.username } : {}),
    });
  }

  // FIRST ADMIN SETUP
  if (path === '/api/admin/auth/setup' && method === 'POST') {
    if (store.adminAuth) return error('Admin sudah dibuat.', 403);

    const input = await body(request);
    const username = String(input.username || '').trim();
    const password = String(input.password || '');

    if (username.length < 3 || password.length < 6) {
      return error('Username minimal 3 karakter dan password minimal 6 karakter.');
    }

    const salt = randomToken();
    const iterations = 120000;
    const hash = await passwordHash(password, salt, iterations);

    store.adminAuth = { username, salt, hash, iterations };

    const token = await createSession(store, username);
    await saveStore(env, store);

    return json(
      { username, token },
      200,
      { 'Set-Cookie': sessionCookie(token) },
    );
  }

  // ADMIN LOGIN
  if (path === '/api/admin/auth/login' && method === 'POST') {
    const input = await body(request);
    const username = String(input.username || '');
    const password = String(input.password || '');

    if (!store.adminAuth || username !== store.adminAuth.username) {
      return error('Username atau password salah.', 401);
    }

    const hash = await passwordHash(
      password,
      store.adminAuth.salt,
      store.adminAuth.iterations,
    );

    if (!equal(hash, store.adminAuth.hash)) {
      return error('Username atau password salah.', 401);
    }

    const token = await createSession(store, username);
    await saveStore(env, store);

    return json(
      { username, token },
      200,
      { 'Set-Cookie': sessionCookie(token) },
    );
  }

  // LOGOUT
  if (path === '/api/admin/auth/logout' && method === 'POST') {
    const session = await getSession(request, store);
    if (session) {
      store.sessions = store.sessions.filter(
        s => s.tokenHash !== session.tokenHash,
      );
      await saveStore(env, store);
    }

    return json({ ok: true }, 200, { 'Set-Cookie': clearCookie() });
  }

  // PROTECTED ADMIN ROUTES
  const session = await requireAdmin(request, store);
  if (!session) return error('Sesi admin tidak valid. Silakan login kembali.', 401);

  // CHANGE PASSWORD
  if (path === '/api/admin/auth/change-password' && method === 'POST') {
    const input = await body(request);
    const current = String(input.currentPassword || '');
    const next = String(input.newPassword || '');

    if (next.length < 6) return error('Password baru minimal 6 karakter.');

    const oldHash = await passwordHash(
      current,
      store.adminAuth!.salt,
      store.adminAuth!.iterations,
    );

    if (!equal(oldHash, store.adminAuth!.hash)) {
      return error('Password saat ini salah.', 401);
    }

    const salt = randomToken();
    store.adminAuth!.salt = salt;
    store.adminAuth!.hash = await passwordHash(next, salt);
    store.adminAuth!.iterations = 120000;
    store.sessions = [];

    await saveStore(env, store);
    return json({ ok: true }, 200, { 'Set-Cookie': clearCookie() });
  }

  // ADMIN STATE
  if (path === '/api/admin/state' && method === 'GET') {
    return json({
      settings: store.settings,
      categories: SEED_CATEGORIES,
      menuItems: store.menuItems,
      ramadanConfig: store.ramadanConfig,
      ramadanItems: store.ramadanItems,
      orders: store.orders,
      uploadedAssets: store.uploadedAssets,
    });
  }

  // SETTINGS
  if (path === '/api/admin/settings' && method === 'PUT') {
    const input = await body(request);
    store.settings = { ...store.settings, ...input };
    await saveStore(env, store);
    return json(store.settings);
  }

  // CREATE MENU
  if (path === '/api/admin/menu' && method === 'POST') {
    const input = await body(request);
    if (!input.name || !input.category || !Number.isFinite(Number(input.priceK))) {
      return error('Data menu belum lengkap.');
    }

    const item: MenuItem = {
      ...input,
      id: input.id || makeId('menu'),
      priceK: Number(input.priceK),
      available: input.available !== false,
    };

    store.menuItems.push(item);
    await saveStore(env, store);
    return json(item, 201);
  }

  // UPDATE / DELETE MENU
  const menuMatch = path.match(/^\/api\/admin\/menu\/([^/]+)$/);
  if (menuMatch) {
    const id = decodeURIComponent(menuMatch[1]);
    const index = store.menuItems.findIndex(item => item.id === id);
    if (index < 0) return error('Menu tidak ditemukan.', 404);

    if (method === 'PUT') {
      const input = await body(request);
      store.menuItems[index] = {
        ...store.menuItems[index],
        ...input,
        id,
      };
      await saveStore(env, store);
      return json(store.menuItems[index]);
    }

    if (method === 'DELETE') {
      store.menuItems.splice(index, 1);
      await saveStore(env, store);
      return json({ ok: true });
    }
  }

  // RAMADAN CONFIG
  if (path === '/api/admin/ramadan/config' && method === 'PUT') {
    const input = await body(request);
    store.ramadanConfig = {
      ...store.ramadanConfig,
      ...input,
      updatedAt: new Date().toISOString(),
    };
    await saveStore(env, store);
    return json(store.ramadanConfig);
  }

  // CREATE RAMADAN ITEM
  if (path === '/api/admin/ramadan/items' && method === 'POST') {
    const input = await body(request);
    if (!input.name || !Number.isFinite(Number(input.priceK))) {
      return error('Data menu Ramadan belum lengkap.');
    }

    const item: RamadanItem = {
      ...input,
      id: input.id || makeId('ramadan'),
      priceK: Number(input.priceK),
      available: input.available !== false,
      createdAt: new Date().toISOString(),
    };

    store.ramadanItems.push(item);
    await saveStore(env, store);
    return json(item, 201);
  }

  // UPDATE / DELETE RAMADAN ITEM
  const ramadanMatch = path.match(/^\/api\/admin\/ramadan\/items\/([^/]+)$/);
  if (ramadanMatch) {
    const id = decodeURIComponent(ramadanMatch[1]);
    const index = store.ramadanItems.findIndex(item => item.id === id);
    if (index < 0) return error('Menu Ramadan tidak ditemukan.', 404);

    if (method === 'PUT') {
      const input = await body(request);
      store.ramadanItems[index] = {
        ...store.ramadanItems[index],
        ...input,
        id,
      };
      await saveStore(env, store);
      return json(store.ramadanItems[index]);
    }

    if (method === 'DELETE') {
      store.ramadanItems.splice(index, 1);
      await saveStore(env, store);
      return json({ ok: true });
    }
  }

  // UPDATE ORDER STATUS
  const statusMatch = path.match(/^\/api\/admin\/orders\/([^/]+)\/status$/);
  if (statusMatch && method === 'PATCH') {
    const id = decodeURIComponent(statusMatch[1]);
    const order = store.orders.find(o => o.id === id);
    if (!order) return error('Pesanan tidak ditemukan.', 404);

    const input = await body(request);
    const valid: OrderStatus[] = [
      'pending', 'preparing', 'ready', 'completed', 'cancelled',
    ];

    if (!valid.includes(input.status)) return error('Status pesanan tidak valid.');

    order.status = input.status;
    order.updatedAt = new Date().toISOString();
    await saveStore(env, store);
    return json(order);
  }

  // DELETE ORDER
  const deleteOrderMatch = path.match(/^\/api\/admin\/orders\/([^/]+)$/);
  if (deleteOrderMatch && method === 'DELETE') {
    const id = decodeURIComponent(deleteOrderMatch[1]);
    const index = store.orders.findIndex(o => o.id === id);
    if (index < 0) return error('Pesanan tidak ditemukan.', 404);

    store.orders.splice(index, 1);
    await saveStore(env, store);
    return json({ ok: true });
  }

  return error('API endpoint tidak ditemukan.', 404);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname.startsWith('/api/')) {
      try {
        return await handleApi(request, env);
      } catch (err) {
        console.error('Worker API error:', err);
        return error('Terjadi kesalahan pada server.', 500);
      }
    }

    return env.ASSETS.fetch(request);
  },
};
