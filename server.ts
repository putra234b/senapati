import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { createServer as createViteServer } from 'vite';
import {
  SEED_CATEGORIES,
  SEED_MENU_ITEMS,
  SEED_RAMADAN_CONFIG,
  SEED_SETTINGS,
  SEED_UPLOADED_ASSETS,
} from './shared/seedData.ts';
import type {
  BusinessSettings,
  MenuCategoryId,
  MenuItem,
  Order,
  OrderItem,
  OrderStatus,
  OrderType,
  RamadanConfig,
  RamadanItem,
} from './shared/types.ts';

interface AdminAuthRecord {
  username: string;
  passwordSalt: string;
  passwordHash: string;
  updatedAt: string;
}

interface SessionRecord {
  tokenHash: string;
  username: string;
  expiresAt: number;
}

interface StoreData {
  settings: BusinessSettings;
  menuItems: MenuItem[];
  ramadanConfig: RamadanConfig;
  ramadanItems: RamadanItem[];
  orders: Order[];
  orderSeq: number;
  adminAuth: AdminAuthRecord | null;
  sessions: SessionRecord[];
}

const PORT = Number(process.env.PORT || 3000);
const DATA_FILE = path.resolve(process.cwd(), process.env.DATA_FILE || '.data/senapati-store.json');
const SESSION_COOKIE = 'senapati_admin_session';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

const VALID_CATEGORIES: Set<MenuCategoryId> = new Set(SEED_CATEGORIES.map((c) => c.id));
const VALID_ORDER_STATUSES: Set<OrderStatus> = new Set([
  'pending',
  'preparing',
  'ready',
  'completed',
  'cancelled',
]);

function hashPassword(password: string, salt?: string): { salt: string; hash: string } {
  const actualSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, actualSalt, 64).toString('hex');
  return { salt: actualSalt, hash: derived };
}

function verifyPassword(password: string, record: AdminAuthRecord): boolean {
  const derived = crypto.scryptSync(password, record.passwordSalt, 64);
  const stored = Buffer.from(record.passwordHash, 'hex');
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function sanitizeString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function isSafeImageUrl(url: string): boolean {
  if (!url) return true;
  if (url.startsWith('/assets/') || url.startsWith('/src/assets/')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function createInitialStore(): StoreData {
  let adminAuth: AdminAuthRecord | null = null;
  const envUser = process.env.ADMIN_USERNAME?.trim();
  const envPass = process.env.ADMIN_PASSWORD?.trim();
  if (envPass && envPass.length >= 6) {
    const { salt, hash } = hashPassword(envPass);
    adminAuth = {
      username: envUser || 'admin',
      passwordSalt: salt,
      passwordHash: hash,
      updatedAt: new Date().toISOString(),
    };
  }

  return {
    settings: { ...SEED_SETTINGS },
    menuItems: SEED_MENU_ITEMS.map((item) => ({ ...item })),
    ramadanConfig: { ...SEED_RAMADAN_CONFIG, enabled: false },
    ramadanItems: [],
    orders: [],
    orderSeq: 1001,
    adminAuth,
    sessions: [],
  };
}

function ensureDir(filePath: string) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function loadStore(): StoreData {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<StoreData>;
      return {
        settings: { ...SEED_SETTINGS, ...(parsed.settings || {}) },
        menuItems: Array.isArray(parsed.menuItems) ? parsed.menuItems : SEED_MENU_ITEMS.map((i) => ({ ...i })),
        ramadanConfig: {
          ...SEED_RAMADAN_CONFIG,
          ...(parsed.ramadanConfig || {}),
          enabled: typeof parsed.ramadanConfig?.enabled === 'boolean' ? parsed.ramadanConfig.enabled : false,
        },
        ramadanItems: Array.isArray(parsed.ramadanItems) ? parsed.ramadanItems : [],
        orders: Array.isArray(parsed.orders) ? parsed.orders : [],
        orderSeq: typeof parsed.orderSeq === 'number' && parsed.orderSeq >= 1001 ? parsed.orderSeq : 1001,
        adminAuth: parsed.adminAuth ?? null,
        sessions: Array.isArray(parsed.sessions)
          ? parsed.sessions.filter((s) => typeof s.expiresAt === 'number' && s.expiresAt > Date.now())
          : [],
      };
    }
  } catch (err) {
    console.error('Failed to read store file, recreating initial state:', err);
  }
  const initial = createInitialStore();
  saveStore(initial);
  return initial;
}

function saveStore(data: StoreData) {
  ensureDir(DATA_FILE);
  const tmpFile = `${DATA_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmpFile, DATA_FILE);
}

const store: StoreData = loadStore();

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  const result: Record<string, string> = {};
  if (!header) return result;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    result[key] = val;
  }
  return result;
}

function extractSessionToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  const cookies = parseCookies(req);
  return cookies[SESSION_COOKIE] || null;
}

function getValidSession(req: Request): SessionRecord | null {
  const token = extractSessionToken(req);
  if (!token) return null;
  const tokenHash = hashToken(token);
  const now = Date.now();
  store.sessions = store.sessions.filter((s) => s.expiresAt > now);
  return store.sessions.find((s) => s.tokenHash === tokenHash) || null;
}

function setSessionCookie(req: Request, res: Response, token: string) {
  const isSecure = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const sameSite = isSecure ? 'None' : 'Lax';
  const parts = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
    `SameSite=${sameSite}`,
  ];
  if (isSecure) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req: Request, res: Response) {
  const isSecure = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const sameSite = isSecure ? 'None' : 'Lax';
  const parts = [`${SESSION_COOKIE}=`, 'Path=/', 'HttpOnly', 'Max-Age=0', `SameSite=${sameSite}`];
  if (isSecure) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!store.adminAuth) {
    res.status(401).json({ error: 'Admin account setup is required.' });
    return;
  }
  const session = getValidSession(req);
  if (!session) {
    res.status(401).json({ error: 'Please sign in to access the admin dashboard.' });
    return;
  }
  next();
}

function createSessionFor(username: string): string {
  const token = crypto.randomBytes(32).toString('hex');
  store.sessions.push({
    tokenHash: hashToken(token),
    username,
    expiresAt: Date.now() + SESSION_TTL_MS,
  });
  // Cap active sessions to prevent unbounded growth
  if (store.sessions.length > 20) {
    store.sessions = store.sessions.slice(-20);
  }
  saveStore(store);
  return token;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '512kb' }));

  // ── Public API ──────────────────────────────────────────────────────────
  app.get('/api/public/catalog', (_req, res) => {
    const availableAddons = store.menuItems.filter((i) => i.category === 'additional' && i.available);
    const ramadanPayload = store.ramadanConfig.enabled
      ? {
          enabled: true,
          config: store.ramadanConfig,
          items: store.ramadanItems.filter((i) => i.available),
        }
      : { enabled: false };

    res.json({
      settings: store.settings,
      categories: SEED_CATEGORIES,
      menuItems: store.menuItems.filter((i) => i.available),
      addons: availableAddons,
      uploadedAssets: SEED_UPLOADED_ASSETS,
      ramadan: ramadanPayload,
    });
  });

  app.post('/api/orders', (req, res) => {
    if (!store.settings.orderingOpen) {
      res.status(409).json({ error: 'Online ordering is currently paused. Please order directly at the bar.' });
      return;
    }

    const customerName = sanitizeString(req.body?.customerName, 80);
    const customerPhone = sanitizeString(req.body?.customerPhone, 30);
    const orderTypeRaw = req.body?.orderType;
    const orderType: OrderType = orderTypeRaw === 'takeaway' ? 'takeaway' : 'dine-in';
    const tableNumber = sanitizeString(req.body?.tableNumber, 20);
    const customerNotes = sanitizeString(req.body?.customerNotes, 300);
    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];

    if (!customerName) {
      res.status(400).json({ error: 'Please enter your name.' });
      return;
    }
    if (orderType === 'dine-in' && !tableNumber) {
      res.status(400).json({ error: 'Please enter your table number for Dine In.' });
      return;
    }
    if (rawItems.length === 0) {
      res.status(400).json({ error: 'Your order bag is empty.' });
      return;
    }
    if (rawItems.length > 50) {
      res.status(400).json({ error: 'Maximum 50 line items per order.' });
      return;
    }

    const verifiedItems: OrderItem[] = [];
    let orderTotalK = 0;

    for (const raw of rawItems) {
      const menuItemId = sanitizeString(raw?.menuItemId, 80);
      const isRamadan = Boolean(raw?.isRamadan);
      const quantity = Math.floor(Number(raw?.quantity));
      if (!menuItemId || !Number.isFinite(quantity) || quantity < 1 || quantity > 99) {
        res.status(400).json({ error: 'Invalid item quantity in order.' });
        return;
      }

      let baseName = '';
      let basePriceK = 0;
      let validVariants: string[] | undefined;
      let allowAddons = false;

      if (isRamadan) {
        if (!store.ramadanConfig.enabled) {
          res.status(403).json({ error: 'Ramadan menu is currently unavailable.' });
          return;
        }
        const rItem = store.ramadanItems.find((i) => i.id === menuItemId && i.available);
        if (!rItem) {
          res.status(404).json({ error: 'One of the selected Ramadan items is no longer available.' });
          return;
        }
        baseName = rItem.name;
        basePriceK = rItem.priceK;
      } else {
        const mItem = store.menuItems.find((i) => i.id === menuItemId && i.available);
        if (!mItem) {
          res.status(404).json({ error: 'One of the selected menu items is no longer available.' });
          return;
        }
        baseName = mItem.name;
        basePriceK = mItem.priceK;
        validVariants = mItem.variants;
        allowAddons = Boolean(mItem.allowAddons);
      }

      const selectedVariantRaw = sanitizeString(raw?.selectedVariant, 60);
      const selectedVariant =
        selectedVariantRaw && validVariants?.includes(selectedVariantRaw)
          ? selectedVariantRaw
          : validVariants?.[0] || undefined;

      const requestedAddonIds: string[] = Array.isArray(raw?.addonIds)
        ? raw.addonIds.filter((x: unknown): x is string => typeof x === 'string').slice(0, 5)
        : [];
      const verifiedAddons = [];
      let addonsSumK = 0;

      if (allowAddons && requestedAddonIds.length > 0) {
        const seen = new Set<string>();
        for (const addonId of requestedAddonIds) {
          if (seen.has(addonId)) continue;
          seen.add(addonId);
          const addon = store.menuItems.find((i) => i.id === addonId && i.category === 'additional' && i.available);
          if (addon) {
            verifiedAddons.push({ id: addon.id, name: addon.name, priceK: addon.priceK });
            addonsSumK += addon.priceK;
          }
        }
      }

      const lineTotalK = (basePriceK + addonsSumK) * quantity;
      orderTotalK += lineTotalK;
      verifiedItems.push({
        menuItemId,
        isRamadan,
        name: baseName,
        unitPriceK: basePriceK,
        quantity,
        selectedVariant,
        addons: verifiedAddons,
        notes: sanitizeString(raw?.notes, 200) || undefined,
        lineTotalK,
      });
    }

    const orderCode = `SNP-${store.orderSeq}`;
    store.orderSeq += 1;
    const nowIso = new Date().toISOString();

    const order: Order = {
      id: crypto.randomUUID(),
      orderCode,
      customerName,
      customerPhone,
      orderType,
      tableNumber: orderType === 'dine-in' ? tableNumber : undefined,
      customerNotes: customerNotes || undefined,
      items: verifiedItems,
      totalK: orderTotalK,
      status: 'pending',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    store.orders.unshift(order);
    saveStore(store);
    res.status(201).json(order);
  });

  app.get('/api/orders/:orderCode', (req, res) => {
    const code = sanitizeString(req.params.orderCode, 30).toUpperCase();
    const order = store.orders.find((o) => o.orderCode.toUpperCase() === code);
    if (!order) {
      res.status(404).json({ error: `Order ${code} was not found.` });
      return;
    }
    res.json({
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
  });

  // ── Admin Authentication API ────────────────────────────────────────────
  app.get('/api/admin/auth/status', (req, res) => {
    if (!store.adminAuth) {
      res.json({ needsSetup: true, authenticated: false });
      return;
    }
    const session = getValidSession(req);
    res.json({
      needsSetup: false,
      authenticated: Boolean(session),
      username: session?.username,
    });
  });

  app.post('/api/admin/auth/setup', (req, res) => {
    if (store.adminAuth) {
      res.status(409).json({ error: 'Admin account is already configured. Please sign in.' });
      return;
    }
    const username = sanitizeString(req.body?.username, 40) || 'admin';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Password must be at least 6 characters long.' });
      return;
    }
    const { salt, hash } = hashPassword(password);
    store.adminAuth = {
      username,
      passwordSalt: salt,
      passwordHash: hash,
      updatedAt: new Date().toISOString(),
    };
    const token = createSessionFor(username);
    setSessionCookie(req, res, token);
    res.status(201).json({ username, token });
  });

  app.post('/api/admin/auth/login', (req, res) => {
    if (!store.adminAuth) {
      res.status(400).json({ error: 'Please complete initial admin setup first.' });
      return;
    }
    const username = sanitizeString(req.body?.username, 40);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const userMatches = !username || username.toLowerCase() === store.adminAuth.username.toLowerCase();
    if (!userMatches || !verifyPassword(password, store.adminAuth)) {
      res.status(401).json({ error: 'Invalid username or password.' });
      return;
    }
    const token = createSessionFor(store.adminAuth.username);
    setSessionCookie(req, res, token);
    res.json({ username: store.adminAuth.username, token });
  });

  app.post('/api/admin/auth/logout', (req, res) => {
    const token = extractSessionToken(req);
    if (token) {
      const tokenHash = hashToken(token);
      store.sessions = store.sessions.filter((s) => s.tokenHash !== tokenHash);
      saveStore(store);
    }
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.post('/api/admin/auth/change-password', requireAdmin, (req, res) => {
    if (!store.adminAuth) {
      res.status(400).json({ error: 'Admin account not initialized.' });
      return;
    }
    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    if (!verifyPassword(currentPassword, store.adminAuth)) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }
    if (newPassword.length < 6 || newPassword.length > 128) {
      res.status(400).json({ error: 'New password must be at least 6 characters.' });
      return;
    }
    const { salt, hash } = hashPassword(newPassword);
    store.adminAuth = {
      ...store.adminAuth,
      passwordSalt: salt,
      passwordHash: hash,
      updatedAt: new Date().toISOString(),
    };
    saveStore(store);
    res.json({ ok: true });
  });

  // ── Protected Admin API ─────────────────────────────────────────────────
  app.get('/api/admin/state', requireAdmin, (_req, res) => {
    res.json({
      settings: store.settings,
      categories: SEED_CATEGORIES,
      menuItems: store.menuItems,
      ramadanConfig: store.ramadanConfig,
      ramadanItems: store.ramadanItems,
      orders: store.orders,
      uploadedAssets: SEED_UPLOADED_ASSETS,
    });
  });

  app.put('/api/admin/settings', requireAdmin, (req, res) => {
    const b = req.body || {};
    const logoUrl = sanitizeString(b.logoUrl ?? store.settings.logoUrl, 300);
    if (!isSafeImageUrl(logoUrl)) {
      res.status(400).json({ error: 'Logo URL must be a valid HTTP/HTTPS or local asset path.' });
      return;
    }
    store.settings = {
      name: sanitizeString(b.name ?? store.settings.name, 80) || store.settings.name,
      tagline: sanitizeString(b.tagline ?? store.settings.tagline, 120),
      address: sanitizeString(b.address ?? store.settings.address, 200),
      city: sanitizeString(b.city ?? store.settings.city, 60),
      phone: sanitizeString(b.phone ?? store.settings.phone, 40),
      email: sanitizeString(b.email ?? store.settings.email, 100),
      openingHours: sanitizeString(b.openingHours ?? store.settings.openingHours, 160),
      instagram: sanitizeString(b.instagram ?? store.settings.instagram, 80),
      orderingOpen: typeof b.orderingOpen === 'boolean' ? b.orderingOpen : store.settings.orderingOpen,
      logoUrl,
    };
    saveStore(store);
    res.json(store.settings);
  });

  // Regular Menu CRUD
  app.post('/api/admin/menu', requireAdmin, (req, res) => {
    const b = req.body || {};
    const name = sanitizeString(b.name, 100);
    const category = b.category as MenuCategoryId;
    const priceK = Number(b.priceK);
    const image = sanitizeString(b.image, 300);

    if (!name) {
      res.status(400).json({ error: 'Item name is required.' });
      return;
    }
    if (!VALID_CATEGORIES.has(category)) {
      res.status(400).json({ error: 'Invalid menu category.' });
      return;
    }
    if (!Number.isFinite(priceK) || priceK < 0 || priceK > 10000) {
      res.status(400).json({ error: 'Price must be a valid number (in thousands of IDR).' });
      return;
    }
    if (!isSafeImageUrl(image)) {
      res.status(400).json({ error: 'Image URL must be a valid HTTP/HTTPS or local asset path.' });
      return;
    }

    const variants = Array.isArray(b.variants)
      ? b.variants.map((v: unknown) => sanitizeString(v, 50)).filter(Boolean).slice(0, 8)
      : undefined;

    const item: MenuItem = {
      id: `item-${crypto.randomUUID().slice(0, 8)}`,
      name,
      category,
      priceK: Math.round(priceK * 100) / 100,
      description: sanitizeString(b.description, 260) || undefined,
      ingredients: sanitizeString(b.ingredients, 260) || undefined,
      collectionNote: sanitizeString(b.collectionNote, 60) || undefined,
      image: image || undefined,
      variants: variants && variants.length > 0 ? variants : undefined,
      allowAddons: Boolean(b.allowAddons),
      featured: Boolean(b.featured),
      available: typeof b.available === 'boolean' ? b.available : true,
    };

    store.menuItems.push(item);
    saveStore(store);
    res.status(201).json(item);
  });

  app.put('/api/admin/menu/:id', requireAdmin, (req, res) => {
    const id = sanitizeString(req.params.id, 80);
    const idx = store.menuItems.findIndex((i) => i.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Menu item not found.' });
      return;
    }
    const existing = store.menuItems[idx];
    const b = req.body || {};

    const name = b.name !== undefined ? sanitizeString(b.name, 100) : existing.name;
    const category = (b.category !== undefined ? b.category : existing.category) as MenuCategoryId;
    const priceK = b.priceK !== undefined ? Number(b.priceK) : existing.priceK;
    const image = b.image !== undefined ? sanitizeString(b.image, 300) : existing.image || '';

    if (!name) {
      res.status(400).json({ error: 'Item name is required.' });
      return;
    }
    if (!VALID_CATEGORIES.has(category)) {
      res.status(400).json({ error: 'Invalid menu category.' });
      return;
    }
    if (!Number.isFinite(priceK) || priceK < 0 || priceK > 10000) {
      res.status(400).json({ error: 'Price must be a valid number.' });
      return;
    }
    if (!isSafeImageUrl(image)) {
      res.status(400).json({ error: 'Image URL must be a valid HTTP/HTTPS or local asset path.' });
      return;
    }

    const variants =
      b.variants !== undefined
        ? Array.isArray(b.variants)
          ? b.variants.map((v: unknown) => sanitizeString(v, 50)).filter(Boolean).slice(0, 8)
          : undefined
        : existing.variants;

    const updated: MenuItem = {
      ...existing,
      name,
      category,
      priceK: Math.round(priceK * 100) / 100,
      description: b.description !== undefined ? sanitizeString(b.description, 260) || undefined : existing.description,
      ingredients: b.ingredients !== undefined ? sanitizeString(b.ingredients, 260) || undefined : existing.ingredients,
      collectionNote:
        b.collectionNote !== undefined ? sanitizeString(b.collectionNote, 60) || undefined : existing.collectionNote,
      image: image || undefined,
      variants: variants && variants.length > 0 ? variants : undefined,
      allowAddons: b.allowAddons !== undefined ? Boolean(b.allowAddons) : existing.allowAddons,
      featured: b.featured !== undefined ? Boolean(b.featured) : existing.featured,
      available: b.available !== undefined ? Boolean(b.available) : existing.available,
    };

    store.menuItems[idx] = updated;
    saveStore(store);
    res.json(updated);
  });

  app.delete('/api/admin/menu/:id', requireAdmin, (req, res) => {
    const id = sanitizeString(req.params.id, 80);
    const before = store.menuItems.length;
    store.menuItems = store.menuItems.filter((i) => i.id !== id);
    if (store.menuItems.length === before) {
      res.status(404).json({ error: 'Menu item not found.' });
      return;
    }
    saveStore(store);
    res.json({ ok: true });
  });

  // Ramadan Menu Config & ON/OFF Publishing System
  app.put('/api/admin/ramadan/config', requireAdmin, (req, res) => {
    const b = req.body || {};
    store.ramadanConfig = {
      enabled: typeof b.enabled === 'boolean' ? b.enabled : store.ramadanConfig.enabled,
      title: sanitizeString(b.title ?? store.ramadanConfig.title, 80) || 'Ramadan Menu',
      subtitle: sanitizeString(b.subtitle ?? store.ramadanConfig.subtitle, 200),
      servingHours: sanitizeString(b.servingHours ?? store.ramadanConfig.servingHours, 100),
      notes: sanitizeString(b.notes ?? store.ramadanConfig.notes, 300),
      updatedAt: new Date().toISOString(),
    };
    saveStore(store);
    res.json(store.ramadanConfig);
  });

  // Ramadan Menu Items CRUD
  app.post('/api/admin/ramadan/items', requireAdmin, (req, res) => {
    const b = req.body || {};
    const name = sanitizeString(b.name, 100);
    const course = sanitizeString(b.course, 50) || 'Iftar Special';
    const priceK = Number(b.priceK);
    const image = sanitizeString(b.image, 300);

    if (!name) {
      res.status(400).json({ error: 'Item name is required.' });
      return;
    }
    if (!Number.isFinite(priceK) || priceK < 0 || priceK > 10000) {
      res.status(400).json({ error: 'Price must be a valid number (in thousands of IDR).' });
      return;
    }
    if (!isSafeImageUrl(image)) {
      res.status(400).json({ error: 'Image URL must be a valid HTTP/HTTPS or local asset path.' });
      return;
    }

    const item: RamadanItem = {
      id: `rmd-${crypto.randomUUID().slice(0, 8)}`,
      name,
      course,
      priceK: Math.round(priceK * 100) / 100,
      description: sanitizeString(b.description, 260) || undefined,
      image: image || undefined,
      available: typeof b.available === 'boolean' ? b.available : true,
      createdAt: new Date().toISOString(),
    };
    store.ramadanItems.push(item);
    saveStore(store);
    res.status(201).json(item);
  });

  app.put('/api/admin/ramadan/items/:id', requireAdmin, (req, res) => {
    const id = sanitizeString(req.params.id, 80);
    const idx = store.ramadanItems.findIndex((i) => i.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Ramadan item not found.' });
      return;
    }
    const existing = store.ramadanItems[idx];
    const b = req.body || {};

    const name = b.name !== undefined ? sanitizeString(b.name, 100) : existing.name;
    const course = b.course !== undefined ? sanitizeString(b.course, 50) || existing.course : existing.course;
    const priceK = b.priceK !== undefined ? Number(b.priceK) : existing.priceK;
    const image = b.image !== undefined ? sanitizeString(b.image, 300) : existing.image || '';

    if (!name) {
      res.status(400).json({ error: 'Item name is required.' });
      return;
    }
    if (!Number.isFinite(priceK) || priceK < 0 || priceK > 10000) {
      res.status(400).json({ error: 'Price must be a valid number.' });
      return;
    }
    if (!isSafeImageUrl(image)) {
      res.status(400).json({ error: 'Image URL must be a valid HTTP/HTTPS or local asset path.' });
      return;
    }

    const updated: RamadanItem = {
      ...existing,
      name,
      course,
      priceK: Math.round(priceK * 100) / 100,
      description: b.description !== undefined ? sanitizeString(b.description, 260) || undefined : existing.description,
      image: image || undefined,
      available: b.available !== undefined ? Boolean(b.available) : existing.available,
    };
    store.ramadanItems[idx] = updated;
    saveStore(store);
    res.json(updated);
  });

  app.delete('/api/admin/ramadan/items/:id', requireAdmin, (req, res) => {
    const id = sanitizeString(req.params.id, 80);
    const before = store.ramadanItems.length;
    store.ramadanItems = store.ramadanItems.filter((i) => i.id !== id);
    if (store.ramadanItems.length === before) {
      res.status(404).json({ error: 'Ramadan item not found.' });
      return;
    }
    saveStore(store);
    res.json({ ok: true });
  });

  // Orders Management
  app.patch('/api/admin/orders/:id/status', requireAdmin, (req, res) => {
    const id = sanitizeString(req.params.id, 80);
    const status = req.body?.status as OrderStatus;
    if (!VALID_ORDER_STATUSES.has(status)) {
      res.status(400).json({ error: 'Invalid order status.' });
      return;
    }
    const order = store.orders.find((o) => o.id === id);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    order.status = status;
    order.updatedAt = new Date().toISOString();
    saveStore(store);
    res.json(order);
  });

  app.delete('/api/admin/orders/:id', requireAdmin, (req, res) => {
    const id = sanitizeString(req.params.id, 80);
    const before = store.orders.length;
    store.orders = store.orders.filter((o) => o.id !== id);
    if (store.orders.length === before) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    saveStore(store);
    res.json({ ok: true });
  });

  // ── Frontend Integration (Vite in dev, dist in prod) ────────────────────
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found.' });
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Senapati Coffee & Space server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
