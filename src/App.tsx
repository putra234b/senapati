import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRight, MapPin, Plus, Search, ShoppingBag, X } from 'lucide-react';
import { EDITORIAL_MEDIA } from '../shared/seedData.ts';
import type {
  AdminAuthStatus,
  AdminStateResponse,
  MenuCategoryId,
  MenuItem,
  PublicCatalogResponse,
  RamadanItem,
} from '../shared/types.ts';
import { api } from './lib/api.ts';
import { formatRp } from './lib/format.ts';
import { AdminAuthGate } from './components/AdminAuthGate.tsx';
import { AdminDashboard } from './components/AdminDashboard.tsx';
import { BrandImage } from './components/BrandImage.tsx';
import { CartDrawer, type CartEntry } from './components/CartDrawer.tsx';
import { Header } from './components/Header.tsx';
import { ItemModal, type OrderableItem } from './components/ItemModal.tsx';
import { MenuCard } from './components/MenuCard.tsx';
import { MenuGalleryModal } from './components/MenuGalleryModal.tsx';

const CART_STORAGE_KEY = 'senapati_cart_v1';

function readInitialRoute(): 'store' | 'admin' {
  if (typeof window === 'undefined') return 'store';
  return window.location.pathname.startsWith('/admin') ? 'admin' : 'store';
}

function loadCartFromStorage(): CartEntry[] {
  try {
    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [route, setRoute] = useState<'store' | 'admin'>(readInitialRoute);

  // Public storefront state
  const [catalog, setCatalog] = useState<PublicCatalogResponse | null>(null);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [catalogError, setCatalogError] = useState('');

  // Menu browse state
  const [selectedCategory, setSelectedCategory] = useState<MenuCategoryId | 'all' | 'ramadan'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeModalItem, setActiveModalItem] = useState<OrderableItem | null>(null);
  const [galleryIndex, setGalleryIndex] = useState<number | null>(null);

  // Cart state (persisted to localStorage)
  const [cart, setCart] = useState<CartEntry[]>(loadCartFromStorage);
  const [cartOpen, setCartOpen] = useState(false);
  const [cartNotice, setCartNotice] = useState('');

  // Admin state
  const [adminAuth, setAdminAuth] = useState<AdminAuthStatus | null>(null);
  const [adminState, setAdminState] = useState<AdminStateResponse | null>(null);
  const [loadingAdmin, setLoadingAdmin] = useState(false);

  const navigate = useCallback((nextRoute: 'store' | 'admin') => {
    setRoute(nextRoute);
    const targetPath = nextRoute === 'admin' ? '/admin' : '/';
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  useEffect(() => {
    const onPop = () => setRoute(readInitialRoute());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const fetchCatalog = useCallback(async () => {
    try {
      setCatalogError('');
      const data = await api.getCatalog();
      setCatalog(data);
      if (!data.ramadan.enabled) {
        setSelectedCategory((curr) => (curr === 'ramadan' ? 'all' : curr));
      }
    } catch (err) {
      setCatalogError(err instanceof Error ? err.message : 'Unable to load menu catalog.');
    } finally {
      setLoadingCatalog(false);
    }
  }, []);

  useEffect(() => {
    fetchCatalog();
  }, [fetchCatalog]);

  useEffect(() => {
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // Ignore storage failures
    }
  }, [cart]);

  // Admin route bootstrap
  const loadAdminSession = useCallback(async () => {
    setLoadingAdmin(true);
    try {
      const status = await api.getAdminAuthStatus();
      setAdminAuth(status);
      if (status.authenticated) {
        const state = await api.getAdminState();
        setAdminState(state);
      } else {
        setAdminState(null);
      }
    } catch {
      setAdminAuth({ needsSetup: false, authenticated: false });
      setAdminState(null);
    } finally {
      setLoadingAdmin(false);
    }
  }, []);

  useEffect(() => {
    if (route === 'admin') {
      loadAdminSession();
    }
  }, [route, loadAdminSession]);

  const showCartNotice = (message: string) => {
    setCartNotice(message);
    window.setTimeout(() => {
      setCartNotice((curr) => (curr === message ? '' : curr));
    }, 2400);
  };

  const addToCart = (payload: {
    menuItemId: string;
    isRamadan: boolean;
    name: string;
    unitPriceK: number;
    quantity: number;
    selectedVariant?: string;
    addons: Array<{ id: string; name: string; priceK: number }>;
    notes?: string;
    image?: string;
  }) => {
    const addonKey = payload.addons
      .map((a) => a.id)
      .sort()
      .join(',');
    const key = [
      payload.isRamadan ? 'rmd' : 'reg',
      payload.menuItemId,
      payload.selectedVariant || '',
      addonKey,
      payload.notes || '',
    ].join('|');

    setCart((prev) => {
      const existing = prev.find((entry) => entry.key === key);
      if (existing) {
        return prev.map((entry) =>
          entry.key === key ? { ...entry, quantity: Math.min(99, entry.quantity + payload.quantity) } : entry
        );
      }
      return [...prev, { key, ...payload }];
    });
    showCartNotice(`Added ${payload.quantity}× ${payload.name}`);
  };

  const quickAddRegularItem = (item: MenuItem) => {
    addToCart({
      menuItemId: item.id,
      isRamadan: false,
      name: item.name,
      unitPriceK: item.priceK,
      quantity: 1,
      addons: [],
      image: item.image,
    });
  };

  const quickAddRamadanItem = (item: RamadanItem) => {
    addToCart({
      menuItemId: item.id,
      isRamadan: true,
      name: item.name,
      unitPriceK: item.priceK,
      quantity: 1,
      addons: [],
      image: item.image,
    });
  };

  const updateCartQty = (key: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((entry) => (entry.key === key ? { ...entry, quantity: entry.quantity + delta } : entry))
        .filter((entry) => entry.quantity > 0)
    );
  };

  const removeCartItem = (key: string) => {
    setCart((prev) => prev.filter((entry) => entry.key !== key));
  };

  const cartCount = useMemo(() => cart.reduce((sum, entry) => sum + entry.quantity, 0), [cart]);

  const categoryLabels = useMemo(() => {
    const map: Record<string, string> = {};
    catalog?.categories.forEach((c) => {
      map[c.id] = c.label;
    });
    return map;
  }, [catalog]);

  const ramadanVisible = Boolean(catalog?.ramadan.enabled);
  const ramadanItems = catalog?.ramadan.enabled ? catalog.ramadan.items || [] : [];

  const filteredRegularItems = useMemo(() => {
    if (!catalog) return [];
    const q = searchQuery.trim().toLowerCase();
    return catalog.menuItems.filter((item) => {
      if (selectedCategory === 'ramadan') return false;
      if (selectedCategory !== 'all' && item.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        (item.description || '').toLowerCase().includes(q) ||
        (item.ingredients || '').toLowerCase().includes(q) ||
        (categoryLabels[item.category] || '').toLowerCase().includes(q)
      );
    });
  }, [catalog, selectedCategory, searchQuery, categoryLabels]);

  const filteredRamadanItems = useMemo(() => {
    if (!ramadanVisible) return [];
    if (selectedCategory !== 'all' && selectedCategory !== 'ramadan') return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return ramadanItems;
    return ramadanItems.filter(
      (i) =>
        i.name.toLowerCase().includes(q) ||
        i.course.toLowerCase().includes(q) ||
        (i.description || '').toLowerCase().includes(q)
    );
  }, [ramadanVisible, ramadanItems, selectedCategory, searchQuery]);

  const findMenuById = (id: string) => catalog?.menuItems.find((i) => i.id === id);

  const silaTeas = useMemo(
    () => catalog?.menuItems.filter((i) => i.category === 'speciality-tea') || [],
    [catalog]
  );

  const matchaSeries = useMemo(
    () => catalog?.menuItems.filter((i) => i.category === 'matcha') || [],
    [catalog]
  );

  const scrollToSection = (sectionId: string) => {
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  // ── ADMIN ROUTE ────────────────────────────────────────────────────────
  if (route === 'admin') {
    if (loadingAdmin || !adminAuth) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#FAF9F7] text-sm text-[#65564D]">
          Loading administration...
        </div>
      );
    }

    if (!adminAuth.authenticated || !adminState) {
      return (
        <AdminAuthGate
          brandName={catalog?.settings.name || 'Senapati Coffee & Space'}
          logoUrl={catalog?.settings.logoUrl || '/assets/aistudio/Screenshot_20261219-191414_2a9dda59.jpg'}
          needsSetup={adminAuth.needsSetup}
          onAuthenticated={async (username) => {
            setAdminAuth({ needsSetup: false, authenticated: true, username });
            await loadAdminSession();
          }}
          onBackToStorefront={() => navigate('store')}
        />
      );
    }

    return (
      <AdminDashboard
        username={adminAuth.username || 'admin'}
        initialState={adminState}
        onStateChange={setAdminState}
        onCatalogDirty={fetchCatalog}
        onBackToStorefront={() => navigate('store')}
        onLogout={async () => {
          await api.logoutAdmin();
          setAdminAuth({ needsSetup: false, authenticated: false });
          setAdminState(null);
        }}
      />
    );
  }

  // ── CUSTOMER STOREFRONT ────────────────────────────────────────────────
  if (loadingCatalog) {
    return (
      <div className="min-h-screen bg-[#FAF9F7] px-6 py-24 text-center">
        <p className="font-display text-3xl text-[#241711]">Senapati Coffee &amp; Space</p>
        <p className="mt-2 text-sm text-[#65564D]">Loading menu...</p>
      </div>
    );
  }

  if (catalogError || !catalog) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#FAF9F7] px-6 text-center">
        <p className="font-display text-3xl text-[#241711]">Unable to load menu</p>
        <p className="mt-2 text-sm text-[#65564D]">{catalogError || 'Please try again in a moment.'}</p>
        <button
          type="button"
          onClick={fetchCatalog}
          className="mt-6 h-10 rounded-md bg-[#241711] px-5 text-sm font-medium text-[#FAF9F7] cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  const signatureCards: Array<{
    id: string;
    label: string;
    title: string;
    priceText: string;
    image: string;
    action: () => void;
  }> = [
    {
      id: 'sig-burger',
      label: 'Signature Dish',
      title: 'Senapati Beef Burger',
      priceText: formatRp(findMenuById('main-senapati-beef-burger')?.priceK ?? 40),
      image: EDITORIAL_MEDIA.beefBurger,
      action: () => {
        const item = findMenuById('main-senapati-beef-burger');
        if (item) setActiveModalItem({ kind: 'regular', data: item, categoryLabel: 'Main Course' });
      },
    },
    {
      id: 'sig-curry',
      label: 'New Menu',
      title: 'Golden Curry Noodle',
      priceText: formatRp(findMenuById('main-golden-curry-noodle')?.priceK ?? 35),
      image: EDITORIAL_MEDIA.goldenCurry,
      action: () => {
        const item = findMenuById('main-golden-curry-noodle');
        if (item) setActiveModalItem({ kind: 'regular', data: item, categoryLabel: 'Main Course' });
      },
    },
    {
      id: 'sig-tiramisu',
      label: 'Signature Dessert',
      title: 'Poured Tiramisu',
      priceText: formatRp(findMenuById('dst-poured-tiramisu')?.priceK ?? 35),
      image: EDITORIAL_MEDIA.pouredTiramisu,
      action: () => {
        const item = findMenuById('dst-poured-tiramisu');
        if (item) setActiveModalItem({ kind: 'regular', data: item, categoryLabel: 'Dessert' });
      },
    },
    {
      id: 'sig-mocktail',
      label: 'New Collection',
      title: 'Natsu Yasumi & Mont Blanc',
      priceText: `${formatRp(findMenuById('mck-natsu-yasumi')?.priceK ?? 30)} each`,
      image: EDITORIAL_MEDIA.natsuMontBlanc,
      action: () => {
        const item = findMenuById('mck-natsu-yasumi');
        if (item) setActiveModalItem({ kind: 'regular', data: item, categoryLabel: 'Mocktail' });
      },
    },
  ];

  return (
    <div id="top" className="min-h-screen bg-[#FAF9F7] text-[#241711]">
      <Header
        brandName={catalog.settings.name}
        cartCount={cartCount}
        ramadanVisible={ramadanVisible}
        onOpenCart={() => setCartOpen(true)}
        onNavigateAdmin={() => navigate('admin')}
        onNavigateSection={scrollToSection}
      />

      {!catalog.settings.orderingOpen && (
        <div className="border-b border-[#E6E0D8] bg-[#F3EFE9] px-4 py-2 text-center text-xs font-medium text-[#241711]">
          Online ordering is currently paused. You may still browse our menu and order directly at the counter.
        </div>
      )}

      {/* Subtle add-to-bag confirmation toast */}
      {cartNotice && (
        <div
          role="status"
          className="fixed bottom-4 left-4 right-4 z-40 flex items-center justify-between gap-3 rounded-md bg-[#241711] px-4 py-3 text-sm text-[#FAF9F7] shadow-lg sm:bottom-5 sm:left-1/2 sm:right-auto sm:w-auto sm:max-w-md sm:-translate-x-1/2"
        >
          <span className="flex min-w-0 items-center gap-2.5">
            <ShoppingBag className="h-4 w-4 shrink-0 text-[#FAF9F7]/80" />
            <span className="truncate">{cartNotice}</span>
          </span>
          <button
            type="button"
            onClick={() => {
              setCartNotice('');
              setCartOpen(true);
            }}
            className="shrink-0 text-xs font-semibold underline underline-offset-2 whitespace-nowrap cursor-pointer"
          >
            View Bag
          </button>
        </div>
      )}

      <main>
        {/* ── 1. EDITORIAL HERO ────────────────────────────────────────── */}
        <section className="border-b border-[#E6E0D8]">
          <div className="mx-auto grid max-w-[1200px] items-stretch gap-7 px-4 py-8 sm:gap-8 sm:px-6 sm:py-12 lg:grid-cols-12 lg:gap-12 lg:px-8 lg:py-16">
            <div className="flex min-w-0 flex-col justify-between lg:col-span-5">
              <div>
                <div className="h-16 w-16 overflow-hidden rounded-full border border-[#E6E0D8] bg-[#F2EDE4] sm:h-20 sm:w-20">
                  <BrandImage
                    src={catalog.settings.logoUrl}
                    alt={`${catalog.settings.name} logo`}
                    loading="eager"
                    className="h-full w-full object-cover"
                  />
                </div>

                <p className="mt-6 text-xs font-medium text-[#4B6443] sm:mt-8">
                  {catalog.settings.tagline} · {catalog.settings.city}
                </p>

                <h1 className="mt-2.5 font-display text-[clamp(2rem,7vw,3.9rem)] font-semibold leading-[1.08] tracking-tight text-[#241711] [text-wrap:balance] sm:mt-3 sm:leading-[1.06]">
                  Crafted coffee, botanical tea &amp; warm table plates.
                </h1>

                <p className="mt-4 max-w-md text-[14px] leading-relaxed text-[#65564D] sm:mt-5 sm:text-[15px]">
                  From espresso extractions and Sila loose-leaf infusions to premium matcha clouds and comforting Indonesian mains — order for your table or takeaway.
                </p>

                <div className="mt-6 flex flex-col gap-3 sm:mt-8 sm:flex-row sm:flex-wrap sm:items-center sm:gap-4">
                  <button
                    type="button"
                    onClick={() => scrollToSection('menu')}
                    className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-md bg-[#241711] px-6 text-sm font-medium text-[#FAF9F7] transition-colors hover:bg-[#4A2511] sm:w-auto whitespace-nowrap cursor-pointer"
                  >
                    <span>Browse &amp; Order Menu</span>
                    <ArrowRight className="h-4 w-4 shrink-0" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setGalleryIndex(0)}
                    className="inline-flex h-11 w-full items-center justify-center text-sm font-medium text-[#241711] underline underline-offset-4 transition-colors hover:text-[#4B6443] sm:w-auto sm:justify-start whitespace-nowrap cursor-pointer"
                  >
                    View Original Menu Sheets
                  </button>
                </div>
              </div>

              <div className="mt-8 flex min-w-0 items-center gap-2 border-t border-[#E6E0D8] pt-4 text-xs text-[#65564D] sm:mt-10 sm:pt-5">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-[#4B6443]" />
                <span className="min-w-0 break-words">{catalog.settings.address}</span>
              </div>
            </div>

            <div className="min-w-0 lg:col-span-7">
              <div className="aspect-[16/10] w-full overflow-hidden rounded-md bg-[#F3EFE9] lg:aspect-auto lg:h-full lg:min-h-[460px]">
                <BrandImage
                  src={EDITORIAL_MEDIA.heroCafe}
                  alt="Interior of Senapati Coffee & Space"
                  loading="eager"
                  fallbackLabel={catalog.settings.name}
                  className="h-full w-full object-cover"
                />
              </div>
            </div>
          </div>
        </section>

        {/* ── 2. SIGNATURES FROM THE BAR & KITCHEN ─────────────────────── */}
        <section id="signatures" className="scroll-mt-16 border-b border-[#E6E0D8] py-12 sm:py-16 lg:py-20">
          <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#65564D]">House Highlights</p>
                <h2 className="mt-1 font-display text-2xl font-semibold text-[#241711] sm:text-4xl">
                  Signature plates &amp; new pours
                </h2>
              </div>
              <button
                type="button"
                onClick={() => scrollToSection('menu')}
                className="inline-flex min-h-[40px] items-center gap-1.5 self-start text-sm font-medium text-[#4B6443] hover:underline underline-offset-4 whitespace-nowrap cursor-pointer sm:self-auto"
              >
                <span>See full catalog</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-7 grid grid-cols-2 gap-3.5 sm:mt-10 sm:gap-6 lg:grid-cols-4">
              {signatureCards.map((card) => (
                <button
                  key={card.id}
                  type="button"
                  onClick={card.action}
                  className="group flex min-w-0 flex-col text-left transition-transform duration-200 hover:-translate-y-0.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4B6443]"
                >
                  <div className="aspect-square w-full overflow-hidden rounded-md bg-[#F3EFE9] sm:aspect-[4/5]">
                    <BrandImage
                      src={card.image}
                      alt={card.title}
                      fallbackLabel={card.title}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  </div>
                  <p className="mt-2.5 text-[11px] text-[#65564D] sm:mt-3 sm:text-xs">{card.label}</p>
                  <h3 className="mt-0.5 break-words text-sm font-semibold leading-snug text-[#241711] group-hover:text-[#4B6443] sm:text-base">
                    {card.title}
                  </h3>
                  <p className="font-data mt-1 text-xs text-[#241711] sm:text-sm">{card.priceText}</p>
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* ── 3. SILA SPECIALITY TEA & PREMIUM MATCHA ──────────────────── */}
        <section id="collections" className="scroll-mt-16 border-b border-[#E6E0D8] bg-[#FFFFFF] py-12 sm:py-16 lg:py-20">
          <div className="mx-auto max-w-[1200px] space-y-14 px-4 sm:space-y-20 sm:px-6 lg:px-8">
            {/* Sila Collaboration */}
            <div className="grid items-stretch gap-6 sm:gap-8 lg:grid-cols-12 lg:gap-12">
              <div className="min-w-0 lg:col-span-5">
                <div className="aspect-[4/3] w-full overflow-hidden rounded-md bg-[#F3EFE9] lg:h-full">
                  <BrandImage
                    src={EDITORIAL_MEDIA.teaRitual}
                    alt="Botanical loose-leaf tea ritual"
                    fallbackLabel="Speciality Tea"
                    className="h-full w-full object-cover"
                  />
                </div>
              </div>

              <div className="flex min-w-0 flex-col justify-center lg:col-span-7">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#4B6443]">Senapati × Sila</p>
                    <h2 className="mt-1 font-display text-2xl font-semibold text-[#241711] sm:text-4xl">
                      New Speciality Tea
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setGalleryIndex(6)}
                    className="self-start text-xs font-medium text-[#65564D] underline underline-offset-4 hover:text-[#241711] whitespace-nowrap cursor-pointer sm:self-auto"
                  >
                    View Tea Sheet
                  </button>
                </div>

                <div className="mt-5 divide-y divide-[#E6E0D8] border-t border-b border-[#E6E0D8] sm:mt-6">
                  {silaTeas.map((tea) => (
                    <div key={tea.id} className="flex items-start justify-between gap-3 py-3.5 sm:gap-4">
                      <div className="min-w-0 flex-1">
                        <p className="break-words text-sm font-semibold text-[#241711]">{tea.name}</p>
                        {tea.description && <p className="break-words text-xs text-[#4B6443]">{tea.description}</p>}
                        {tea.ingredients && <p className="mt-0.5 break-words text-xs text-[#65564D]">{tea.ingredients}</p>}
                      </div>
                      <div className="flex shrink-0 items-center gap-2.5 sm:gap-3">
                        <span className="font-data text-xs text-[#241711] sm:text-sm">{formatRp(tea.priceK)}</span>
                        <button
                          type="button"
                          disabled={!catalog.settings.orderingOpen}
                          onClick={() => quickAddRegularItem(tea)}
                          aria-label={`Add ${tea.name}`}
                          className="inline-flex h-10 w-10 items-center justify-center rounded border border-[#D4CBC0] text-[#241711] hover:border-[#241711] hover:bg-[#241711] hover:text-[#FAF9F7] disabled:opacity-40 sm:h-8 sm:w-8 cursor-pointer"
                        >
                          <Plus className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Premium Matcha Series */}
            <div className="grid items-stretch gap-6 sm:gap-8 lg:grid-cols-12 lg:gap-12">
              <div className="order-2 flex min-w-0 flex-col justify-center lg:order-1 lg:col-span-7">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#4B6443]">A New Standard of Matcha</p>
                    <h2 className="mt-1 font-display text-2xl font-semibold text-[#241711] sm:text-4xl">
                      Premium Matcha Series
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setGalleryIndex(7)}
                    className="self-start text-xs font-medium text-[#65564D] underline underline-offset-4 hover:text-[#241711] whitespace-nowrap cursor-pointer sm:self-auto"
                  >
                    View Poster
                  </button>
                </div>

                <div className="mt-5 grid grid-cols-1 border-t border-[#E6E0D8] sm:mt-6 sm:grid-cols-2 sm:gap-x-8">
                  {matchaSeries.map((drink) => (
                    <div
                      key={drink.id}
                      className="flex min-w-0 items-center justify-between gap-3 border-b border-[#E6E0D8] py-3.5 sm:py-4"
                    >
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => setActiveModalItem({ kind: 'regular', data: drink, categoryLabel: 'Premium Matcha' })}
                          className="break-words text-left text-sm font-semibold text-[#241711] hover:text-[#4B6443] cursor-pointer"
                        >
                          {drink.name}
                        </button>
                        <p className="font-data mt-0.5 text-xs text-[#65564D]">{formatRp(drink.priceK)}</p>
                      </div>
                      <button
                        type="button"
                        disabled={!catalog.settings.orderingOpen}
                        onClick={() =>
                          setActiveModalItem({ kind: 'regular', data: drink, categoryLabel: 'Premium Matcha' })
                        }
                        aria-label={`Customize ${drink.name}`}
                        className="inline-flex h-10 shrink-0 items-center gap-1 rounded border border-[#D4CBC0] px-3 text-xs font-medium text-[#241711] hover:border-[#241711] hover:bg-[#241711] hover:text-[#FAF9F7] disabled:opacity-40 sm:h-8 sm:px-2.5 cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Add</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="order-1 min-w-0 lg:order-2 lg:col-span-5">
                <div className="aspect-[4/5] w-full overflow-hidden rounded-md bg-[#EEF3E8] lg:h-full">
                  <BrandImage
                    src={EDITORIAL_MEDIA.matchaSeries}
                    alt="Senapati Premium Matcha Series"
                    fallbackLabel="Premium Matcha Series"
                    className="h-full w-full object-contain"
                  />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ── CONDITIONAL RAMADAN SECTION (Strictly omitted when OFF) ──── */}
        {ramadanVisible && (
          <section id="ramadan" className="scroll-mt-16 border-b border-[#E6E0D8] bg-[#F3EFE9] py-12 sm:py-16">
            <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
              <div className="max-w-2xl min-w-0">
                <p className="text-xs font-medium text-[#4B6443]">Seasonal Offering</p>
                <h2 className="mt-1 break-words font-display text-2xl font-semibold text-[#241711] sm:text-4xl">
                  {catalog.ramadan.config?.title || 'Ramadan Menu'}
                </h2>
                {catalog.ramadan.config?.subtitle && (
                  <p className="mt-2 break-words text-sm text-[#65564D]">{catalog.ramadan.config.subtitle}</p>
                )}
                {catalog.ramadan.config?.servingHours && (
                  <p className="mt-1 break-words text-xs font-medium text-[#241711]">{catalog.ramadan.config.servingHours}</p>
                )}
                {catalog.ramadan.config?.notes && (
                  <p className="mt-2 break-words text-xs text-[#65564D]">{catalog.ramadan.config.notes}</p>
                )}
              </div>

              {ramadanItems.length === 0 ? (
                <p className="mt-8 border-t border-[#D4CBC0] pt-6 text-sm text-[#65564D]">
                  Seasonal offerings are being finalized and will be listed here shortly.
                </p>
              ) : (
                <div className="mt-8 grid grid-cols-1 gap-x-10 border-t border-[#D4CBC0] md:grid-cols-2">
                  {ramadanItems.map((item) => (
                    <article key={item.id} className="flex min-w-0 flex-col justify-between border-b border-[#D4CBC0] py-5">
                      <div className="flex items-start justify-between gap-3 sm:gap-4">
                        <div className="min-w-0 flex-1">
                          <p className="text-xs text-[#4B6443]">{item.course}</p>
                          <button
                            type="button"
                            onClick={() =>
                              setActiveModalItem({
                                kind: 'ramadan',
                                data: item,
                                categoryLabel: catalog.ramadan.config?.title || 'Ramadan Menu',
                              })
                            }
                            className="mt-1 break-words text-left text-base font-medium text-[#241711] hover:text-[#4B6443] cursor-pointer"
                          >
                            {item.name}
                          </button>
                          {item.description && (
                            <p className="mt-1 break-words text-sm text-[#65564D]">{item.description}</p>
                          )}
                        </div>
                        {item.image && (
                          <div className="h-[72px] w-[72px] shrink-0 overflow-hidden rounded-md bg-[#FAF9F7] sm:h-20 sm:w-20">
                            <BrandImage src={item.image} alt={item.name} className="h-full w-full object-cover" />
                          </div>
                        )}
                      </div>
                      <div className="mt-4 flex items-center justify-between gap-3 sm:gap-4">
                        <span className="font-data shrink-0 text-sm font-medium text-[#241711]">{formatRp(item.priceK)}</span>
                        <button
                          type="button"
                          disabled={!catalog.settings.orderingOpen}
                          onClick={() => quickAddRamadanItem(item)}
                          className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-md border border-[#241711] bg-[#FFFFFF] px-3.5 text-xs font-medium text-[#241711] hover:bg-[#241711] hover:text-[#FAF9F7] disabled:opacity-50 sm:h-9 cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>Add</span>
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        {/* ── 4. FULL INTERACTIVE ORDERING MENU ────────────────────────── */}
        <section id="menu" className="scroll-mt-16 border-b border-[#E6E0D8] py-12 sm:py-16 lg:py-20">
          <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col justify-between gap-4 sm:gap-6 md:flex-row md:items-end">
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#65564D]">Order Online</p>
                <h2 className="mt-1 font-display text-2xl font-semibold text-[#241711] sm:text-4xl">
                  Full Cafe Menu
                </h2>
              </div>

              <div className="relative w-full md:w-80">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#65564D]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search coffee, tea, pasta, snacks..."
                  className="h-11 w-full rounded-md border border-[#D4CBC0] bg-[#FFFFFF] pl-9 pr-10 text-sm text-[#241711] placeholder:text-[#65564D]/65 focus:border-[#4B6443] focus:outline-none focus:ring-1 focus:ring-[#4B6443] sm:h-10"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="absolute right-2 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center text-[#65564D] hover:text-[#241711] cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Category filter bar — strictly bounded horizontal scroll inside container */}
            <div
              className="no-scrollbar mt-5 flex w-full max-w-full gap-2 overflow-x-auto overscroll-x-contain pb-2 sm:mt-7"
              role="tablist"
              aria-label="Menu categories"
            >
              <button
                type="button"
                role="tab"
                aria-selected={selectedCategory === 'all'}
                onClick={() => setSelectedCategory('all')}
                className={`h-10 rounded-md px-3.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer sm:h-9 ${
                  selectedCategory === 'all'
                    ? 'bg-[#241711] text-[#FAF9F7]'
                    : 'border border-[#E6E0D8] bg-[#FFFFFF] text-[#65564D] hover:border-[#241711] hover:text-[#241711]'
                }`}
              >
                All Menu
              </button>

              {ramadanVisible && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={selectedCategory === 'ramadan'}
                  onClick={() => setSelectedCategory('ramadan')}
                  className={`h-10 rounded-md px-3.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer sm:h-9 ${
                    selectedCategory === 'ramadan'
                      ? 'bg-[#4B6443] text-[#FAF9F7]'
                      : 'border border-[#4B6443]/40 bg-[#FFFFFF] text-[#4B6443] hover:bg-[#4B6443] hover:text-[#FAF9F7]'
                  }`}
                >
                  {catalog.ramadan.config?.title || 'Ramadan Menu'}
                </button>
              )}

              {catalog.categories.map((cat) => {
                const active = selectedCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setSelectedCategory(cat.id)}
                    className={`h-10 rounded-md px-3.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer sm:h-9 ${
                      active
                        ? 'bg-[#241711] text-[#FAF9F7]'
                        : 'border border-[#E6E0D8] bg-[#FFFFFF] text-[#65564D] hover:border-[#241711] hover:text-[#241711]'
                    }`}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>

            {/* Menu Grid */}
            {filteredRegularItems.length === 0 && filteredRamadanItems.length === 0 ? (
              <div className="mt-10 border border-[#E6E0D8] bg-[#FFFFFF] px-6 py-14 text-center">
                <p className="font-display text-2xl text-[#241711]">No items matched your search</p>
                <p className="mt-1 text-sm text-[#65564D]">Try another keyword or clear the category filter.</p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedCategory('all');
                  }}
                  className="mt-5 h-9 rounded-md bg-[#241711] px-4 text-xs font-medium text-[#FAF9F7] cursor-pointer"
                >
                  Show All Menu
                </button>
              </div>
            ) : (
              <div className="mt-6 grid grid-cols-1 gap-x-10 border-t border-[#E6E0D8] md:grid-cols-2">
                {filteredRamadanItems.map((rItem) => (
                  <article key={rItem.id} className="flex min-w-0 flex-col justify-between border-b border-[#E6E0D8] py-5 sm:px-3 sm:hover:bg-[#FFFFFF]">
                    <div className="flex items-start justify-between gap-3 sm:gap-4">
                      <div className="min-w-0 flex-1">
                        <p className="break-words text-xs text-[#4B6443]">
                          {catalog.ramadan.config?.title || 'Ramadan Menu'} · {rItem.course}
                        </p>
                        <button
                          type="button"
                          onClick={() =>
                            setActiveModalItem({
                              kind: 'ramadan',
                              data: rItem,
                              categoryLabel: catalog.ramadan.config?.title || 'Ramadan Menu',
                            })
                          }
                          className="mt-1 break-words text-left text-base font-medium text-[#241711] hover:text-[#4B6443] cursor-pointer"
                        >
                          {rItem.name}
                        </button>
                        {rItem.description && <p className="mt-1 break-words text-sm text-[#65564D]">{rItem.description}</p>}
                      </div>
                      {rItem.image && (
                        <div className="h-[72px] w-[72px] shrink-0 overflow-hidden rounded-md bg-[#F3EFE9] sm:h-20 sm:w-20">
                          <BrandImage src={rItem.image} alt={rItem.name} className="h-full w-full object-cover" />
                        </div>
                      )}
                    </div>
                    <div className="mt-4 flex items-center justify-between gap-3 sm:gap-4">
                      <span className="font-data shrink-0 text-sm font-medium text-[#241711]">{formatRp(rItem.priceK)}</span>
                      <button
                        type="button"
                        disabled={!catalog.settings.orderingOpen}
                        onClick={() => quickAddRamadanItem(rItem)}
                        className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-md border border-[#D4CBC0] bg-[#FFFFFF] px-3.5 text-xs font-medium text-[#241711] hover:border-[#241711] hover:bg-[#241711] hover:text-[#FAF9F7] disabled:opacity-50 sm:h-9 cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Add</span>
                      </button>
                    </div>
                  </article>
                ))}

                {filteredRegularItems.map((item) => (
                  <MenuCard
                    key={item.id}
                    item={item}
                    categoryLabel={categoryLabels[item.category] || item.category}
                    orderingOpen={catalog.settings.orderingOpen}
                    onSelect={(selected) =>
                      setActiveModalItem({
                        kind: 'regular',
                        data: selected,
                        categoryLabel: categoryLabels[selected.category] || selected.category,
                      })
                    }
                    onQuickAdd={quickAddRegularItem}
                  />
                ))}
              </div>
            )}
          </div>
        </section>

        {/* ── 5. VISIT & ORIGINAL MENU ARCHIVE ─────────────────────────── */}
        <section id="visit" className="scroll-mt-16 py-12 sm:py-16 lg:py-20">
          <div className="mx-auto max-w-[1200px] space-y-12 px-4 sm:space-y-16 sm:px-6 lg:px-8">
            <div className="grid items-stretch gap-6 sm:gap-8 lg:grid-cols-12 lg:gap-12">
              <div className="flex min-w-0 flex-col justify-center lg:col-span-5">
                <p className="text-xs font-medium text-[#65564D]">Visit the Space</p>
                <h2 className="mt-1 break-words font-display text-2xl font-semibold text-[#241711] sm:text-4xl">
                  {catalog.settings.name}
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-[#65564D]">
                  {catalog.settings.tagline}. Find a seat inside beside the espresso bar or unwind outdoors in the courtyard.
                </p>

                <dl className="mt-6 space-y-4 border-t border-[#E6E0D8] pt-6 text-sm">
                  <div>
                    <dt className="text-xs text-[#65564D]">Address</dt>
                    <dd className="mt-0.5 break-words font-medium text-[#241711]">{catalog.settings.address}</dd>
                  </div>
                  {catalog.settings.openingHours && (
                    <div>
                      <dt className="text-xs text-[#65564D]">Opening Hours</dt>
                      <dd className="mt-0.5 break-words font-medium text-[#241711]">{catalog.settings.openingHours}</dd>
                    </div>
                  )}
                  {catalog.settings.phone && (
                    <div>
                      <dt className="text-xs text-[#65564D]">Phone</dt>
                      <dd className="font-data mt-0.5 break-words font-medium text-[#241711]">{catalog.settings.phone}</dd>
                    </div>
                  )}
                  {catalog.settings.instagram && (
                    <div>
                      <dt className="text-xs text-[#65564D]">Instagram</dt>
                      <dd className="mt-0.5 break-words font-medium text-[#241711]">{catalog.settings.instagram}</dd>
                    </div>
                  )}
                  {catalog.settings.email && (
                    <div>
                      <dt className="text-xs text-[#65564D]">Email</dt>
                      <dd className="mt-0.5 break-all font-medium text-[#241711]">{catalog.settings.email}</dd>
                    </div>
                  )}
                </dl>
              </div>

              <div className="min-w-0 lg:col-span-7">
                <div className="aspect-[16/10] w-full overflow-hidden rounded-md bg-[#F3EFE9] lg:h-full">
                  <BrandImage
                    src={EDITORIAL_MEDIA.courtyard}
                    alt="Outdoor terrace seating inspired by Senapati Coffee & Space"
                    fallbackLabel="Senapati Courtyard"
                    className="h-full w-full object-cover"
                  />
                </div>
              </div>
            </div>

            {/* Original Uploaded Menu Sheets */}
            <div className="border-t border-[#E6E0D8] pt-10 sm:pt-12">
              <div className="flex flex-col justify-between gap-1.5 sm:flex-row sm:items-end sm:gap-2">
                <div>
                  <p className="text-xs font-medium text-[#65564D]">Original Printed Menu</p>
                  <h3 className="mt-1 font-display text-2xl font-semibold text-[#241711]">
                    Browse official menu sheets
                  </h3>
                </div>
                <p className="text-xs text-[#65564D]">Tap any sheet to inspect full size</p>
              </div>

              <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
                {catalog.uploadedAssets.map((asset, idx) => (
                  <button
                    key={asset.id}
                    type="button"
                    onClick={() => setGalleryIndex(idx)}
                    className="group min-w-0 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4B6443]"
                  >
                    <div className="aspect-[3/4] w-full overflow-hidden rounded-md border border-[#E6E0D8] bg-[#FFFFFF]">
                      <BrandImage
                        src={asset.imageUrl}
                        alt={asset.title}
                        fallbackLabel={asset.title}
                        className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                      />
                    </div>
                    <p className="mt-2 truncate text-xs font-medium text-[#241711] group-hover:text-[#4B6443]">{asset.title}</p>
                    <p className="truncate text-[11px] text-[#65564D]">{asset.subtitle}</p>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* ── FOOTER ─────────────────────────────────────────────────────── */}
      <footer className="border-t border-[#E6E0D8] bg-[#FFFFFF] py-10 sm:py-12">
        <div className="mx-auto flex max-w-[1200px] flex-col justify-between gap-6 px-4 sm:flex-row sm:items-center sm:gap-8 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <div className="h-10 w-10 shrink-0 overflow-hidden rounded-full border border-[#E6E0D8] sm:h-11 sm:w-11">
              <BrandImage src={catalog.settings.logoUrl} alt={catalog.settings.name} className="h-full w-full object-cover" />
            </div>
            <div className="min-w-0">
              <p className="truncate font-display text-lg font-semibold text-[#241711] sm:text-xl">{catalog.settings.name}</p>
              <p className="break-words text-xs text-[#65564D]">{catalog.settings.address}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-[#65564D] sm:gap-6">
            <button type="button" onClick={() => scrollToSection('menu')} className="min-h-[36px] hover:text-[#241711] cursor-pointer">
              Menu
            </button>
            <button type="button" onClick={() => setCartOpen(true)} className="min-h-[36px] hover:text-[#241711] cursor-pointer">
              Order &amp; Track
            </button>
            <button type="button" onClick={() => navigate('admin')} className="min-h-[36px] hover:text-[#241711] cursor-pointer">
              Admin Dashboard
            </button>
            <span className="text-[#65564D]/80">© {new Date().getFullYear()} {catalog.settings.name}</span>
          </div>
        </div>
      </footer>

      {/* ── MODALS & DRAWERS ───────────────────────────────────────────── */}
      <ItemModal
        item={activeModalItem}
        addons={catalog.addons}
        orderingOpen={catalog.settings.orderingOpen}
        onClose={() => setActiveModalItem(null)}
        onAddToCart={addToCart}
      />

      <CartDrawer
        open={cartOpen}
        items={cart}
        orderingOpen={catalog.settings.orderingOpen}
        onClose={() => setCartOpen(false)}
        onUpdateQty={updateCartQty}
        onRemove={removeCartItem}
        onClearCart={() => setCart([])}
        onOrderCreated={() => {
          if (adminState) loadAdminSession();
        }}
      />

      <MenuGalleryModal
        assets={catalog.uploadedAssets}
        activeIndex={galleryIndex}
        onChangeIndex={setGalleryIndex}
      />
    </div>
  );
}
