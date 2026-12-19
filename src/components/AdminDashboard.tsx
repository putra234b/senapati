import { useMemo, useState, type FormEvent } from 'react';
import {
  ArrowUpRight,
  ClipboardList,
  Coffee,
  Eye,
  EyeOff,
  LayoutDashboard,
  LogOut,
  Menu,
  MoonStar,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AdminStateResponse,
  BusinessSettings,
  MenuCategoryId,
  MenuItem,
  OrderStatus,
  RamadanConfig,
  RamadanItem,
} from '../../shared/types.ts';
import { api } from '../lib/api.ts';
import { formatOrderStatus, formatRp, formatTimestamp, statusTextColor } from '../lib/format.ts';
import { BrandImage } from './BrandImage.tsx';

type AdminTab = 'overview' | 'orders' | 'menu' | 'ramadan' | 'settings';

interface AdminDashboardProps {
  username: string;
  initialState: AdminStateResponse;
  onStateChange: (next: AdminStateResponse) => void;
  onCatalogDirty: () => void;
  onBackToStorefront: () => void;
  onLogout: () => void;
}

const ORDER_STATUS_OPTIONS: OrderStatus[] = ['pending', 'preparing', 'ready', 'completed', 'cancelled'];

const TAB_META: Array<{ id: AdminTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'orders', label: 'Orders', icon: ClipboardList },
  { id: 'menu', label: 'Regular Menu', icon: Coffee },
  { id: 'ramadan', label: 'Ramadan Menu', icon: MoonStar },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function AdminDashboard({
  username,
  initialState,
  onStateChange,
  onCatalogDirty,
  onBackToStorefront,
  onLogout,
}: AdminDashboardProps) {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  // Orders filter state
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<OrderStatus | 'all'>('all');
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);

  // Regular menu filter + editor modal state
  const [menuSearch, setMenuSearch] = useState('');
  const [menuCategoryFilter, setMenuCategoryFilter] = useState<MenuCategoryId | 'all'>('all');
  const [editingMenuItem, setEditingMenuItem] = useState<Partial<MenuItem> | null>(null);
  const [menuVariantsText, setMenuVariantsText] = useState('');
  const [savingMenuItem, setSavingMenuItem] = useState(false);

  // Ramadan config + item modal state
  const [ramadanDraft, setRamadanDraft] = useState<RamadanConfig>(initialState.ramadanConfig);
  const [savingRamadanConfig, setSavingRamadanConfig] = useState(false);
  const [editingRamadanItem, setEditingRamadanItem] = useState<Partial<RamadanItem> | null>(null);
  const [savingRamadanItem, setSavingRamadanItem] = useState(false);

  // Settings draft + password form
  const [settingsDraft, setSettingsDraft] = useState<BusinessSettings>(initialState.settings);
  const [savingSettings, setSavingSettings] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  const showToast = (kind: 'success' | 'error', message: string) => {
    setToast({ kind, message });
    window.setTimeout(() => {
      setToast((curr) => (curr?.message === message ? null : curr));
    }, 3500);
  };

  const refreshState = async () => {
    setRefreshing(true);
    try {
      const fresh = await api.getAdminState();
      onStateChange(fresh);
      setRamadanDraft(fresh.ramadanConfig);
      setSettingsDraft(fresh.settings);
      onCatalogDirty();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to refresh data.');
    } finally {
      setRefreshing(false);
    }
  };

  // Metrics
  const metrics = useMemo(() => {
    const activeOrders = initialState.orders.filter(
      (o) => o.status === 'pending' || o.status === 'preparing' || o.status === 'ready'
    ).length;
    const revenueK = initialState.orders
      .filter((o) => o.status !== 'cancelled')
      .reduce((sum, o) => sum + o.totalK, 0);
    const availableMenuCount = initialState.menuItems.filter((i) => i.available).length;
    return {
      totalMenu: initialState.menuItems.length,
      availableMenu: availableMenuCount,
      totalOrders: initialState.orders.length,
      activeOrders,
      revenueK,
      ramadanCount: initialState.ramadanItems.length,
    };
  }, [initialState]);

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return initialState.orders.filter((o) => {
      if (orderStatusFilter !== 'all' && o.status !== orderStatusFilter) return false;
      if (!q) return true;
      return (
        o.orderCode.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        (o.tableNumber || '').toLowerCase().includes(q)
      );
    });
  }, [initialState.orders, orderSearch, orderStatusFilter]);

  const filteredMenuItems = useMemo(() => {
    const q = menuSearch.trim().toLowerCase();
    return initialState.menuItems.filter((item) => {
      if (menuCategoryFilter !== 'all' && item.category !== menuCategoryFilter) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        (item.description || '').toLowerCase().includes(q) ||
        (item.ingredients || '').toLowerCase().includes(q)
      );
    });
  }, [initialState.menuItems, menuSearch, menuCategoryFilter]);

  const categoryMap = useMemo(() => {
    return Object.fromEntries(initialState.categories.map((c) => [c.id, c.label])) as Record<MenuCategoryId, string>;
  }, [initialState.categories]);

  // ── Handlers ──────────────────────────────────────────────────────────
  const handleOrderStatus = async (orderId: string, status: OrderStatus) => {
    try {
      const updated = await api.updateOrderStatus(orderId, status);
      onStateChange({
        ...initialState,
        orders: initialState.orders.map((o) => (o.id === orderId ? updated : o)),
      });
      showToast('success', `Order ${updated.orderCode} updated to ${formatOrderStatus(status)}.`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Unable to update order status.');
    }
  };

  const handleDeleteOrder = async (orderId: string, orderCode: string) => {
    try {
      await api.deleteOrder(orderId);
      onStateChange({
        ...initialState,
        orders: initialState.orders.filter((o) => o.id !== orderId),
      });
      showToast('success', `Order ${orderCode} removed.`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Unable to delete order.');
    }
  };

  const openNewMenuModal = () => {
    setEditingMenuItem({
      name: '',
      category: menuCategoryFilter === 'all' ? 'espressobased' : menuCategoryFilter,
      priceK: 25,
      description: '',
      ingredients: '',
      collectionNote: '',
      image: '',
      allowAddons: false,
      featured: false,
      available: true,
    });
    setMenuVariantsText('');
  };

  const openEditMenuModal = (item: MenuItem) => {
    setEditingMenuItem({ ...item });
    setMenuVariantsText(item.variants ? item.variants.join(', ') : '');
  };

  const handleSaveMenuItem = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingMenuItem) return;
    setSavingMenuItem(true);
    const variants = menuVariantsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    try {
      const payload: Partial<MenuItem> = {
        ...editingMenuItem,
        priceK: Number(editingMenuItem.priceK),
        variants,
      };

      if (editingMenuItem.id) {
        const updated = await api.updateMenuItem(editingMenuItem.id, payload);
        onStateChange({
          ...initialState,
          menuItems: initialState.menuItems.map((i) => (i.id === updated.id ? updated : i)),
        });
        showToast('success', `Saved "${updated.name}".`);
      } else {
        const created = await api.createMenuItem(payload);
        onStateChange({
          ...initialState,
          menuItems: [...initialState.menuItems, created],
        });
        showToast('success', `Added "${created.name}".`);
      }
      onCatalogDirty();
      setEditingMenuItem(null);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Unable to save menu item.');
    } finally {
      setSavingMenuItem(false);
    }
  };

  const handleToggleMenuAvailability = async (item: MenuItem) => {
    try {
      const updated = await api.updateMenuItem(item.id, { available: !item.available });
      onStateChange({
        ...initialState,
        menuItems: initialState.menuItems.map((i) => (i.id === updated.id ? updated : i)),
      });
      onCatalogDirty();
      showToast('success', `${updated.name} is now ${updated.available ? 'available' : 'hidden'}.`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Unable to update availability.');
    }
  };

  const handleDeleteMenuItem = async (item: MenuItem) => {
    try {
      await api.deleteMenuItem(item.id);
      onStateChange({
        ...initialState,
        menuItems: initialState.menuItems.filter((i) => i.id !== item.id),
      });
      onCatalogDirty();
      showToast('success', `Deleted "${item.name}".`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Unable to delete item.');
    }
  };

  // Ramadan publishing controls
  const handleToggleRamadanPublish = async () => {
    const nextEnabled = !initialState.ramadanConfig.enabled;
    setSavingRamadanConfig(true);
    try {
      const updated = await api.updateRamadanConfig({ ...ramadanDraft, enabled: nextEnabled });
      setRamadanDraft(updated);
      onStateChange({ ...initialState, ramadanConfig: updated });
      onCatalogDirty();
      showToast(
        'success',
        updated.enabled
          ? 'Ramadan Menu is now PUBLISHED and visible to customers.'
          : 'Ramadan Menu is now OFF and completely hidden from customers.'
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Unable to update Ramadan status.');
    } finally {
      setSavingRamadanConfig(false);
    }
  };

  const handleSaveRamadanConfig = async (e: FormEvent) => {
    e.preventDefault();
    setSavingRamadanConfig(true);
    try {
      const updated = await api.updateRamadanConfig(ramadanDraft);
      setRamadanDraft(updated);
      onStateChange({ ...initialState, ramadanConfig: updated });
      onCatalogDirty();
      showToast('success', 'Ramadan menu settings saved.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Unable to save Ramadan settings.');
    } finally {
      setSavingRamadanConfig(false);
    }
  };

  const handleSaveRamadanItem = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingRamadanItem) return;
    setSavingRamadanItem(true);
    try {
      const payload: Partial<RamadanItem> = {
        ...editingRamadanItem,
        priceK: Number(editingRamadanItem.priceK),
      };
      if (editingRamadanItem.id) {
        const updated = await api.updateRamadanItem(editingRamadanItem.id, payload);
        onStateChange({
          ...initialState,
          ramadanItems: initialState.ramadanItems.map((i) => (i.id === updated.id ? updated : i)),
        });
        showToast('success', `Saved "${updated.name}".`);
      } else {
        const created = await api.createRamadanItem(payload);
        onStateChange({
          ...initialState,
          ramadanItems: [...initialState.ramadanItems, created],
        });
        showToast('success', `Added "${created.name}" to Ramadan menu.`);
      }
      onCatalogDirty();
      setEditingRamadanItem(null);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Unable to save Ramadan item.');
    } finally {
      setSavingRamadanItem(false);
    }
  };

  const handleToggleRamadanItemAvailable = async (item: RamadanItem) => {
    try {
      const updated = await api.updateRamadanItem(item.id, { available: !item.available });
      onStateChange({
        ...initialState,
        ramadanItems: initialState.ramadanItems.map((i) => (i.id === updated.id ? updated : i)),
      });
      onCatalogDirty();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Unable to update item.');
    }
  };

  const handleDeleteRamadanItem = async (item: RamadanItem) => {
    try {
      await api.deleteRamadanItem(item.id);
      onStateChange({
        ...initialState,
        ramadanItems: initialState.ramadanItems.filter((i) => i.id !== item.id),
      });
      onCatalogDirty();
      showToast('success', `Removed "${item.name}".`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Unable to delete item.');
    }
  };

  // Settings
  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const updated = await api.updateSettings(settingsDraft);
      setSettingsDraft(updated);
      onStateChange({ ...initialState, settings: updated });
      onCatalogDirty();
      showToast('success', 'Business settings updated.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setSavingPassword(true);
    try {
      await api.changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      showToast('success', 'Admin password updated.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Unable to change password.');
    } finally {
      setSavingPassword(false);
    }
  };

  const currentTabLabel = TAB_META.find((t) => t.id === tab)?.label || 'Overview';

  return (
    <div className="flex min-h-screen bg-[#FAF9F7] text-[#241711]">
      {/* Mobile sidebar backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#241711]/40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-[#E6E0D8] bg-[#FFFFFF] transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-[#E6E0D8] px-5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-8 w-8 shrink-0 overflow-hidden rounded-full border border-[#E6E0D8]">
              <BrandImage src={initialState.settings.logoUrl} alt={initialState.settings.name} className="h-full w-full object-cover" />
            </div>
            <span className="font-display text-xl font-semibold truncate text-[#241711]">Senapati</span>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="inline-flex h-10 w-10 items-center justify-center rounded border border-[#E6E0D8] lg:hidden cursor-pointer"
            aria-label="Close sidebar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 p-3" aria-label="Admin navigation">
          {TAB_META.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  setSidebarOpen(false);
                }}
                className={`flex h-10 w-full items-center justify-between rounded-md px-3 text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#241711] text-[#FAF9F7]'
                    : 'text-[#65564D] hover:bg-[#F3EFE9] hover:text-[#241711]'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4 stroke-[1.75]" />
                  <span>{item.label}</span>
                </span>
                {item.id === 'ramadan' && (
                  <span
                    className={`font-data text-[11px] ${
                      active ? 'text-[#FAF9F7]/85' : initialState.ramadanConfig.enabled ? 'text-[#4B6443]' : 'text-[#65564D]'
                    }`}
                  >
                    {initialState.ramadanConfig.enabled ? 'ON' : 'OFF'}
                  </span>
                )}
                {item.id === 'orders' && metrics.activeOrders > 0 && (
                  <span className={`font-data text-xs ${active ? 'text-[#FAF9F7]/85' : 'text-[#4B6443]'}`}>
                    {metrics.activeOrders}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-[#E6E0D8] p-4 space-y-2">
          <p className="text-xs text-[#65564D] truncate">Signed in as <span className="font-medium text-[#241711]">{username}</span></p>
          <button
            type="button"
            onClick={onBackToStorefront}
            className="flex h-10 w-full items-center justify-center gap-1.5 rounded-md border border-[#D4CBC0] text-xs font-medium text-[#241711] hover:bg-[#F3EFE9] sm:h-9 cursor-pointer"
          >
            <span>Open Storefront</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="flex h-10 w-full items-center justify-center gap-1.5 rounded-md text-xs font-medium text-[#65564D] hover:bg-[#F3EFE9] hover:text-[#9B2C2C] sm:h-9 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-[#E6E0D8] bg-[#FAF9F7]/95 px-3 backdrop-blur-sm sm:h-16 sm:gap-4 sm:px-8">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[#D4CBC0] lg:hidden cursor-pointer"
              aria-label="Open sidebar"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex min-w-0 items-center gap-2 text-sm">
              <span className="hidden text-[#65564D] sm:inline whitespace-nowrap">Admin</span>
              <span className="hidden text-[#D4CBC0] sm:inline">/</span>
              <h1 className="truncate font-semibold text-[#241711] whitespace-nowrap">{currentTabLabel}</h1>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={refreshState}
              disabled={refreshing}
              aria-label="Refresh admin data"
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-md border border-[#D4CBC0] bg-[#FFFFFF] px-2.5 text-xs font-medium text-[#241711] hover:bg-[#F3EFE9] disabled:opacity-50 sm:h-9 sm:px-3 whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <button
              type="button"
              onClick={onBackToStorefront}
              className="hidden h-9 items-center gap-1.5 rounded-md bg-[#241711] px-3.5 text-xs font-medium text-[#FAF9F7] hover:bg-[#4A2511] sm:inline-flex whitespace-nowrap cursor-pointer"
            >
              <span>View Site</span>
            </button>
          </div>
        </header>

        {/* Feedback Banner */}
        {toast && (
          <div className="px-4 pt-4 sm:px-8">
            <div
              role="status"
              className={`flex items-start justify-between gap-3 border px-4 py-3 text-sm sm:items-center ${
                toast.kind === 'success'
                  ? 'border-[#4B6443]/40 bg-[#4B6443]/10 text-[#241711]'
                  : 'border-[#9B2C2C]/40 bg-[#9B2C2C]/10 text-[#9B2C2C]'
              }`}
            >
              <span className="min-w-0 break-words">{toast.message}</span>
              <button
                type="button"
                onClick={() => setToast(null)}
                aria-label="Dismiss notification"
                className="shrink-0 cursor-pointer opacity-70 hover:opacity-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-6 sm:px-8 sm:py-8">
          {/* ── OVERVIEW TAB ─────────────────────────────────────────── */}
          {tab === 'overview' && (
            <div className="space-y-8">
              <div>
                <h2 className="font-display text-3xl font-semibold text-[#241711]">Cafe Overview</h2>
                <p className="mt-1 text-sm text-[#65564D]">
                  Live snapshot of {initialState.settings.name} at {initialState.settings.address}.
                </p>
              </div>

              {/* Clean single-elevation KPI grid */}
              <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
                <div className="min-w-0 border border-[#E6E0D8] bg-[#FFFFFF] p-3.5 sm:p-5">
                  <p className="text-xs text-[#65564D]">Regular Menu</p>
                  <p className="font-data mt-1.5 text-xl font-medium text-[#241711] sm:mt-2 sm:text-2xl">{metrics.totalMenu}</p>
                  <p className="mt-1 text-xs text-[#65564D]">{metrics.availableMenu} available</p>
                </div>

                <div className="min-w-0 border border-[#E6E0D8] bg-[#FFFFFF] p-3.5 sm:p-5">
                  <p className="text-xs text-[#65564D]">Active Orders</p>
                  <p className="font-data mt-1.5 text-xl font-medium text-[#241711] sm:mt-2 sm:text-2xl">{metrics.activeOrders}</p>
                  <p className="mt-1 text-xs text-[#65564D]">{metrics.totalOrders} total logged</p>
                </div>

                <div className="min-w-0 border border-[#E6E0D8] bg-[#FFFFFF] p-3.5 sm:p-5">
                  <p className="text-xs text-[#65564D]">Order Volume</p>
                  <p className="font-data mt-1.5 break-words text-base font-medium text-[#241711] sm:mt-2 sm:text-2xl">{formatRp(metrics.revenueK)}</p>
                  <p className="mt-1 text-xs text-[#65564D]">Excl. cancelled</p>
                </div>

                <div className="min-w-0 border border-[#E6E0D8] bg-[#FFFFFF] p-3.5 sm:p-5">
                  <p className="text-xs text-[#65564D]">Ramadan Menu</p>
                  <p className={`mt-1.5 break-words text-base font-semibold sm:mt-2 sm:text-2xl ${initialState.ramadanConfig.enabled ? 'text-[#4B6443]' : 'text-[#65564D]'}`}>
                    {initialState.ramadanConfig.enabled ? 'Published (ON)' : 'Hidden (OFF)'}
                  </p>
                  <p className="mt-1 text-xs text-[#65564D]">{metrics.ramadanCount} seasonal items</p>
                </div>
              </div>

              {/* Ramadan Quick Control Card */}
              <div className="flex flex-col justify-between gap-4 border border-[#E6E0D8] bg-[#FFFFFF] p-4 sm:flex-row sm:items-center sm:p-6">
                <div className="min-w-0">
                  <h3 className="text-base font-semibold text-[#241711]">Ramadan Menu Publishing</h3>
                  <p className="mt-1 text-sm text-[#65564D]">
                    {initialState.ramadanConfig.enabled
                      ? 'Currently live on the customer storefront.'
                      : 'Currently OFF and completely hidden from customers.'}
                  </p>
                </div>
                <div className="flex w-full flex-col gap-2 sm:w-auto sm:shrink-0 sm:flex-row sm:items-center sm:gap-3">
                  <button
                    type="button"
                    onClick={() => setTab('ramadan')}
                    className="inline-flex h-10 w-full items-center justify-center rounded-md border border-[#D4CBC0] px-4 text-xs font-medium text-[#241711] hover:bg-[#F3EFE9] sm:w-auto whitespace-nowrap cursor-pointer"
                  >
                    Manage Ramadan Menu
                  </button>
                  <button
                    type="button"
                    disabled={savingRamadanConfig}
                    onClick={handleToggleRamadanPublish}
                    className={`inline-flex h-10 w-full items-center justify-center rounded-md px-4 text-xs font-medium transition-colors sm:w-auto whitespace-nowrap cursor-pointer ${
                      initialState.ramadanConfig.enabled
                        ? 'bg-[#65564D] text-[#FAF9F7] hover:bg-[#241711]'
                        : 'bg-[#4B6443] text-[#FAF9F7] hover:bg-[#3A4F34]'
                    }`}
                  >
                    {initialState.ramadanConfig.enabled ? 'Turn OFF' : 'Publish ON'}
                  </button>
                </div>
              </div>

              {/* Recent Orders */}
              <section>
                <div className="mb-3 flex items-center justify-between gap-3">
                  <h3 className="text-base font-semibold text-[#241711]">Recent Orders</h3>
                  <button
                    type="button"
                    onClick={() => setTab('orders')}
                    className="text-xs font-medium text-[#4B6443] hover:underline whitespace-nowrap cursor-pointer"
                  >
                    View all orders
                  </button>
                </div>

                {initialState.orders.length === 0 ? (
                  <div className="border border-[#E6E0D8] bg-[#FFFFFF] px-4 py-10 text-center sm:px-6">
                    <p className="text-sm font-medium text-[#241711]">No orders placed yet</p>
                    <p className="mt-1 text-xs text-[#65564D]">
                      Orders submitted from the customer menu will appear here immediately.
                    </p>
                  </div>
                ) : (
                  <>
                    {/* Mobile cards */}
                    <div className="divide-y divide-[#E6E0D8] border border-[#E6E0D8] bg-[#FFFFFF] md:hidden">
                      {initialState.orders.slice(0, 6).map((order) => (
                        <div key={order.id} className="space-y-1 p-4">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-data text-xs font-medium text-[#241711]">{order.orderCode}</span>
                            <span className={`text-xs font-medium ${statusTextColor(order.status)}`}>
                              {formatOrderStatus(order.status)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2 text-sm">
                            <span className="min-w-0 truncate font-medium text-[#241711]">{order.customerName}</span>
                            <span className="font-data shrink-0 text-[#241711]">{formatRp(order.totalK)}</span>
                          </div>
                          <p className="text-xs text-[#65564D]">
                            {order.orderType === 'dine-in' ? `Table ${order.tableNumber}` : 'Takeaway'}
                          </p>
                        </div>
                      ))}
                    </div>

                    {/* Desktop table */}
                    <div className="hidden overflow-x-auto border border-[#E6E0D8] bg-[#FFFFFF] md:block">
                      <table className="w-full text-left text-sm">
                        <thead className="border-b border-[#E6E0D8] bg-[#FAF9F7] text-xs font-medium text-[#65564D]">
                          <tr>
                            <th className="px-4 py-3">Order</th>
                            <th className="px-4 py-3">Guest</th>
                            <th className="px-4 py-3">Service</th>
                            <th className="px-4 py-3">Status</th>
                            <th className="px-4 py-3 text-right">Total</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E6E0D8]">
                          {initialState.orders.slice(0, 6).map((order) => (
                            <tr key={order.id} className="hover:bg-[#FAF9F7]/70">
                              <td className="font-data px-4 py-3 text-xs font-medium text-[#241711]">{order.orderCode}</td>
                              <td className="px-4 py-3 text-[#241711]">{order.customerName}</td>
                              <td className="px-4 py-3 text-[#65564D]">
                                {order.orderType === 'dine-in' ? `Table ${order.tableNumber}` : 'Takeaway'}
                              </td>
                              <td className={`px-4 py-3 text-xs font-medium ${statusTextColor(order.status)}`}>
                                {formatOrderStatus(order.status)}
                              </td>
                              <td className="font-data px-4 py-3 text-right text-[#241711]">{formatRp(order.totalK)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </section>
            </div>
          )}

          {/* ── ORDERS TAB ───────────────────────────────────────────── */}
          {tab === 'orders' && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-3xl font-semibold text-[#241711]">Incoming Orders</h2>
                <p className="mt-1 text-sm text-[#65564D]">Review items, update kitchen status, and manage customer orders.</p>
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="relative flex-1 sm:max-w-xs">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#65564D]" />
                  <input
                    type="text"
                    value={orderSearch}
                    onChange={(e) => setOrderSearch(e.target.value)}
                    placeholder="Search code, guest, or table..."
                    className="h-10 w-full rounded-md border border-[#D4CBC0] bg-[#FFFFFF] pl-9 pr-3 text-sm focus:border-[#4B6443] focus:outline-none focus:ring-1 focus:ring-[#4B6443]"
                  />
                </div>

                <div className="flex flex-wrap gap-1 rounded-md bg-[#F3EFE9] p-1">
                  {(['all', ...ORDER_STATUS_OPTIONS] as const).map((status) => (
                    <button
                      key={status}
                      type="button"
                      onClick={() => setOrderStatusFilter(status)}
                      className={`h-9 rounded px-3 text-xs font-medium capitalize transition-colors cursor-pointer whitespace-nowrap sm:h-8 ${
                        orderStatusFilter === status
                          ? 'bg-[#FFFFFF] text-[#241711] shadow-xs'
                          : 'text-[#65564D] hover:text-[#241711]'
                      }`}
                    >
                      {status}
                    </button>
                  ))}
                </div>
              </div>

              {filteredOrders.length === 0 ? (
                <div className="border border-[#E6E0D8] bg-[#FFFFFF] px-6 py-12 text-center">
                  <p className="text-sm font-medium text-[#241711]">No matching orders</p>
                  <p className="mt-1 text-xs text-[#65564D]">
                    {initialState.orders.length === 0
                      ? 'Customer orders placed through the website will appear here.'
                      : 'Try clearing your search or selecting another status.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredOrders.map((order) => {
                    const expanded = expandedOrderId === order.id;
                    return (
                      <div key={order.id} className="border border-[#E6E0D8] bg-[#FFFFFF]">
                        <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                          <button
                            type="button"
                            onClick={() => setExpandedOrderId(expanded ? null : order.id)}
                            className="flex flex-1 flex-col text-left cursor-pointer"
                          >
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
                              <span className="font-data font-medium text-[#241711]">{order.orderCode}</span>
                              <span aria-hidden="true" className="text-[#D4CBC0]">·</span>
                              <span className="font-medium text-[#241711]">{order.customerName}</span>
                              <span aria-hidden="true" className="text-[#D4CBC0]">·</span>
                              <span className="text-xs text-[#65564D]">
                                {order.orderType === 'dine-in' ? `Dine In (Table ${order.tableNumber})` : 'Takeaway'}
                              </span>
                            </div>
                            <p className="mt-1 text-xs text-[#65564D]">
                              {order.items.reduce((s, i) => s + i.quantity, 0)} items · {formatTimestamp(order.createdAt)}
                              {order.customerPhone ? ` · ${order.customerPhone}` : ''}
                            </p>
                          </button>

                          <div className="flex flex-wrap items-center justify-between gap-2 sm:shrink-0 sm:justify-end sm:gap-3">
                            <span className="font-data text-sm font-semibold text-[#241711]">{formatRp(order.totalK)}</span>
                            <div className="flex items-center gap-2">
                              <select
                                aria-label={`Status for ${order.orderCode}`}
                                value={order.status}
                                onChange={(e) => handleOrderStatus(order.id, e.target.value as OrderStatus)}
                                className={`h-10 rounded-md border border-[#D4CBC0] bg-[#FAF9F7] px-2.5 text-xs font-medium cursor-pointer focus:border-[#4B6443] focus:outline-none sm:h-9 ${statusTextColor(order.status)}`}
                              >
                                {ORDER_STATUS_OPTIONS.map((opt) => (
                                  <option key={opt} value={opt} className="text-[#241711]">
                                    {formatOrderStatus(opt)}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                onClick={() => handleDeleteOrder(order.id, order.orderCode)}
                                aria-label={`Delete order ${order.orderCode}`}
                                className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-[#E6E0D8] text-[#65564D] hover:border-[#9B2C2C] hover:text-[#9B2C2C] sm:h-9 sm:w-9 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>

                        {expanded && (
                          <div className="border-t border-[#E6E0D8] bg-[#FAF9F7] px-4 py-4 text-sm">
                            <ul className="space-y-2">
                              {order.items.map((line, idx) => (
                                <li key={`${line.menuItemId}-${idx}`} className="flex justify-between gap-3 sm:gap-4">
                                  <div className="min-w-0 flex-1 break-words">
                                    <span className="font-medium text-[#241711]">
                                      {line.quantity}× {line.name}
                                    </span>
                                    {line.isRamadan && (
                                      <span className="ml-2 text-xs text-[#4B6443]">Ramadan</span>
                                    )}
                                    {line.selectedVariant && (
                                      <span className="block text-xs text-[#65564D]">Variant: {line.selectedVariant}</span>
                                    )}
                                    {line.addons.length > 0 && (
                                      <span className="block text-xs text-[#65564D]">
                                        Add-ons: {line.addons.map((a) => `${a.name} (+${formatRp(a.priceK)})`).join(', ')}
                                      </span>
                                    )}
                                    {line.notes && (
                                      <span className="block text-xs italic text-[#65564D]">Note: {line.notes}</span>
                                    )}
                                  </div>
                                  <span className="font-data shrink-0 text-[#241711]">{formatRp(line.lineTotalK)}</span>
                                </li>
                              ))}
                            </ul>
                            {order.customerNotes && (
                              <p className="mt-3 border-t border-[#E6E0D8] pt-2 text-xs text-[#65564D]">
                                <span className="font-medium text-[#241711]">Order note:</span> {order.customerNotes}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ── REGULAR MENU TAB ─────────────────────────────────────── */}
          {tab === 'menu' && (
            <div className="space-y-6">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
                <div>
                  <h2 className="font-display text-3xl font-semibold text-[#241711]">Regular Menu Catalog</h2>
                  <p className="mt-1 text-sm text-[#65564D]">
                    {initialState.menuItems.length} items loaded from the official Senapati Coffee &amp; Space menu sheets.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={openNewMenuModal}
                  className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-md bg-[#241711] px-4 text-sm font-medium text-[#FAF9F7] hover:bg-[#4A2511] sm:w-auto whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  <span>Add Menu Item</span>
                </button>
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <div className="relative flex-1 sm:max-w-sm">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#65564D]" />
                  <input
                    type="text"
                    value={menuSearch}
                    onChange={(e) => setMenuSearch(e.target.value)}
                    placeholder="Search item name or ingredient..."
                    className="h-10 w-full rounded-md border border-[#D4CBC0] bg-[#FFFFFF] pl-9 pr-3 text-sm focus:border-[#4B6443] focus:outline-none focus:ring-1 focus:ring-[#4B6443]"
                  />
                </div>
                <select
                  aria-label="Filter menu by category"
                  value={menuCategoryFilter}
                  onChange={(e) => setMenuCategoryFilter(e.target.value as MenuCategoryId | 'all')}
                  className="h-10 rounded-md border border-[#D4CBC0] bg-[#FFFFFF] px-3 text-sm text-[#241711] focus:border-[#4B6443] focus:outline-none"
                >
                  <option value="all">All Categories ({initialState.menuItems.length})</option>
                  {initialState.categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Mobile card list */}
              <div className="divide-y divide-[#E6E0D8] border border-[#E6E0D8] bg-[#FFFFFF] md:hidden">
                {filteredMenuItems.map((item) => (
                  <div key={item.id} className="p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] text-[#65564D]">{categoryMap[item.category] || item.category}</p>
                        <p className="mt-0.5 break-words text-sm font-medium text-[#241711]">{item.name}</p>
                        {(item.collectionNote || item.variants?.length) && (
                          <p className="mt-0.5 break-words text-xs text-[#65564D]">
                            {[item.collectionNote, item.variants?.length ? `Variants: ${item.variants.join(', ')}` : '']
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        )}
                      </div>
                      <span className="font-data shrink-0 text-sm font-medium text-[#241711]">
                        {formatRp(item.priceK)}
                      </span>
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleToggleMenuAvailability(item)}
                        className={`inline-flex min-h-[36px] items-center gap-1.5 text-xs font-medium cursor-pointer ${
                          item.available ? 'text-[#4B6443]' : 'text-[#65564D]'
                        }`}
                      >
                        {item.available ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                        <span>{item.available ? 'Available' : 'Hidden'}</span>
                      </button>

                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditMenuModal(item)}
                          aria-label={`Edit ${item.name}`}
                          className="inline-flex h-9 w-9 items-center justify-center rounded border border-[#E6E0D8] text-[#241711] hover:bg-[#F3EFE9] cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteMenuItem(item)}
                          aria-label={`Delete ${item.name}`}
                          className="inline-flex h-9 w-9 items-center justify-center rounded border border-[#E6E0D8] text-[#65564D] hover:border-[#9B2C2C] hover:text-[#9B2C2C] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop table */}
              <div className="hidden overflow-x-auto border border-[#E6E0D8] bg-[#FFFFFF] md:block">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-[#E6E0D8] bg-[#FAF9F7] text-xs font-medium text-[#65564D]">
                    <tr>
                      <th className="px-4 py-3">Item</th>
                      <th className="px-4 py-3">Category</th>
                      <th className="px-4 py-3 text-right">Price</th>
                      <th className="px-4 py-3">Visibility</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6E0D8]">
                    {filteredMenuItems.map((item) => (
                      <tr key={item.id} className="hover:bg-[#FAF9F7]/70">
                        <td className="px-4 py-3">
                          <p className="font-medium text-[#241711]">{item.name}</p>
                          {(item.collectionNote || item.variants?.length) && (
                            <p className="text-xs text-[#65564D]">
                              {[item.collectionNote, item.variants?.length ? `Variants: ${item.variants.join(', ')}` : '']
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs text-[#65564D] whitespace-nowrap">
                          {categoryMap[item.category] || item.category}
                        </td>
                        <td className="font-data px-4 py-3 text-right text-sm text-[#241711] whitespace-nowrap">
                          {formatRp(item.priceK)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleToggleMenuAvailability(item)}
                            className={`inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer ${
                              item.available ? 'text-[#4B6443]' : 'text-[#65564D]'
                            }`}
                          >
                            {item.available ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                            <span>{item.available ? 'Available' : 'Hidden'}</span>
                          </button>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditMenuModal(item)}
                              aria-label={`Edit ${item.name}`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded border border-[#E6E0D8] text-[#241711] hover:bg-[#F3EFE9] cursor-pointer"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteMenuItem(item)}
                              aria-label={`Delete ${item.name}`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded border border-[#E6E0D8] text-[#65564D] hover:border-[#9B2C2C] hover:text-[#9B2C2C] cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ── RAMADAN MENU TAB ─────────────────────────────────────── */}
          {tab === 'ramadan' && (
            <div className="space-y-8">
              <div>
                <h2 className="font-display text-3xl font-semibold text-[#241711]">Ramadan Menu Publishing</h2>
                <p className="mt-1 text-sm text-[#65564D]">
                  Default state is OFF. When OFF, the Ramadan menu, navigation link, filter tab, and items are completely omitted from the public storefront and customer API.
                </p>
              </div>

              {/* Publishing Toggle Control */}
              <section className="flex flex-col justify-between gap-4 border border-[#E6E0D8] bg-[#FFFFFF] p-4 sm:flex-row sm:items-center sm:gap-6 sm:p-6">
                <div className="min-w-0 space-y-1">
                  <p className="text-xs font-medium text-[#65564D]">Customer Visibility</p>
                  <p
                    className={`break-words text-lg font-semibold sm:text-xl ${
                      initialState.ramadanConfig.enabled ? 'text-[#4B6443]' : 'text-[#241711]'
                    }`}
                  >
                    {initialState.ramadanConfig.enabled
                      ? 'Published (ON) — Visible to Customers'
                      : 'Unpublished (OFF) — Completely Hidden'}
                  </p>
                  <p className="text-xs text-[#65564D]">
                    {initialState.ramadanItems.length === 0
                      ? 'No Ramadan items added yet. Add your verified seasonal dishes and prices below before publishing.'
                      : `${initialState.ramadanItems.filter((i) => i.available).length} of ${initialState.ramadanItems.length} items ready to show when ON.`}
                  </p>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={initialState.ramadanConfig.enabled}
                  disabled={savingRamadanConfig}
                  onClick={handleToggleRamadanPublish}
                  className={`inline-flex h-11 w-full items-center justify-center gap-2 rounded-md px-5 text-sm font-medium transition-colors cursor-pointer sm:w-auto sm:shrink-0 sm:whitespace-nowrap disabled:opacity-50 ${
                    initialState.ramadanConfig.enabled
                      ? 'bg-[#4B6443] text-[#FAF9F7] hover:bg-[#3A4F34]'
                      : 'border border-[#241711] bg-[#FFFFFF] text-[#241711] hover:bg-[#241711] hover:text-[#FAF9F7]'
                  }`}
                >
                  <span>{initialState.ramadanConfig.enabled ? 'ON — Click to Hide' : 'OFF — Click to Publish'}</span>
                </button>
              </section>

              {/* Ramadan Header Configuration */}
              <form onSubmit={handleSaveRamadanConfig} className="space-y-4 border border-[#E6E0D8] bg-[#FFFFFF] p-4 sm:p-6">
                <h3 className="text-base font-semibold text-[#241711]">Seasonal Section Details</h3>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="rmd-title" className="block text-xs font-medium text-[#241711]">
                      Section Title
                    </label>
                    <input
                      id="rmd-title"
                      type="text"
                      maxLength={80}
                      value={ramadanDraft.title}
                      onChange={(e) => setRamadanDraft({ ...ramadanDraft, title: e.target.value })}
                      className="mt-1.5 h-10 w-full rounded-md border border-[#D4CBC0] bg-[#FAF9F7] px-3 text-sm focus:border-[#4B6443] focus:bg-[#FFFFFF] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="rmd-hours" className="block text-xs font-medium text-[#241711]">
                      Serving Hours (optional)
                    </label>
                    <input
                      id="rmd-hours"
                      type="text"
                      maxLength={100}
                      value={ramadanDraft.servingHours}
                      onChange={(e) => setRamadanDraft({ ...ramadanDraft, servingHours: e.target.value })}
                      placeholder="e.g. Available daily for Iftar"
                      className="mt-1.5 h-10 w-full rounded-md border border-[#D4CBC0] bg-[#FAF9F7] px-3 text-sm focus:border-[#4B6443] focus:bg-[#FFFFFF] focus:outline-none"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="rmd-subtitle" className="block text-xs font-medium text-[#241711]">
                    Subtitle (optional)
                  </label>
                  <input
                    id="rmd-subtitle"
                    type="text"
                    maxLength={200}
                    value={ramadanDraft.subtitle}
                    onChange={(e) => setRamadanDraft({ ...ramadanDraft, subtitle: e.target.value })}
                    placeholder="Shown beneath the Ramadan heading when published"
                    className="mt-1.5 h-10 w-full rounded-md border border-[#D4CBC0] bg-[#FAF9F7] px-3 text-sm focus:border-[#4B6443] focus:bg-[#FFFFFF] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="rmd-notes" className="block text-xs font-medium text-[#241711]">
                    Reservation or Pre-Order Notes (optional)
                  </label>
                  <textarea
                    id="rmd-notes"
                    rows={2}
                    maxLength={300}
                    value={ramadanDraft.notes}
                    onChange={(e) => setRamadanDraft({ ...ramadanDraft, notes: e.target.value })}
                    className="mt-1.5 w-full rounded-md border border-[#D4CBC0] bg-[#FAF9F7] px-3 py-2 text-sm focus:border-[#4B6443] focus:bg-[#FFFFFF] focus:outline-none"
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingRamadanConfig}
                    className="inline-flex h-10 w-full items-center justify-center rounded-md bg-[#241711] px-5 text-sm font-medium text-[#FAF9F7] hover:bg-[#4A2511] disabled:opacity-50 sm:w-auto cursor-pointer"
                  >
                    {savingRamadanConfig ? 'Saving...' : 'Save Section Details'}
                  </button>
                </div>
              </form>

              {/* Ramadan Items CRUD */}
              <section className="space-y-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <h3 className="text-base font-semibold text-[#241711]">
                    Ramadan Menu Items ({initialState.ramadanItems.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      setEditingRamadanItem({
                        name: '',
                        course: 'Iftar Special',
                        priceK: 0,
                        description: '',
                        image: '',
                        available: true,
                      })
                    }
                    className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-md bg-[#241711] px-4 text-sm font-medium text-[#FAF9F7] hover:bg-[#4A2511] sm:w-auto whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Add Ramadan Item</span>
                  </button>
                </div>

                {initialState.ramadanItems.length === 0 ? (
                  <div className="border border-dashed border-[#D4CBC0] bg-[#FFFFFF] px-4 py-10 text-center sm:px-6 sm:py-12">
                    <p className="text-sm font-medium text-[#241711]">No Ramadan items created yet</p>
                    <p className="mx-auto mt-1 max-w-md text-xs text-[#65564D]">
                      No placeholder items or prices were invented. Add your official Ramadan packages, drinks, or takjil items when ready.
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        setEditingRamadanItem({
                          name: '',
                          course: 'Iftar Special',
                          priceK: 0,
                          description: '',
                          image: '',
                          available: true,
                        })
                      }
                      className="mt-5 inline-flex h-10 items-center gap-1.5 rounded-md border border-[#241711] px-4 text-sm font-medium text-[#241711] hover:bg-[#241711] hover:text-[#FAF9F7] cursor-pointer"
                    >
                      <Plus className="h-4 w-4" />
                      <span>Add First Ramadan Item</span>
                    </button>
                  </div>
                ) : (
                  <>
                    {/* Mobile cards */}
                    <div className="divide-y divide-[#E6E0D8] border border-[#E6E0D8] bg-[#FFFFFF] md:hidden">
                      {initialState.ramadanItems.map((item) => (
                        <div key={item.id} className="p-4">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0 flex-1">
                              <p className="text-[11px] text-[#4B6443]">{item.course}</p>
                              <p className="mt-0.5 break-words text-sm font-medium text-[#241711]">{item.name}</p>
                              {item.description && (
                                <p className="mt-0.5 break-words text-xs text-[#65564D]">{item.description}</p>
                              )}
                            </div>
                            <span className="font-data shrink-0 text-sm text-[#241711]">{formatRp(item.priceK)}</span>
                          </div>
                          <div className="mt-3 flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => handleToggleRamadanItemAvailable(item)}
                              className={`min-h-[36px] text-xs font-medium cursor-pointer ${
                                item.available ? 'text-[#4B6443]' : 'text-[#65564D]'
                              }`}
                            >
                              {item.available ? 'Available' : 'Hidden'}
                            </button>
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setEditingRamadanItem({ ...item })}
                                aria-label={`Edit ${item.name}`}
                                className="inline-flex h-9 w-9 items-center justify-center rounded border border-[#E6E0D8] text-[#241711] hover:bg-[#F3EFE9] cursor-pointer"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteRamadanItem(item)}
                                aria-label={`Delete ${item.name}`}
                                className="inline-flex h-9 w-9 items-center justify-center rounded border border-[#E6E0D8] text-[#65564D] hover:border-[#9B2C2C] hover:text-[#9B2C2C] cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Desktop table */}
                    <div className="hidden overflow-x-auto border border-[#E6E0D8] bg-[#FFFFFF] md:block">
                      <table className="w-full text-left text-sm">
                        <thead className="border-b border-[#E6E0D8] bg-[#FAF9F7] text-xs font-medium text-[#65564D]">
                          <tr>
                            <th className="px-4 py-3">Item</th>
                            <th className="px-4 py-3">Course</th>
                            <th className="px-4 py-3 text-right">Price</th>
                            <th className="px-4 py-3">Status</th>
                            <th className="px-4 py-3 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E6E0D8]">
                          {initialState.ramadanItems.map((item) => (
                            <tr key={item.id} className="hover:bg-[#FAF9F7]/70">
                              <td className="px-4 py-3">
                                <p className="font-medium text-[#241711]">{item.name}</p>
                                {item.description && (
                                  <p className="text-xs text-[#65564D]">{item.description}</p>
                                )}
                              </td>
                              <td className="px-4 py-3 text-xs text-[#65564D]">{item.course}</td>
                              <td className="font-data px-4 py-3 text-right text-[#241711]">{formatRp(item.priceK)}</td>
                              <td className="px-4 py-3">
                                <button
                                  type="button"
                                  onClick={() => handleToggleRamadanItemAvailable(item)}
                                  className={`text-xs font-medium cursor-pointer ${
                                    item.available ? 'text-[#4B6443]' : 'text-[#65564D]'
                                  }`}
                                >
                                  {item.available ? 'Available' : 'Hidden'}
                                </button>
                              </td>
                              <td className="px-4 py-3 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => setEditingRamadanItem({ ...item })}
                                    aria-label={`Edit ${item.name}`}
                                    className="inline-flex h-8 w-8 items-center justify-center rounded border border-[#E6E0D8] text-[#241711] hover:bg-[#F3EFE9] cursor-pointer"
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteRamadanItem(item)}
                                    aria-label={`Delete ${item.name}`}
                                    className="inline-flex h-8 w-8 items-center justify-center rounded border border-[#E6E0D8] text-[#65564D] hover:border-[#9B2C2C] hover:text-[#9B2C2C] cursor-pointer"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </section>
            </div>
          )}

          {/* ── SETTINGS TAB ─────────────────────────────────────────── */}
          {tab === 'settings' && (
            <div className="space-y-8">
              <div>
                <h2 className="font-display text-3xl font-semibold text-[#241711]">Cafe Details &amp; Security</h2>
                <p className="mt-1 text-sm text-[#65564D]">
                  Leave optional fields blank if you do not want them displayed publicly. Only verified information is shown to customers.
                </p>
              </div>

              <form onSubmit={handleSaveSettings} className="space-y-5 border border-[#E6E0D8] bg-[#FFFFFF] p-4 sm:p-6">
                <div className="flex flex-col gap-3 border-b border-[#E6E0D8] pb-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#241711]">Accepting Customer Orders</p>
                    <p className="text-xs text-[#65564D]">Pause ordering during closing hours or peak kitchen rush.</p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settingsDraft.orderingOpen}
                    onClick={() => setSettingsDraft({ ...settingsDraft, orderingOpen: !settingsDraft.orderingOpen })}
                    className={`h-10 shrink-0 self-start rounded-md px-4 text-xs font-medium cursor-pointer sm:h-9 sm:self-auto ${
                      settingsDraft.orderingOpen
                        ? 'bg-[#4B6443] text-[#FAF9F7]'
                        : 'border border-[#D4CBC0] bg-[#FAF9F7] text-[#65564D]'
                    }`}
                  >
                    {settingsDraft.orderingOpen ? 'Open' : 'Paused'}
                  </button>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="cfg-name" className="block text-xs font-medium text-[#241711]">Cafe Name</label>
                    <input
                      id="cfg-name"
                      type="text"
                      required
                      value={settingsDraft.name}
                      onChange={(e) => setSettingsDraft({ ...settingsDraft, name: e.target.value })}
                      className="mt-1.5 h-10 w-full rounded-md border border-[#D4CBC0] bg-[#FAF9F7] px-3 text-sm focus:border-[#4B6443] focus:bg-[#FFFFFF] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="cfg-tagline" className="block text-xs font-medium text-[#241711]">Tagline</label>
                    <input
                      id="cfg-tagline"
                      type="text"
                      value={settingsDraft.tagline}
                      onChange={(e) => setSettingsDraft({ ...settingsDraft, tagline: e.target.value })}
                      className="mt-1.5 h-10 w-full rounded-md border border-[#D4CBC0] bg-[#FAF9F7] px-3 text-sm focus:border-[#4B6443] focus:bg-[#FFFFFF] focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="cfg-address" className="block text-xs font-medium text-[#241711]">Street Address</label>
                    <input
                      id="cfg-address"
                      type="text"
                      value={settingsDraft.address}
                      onChange={(e) => setSettingsDraft({ ...settingsDraft, address: e.target.value })}
                      className="mt-1.5 h-10 w-full rounded-md border border-[#D4CBC0] bg-[#FAF9F7] px-3 text-sm focus:border-[#4B6443] focus:bg-[#FFFFFF] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="cfg-hours" className="block text-xs font-medium text-[#241711]">Opening Hours (optional)</label>
                    <input
                      id="cfg-hours"
                      type="text"
                      value={settingsDraft.openingHours}
                      onChange={(e) => setSettingsDraft({ ...settingsDraft, openingHours: e.target.value })}
                      placeholder="Add verified opening hours"
                      className="mt-1.5 h-10 w-full rounded-md border border-[#D4CBC0] bg-[#FAF9F7] px-3 text-sm focus:border-[#4B6443] focus:bg-[#FFFFFF] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="cfg-phone" className="block text-xs font-medium text-[#241711]">Phone / WhatsApp (optional)</label>
                    <input
                      id="cfg-phone"
                      type="text"
                      value={settingsDraft.phone}
                      onChange={(e) => setSettingsDraft({ ...settingsDraft, phone: e.target.value })}
                      placeholder="Add verified phone number"
                      className="mt-1.5 h-10 w-full rounded-md border border-[#D4CBC0] bg-[#FAF9F7] px-3 text-sm focus:border-[#4B6443] focus:bg-[#FFFFFF] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="cfg-instagram" className="block text-xs font-medium text-[#241711]">Instagram Handle (optional)</label>
                    <input
                      id="cfg-instagram"
                      type="text"
                      value={settingsDraft.instagram}
                      onChange={(e) => setSettingsDraft({ ...settingsDraft, instagram: e.target.value })}
                      placeholder="@username"
                      className="mt-1.5 h-10 w-full rounded-md border border-[#D4CBC0] bg-[#FAF9F7] px-3 text-sm focus:border-[#4B6443] focus:bg-[#FFFFFF] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="cfg-email" className="block text-xs font-medium text-[#241711]">Email (optional)</label>
                    <input
                      id="cfg-email"
                      type="email"
                      value={settingsDraft.email}
                      onChange={(e) => setSettingsDraft({ ...settingsDraft, email: e.target.value })}
                      placeholder="Add contact email"
                      className="mt-1.5 h-10 w-full rounded-md border border-[#D4CBC0] bg-[#FAF9F7] px-3 text-sm focus:border-[#4B6443] focus:bg-[#FFFFFF] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    type="submit"
                    disabled={savingSettings}
                    className="inline-flex h-10 w-full items-center justify-center rounded-md bg-[#241711] px-5 text-sm font-medium text-[#FAF9F7] hover:bg-[#4A2511] disabled:opacity-50 sm:w-auto cursor-pointer"
                  >
                    {savingSettings ? 'Saving...' : 'Save Business Details'}
                  </button>
                </div>
              </form>

              {/* Change Password */}
              <form onSubmit={handleChangePassword} className="space-y-4 border border-[#E6E0D8] bg-[#FFFFFF] p-4 sm:p-6">
                <h3 className="text-base font-semibold text-[#241711]">Change Admin Password</h3>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="pw-curr" className="block text-xs font-medium text-[#241711]">Current Password</label>
                    <input
                      id="pw-curr"
                      type="password"
                      required
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      className="mt-1.5 h-10 w-full rounded-md border border-[#D4CBC0] bg-[#FAF9F7] px-3 text-sm focus:border-[#4B6443] focus:bg-[#FFFFFF] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="pw-new" className="block text-xs font-medium text-[#241711]">New Password</label>
                    <input
                      id="pw-new"
                      type="password"
                      required
                      minLength={6}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="mt-1.5 h-10 w-full rounded-md border border-[#D4CBC0] bg-[#FAF9F7] px-3 text-sm focus:border-[#4B6443] focus:bg-[#FFFFFF] focus:outline-none"
                    />
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingPassword}
                    className="inline-flex h-10 w-full items-center justify-center rounded-md border border-[#241711] px-5 text-sm font-medium text-[#241711] hover:bg-[#241711] hover:text-[#FAF9F7] disabled:opacity-50 sm:w-auto cursor-pointer"
                  >
                    {savingPassword ? 'Updating...' : 'Update Password'}
                  </button>
                </div>
              </form>
            </div>
          )}
        </main>
      </div>

      {/* ── Regular Menu Item Editor Modal ───────────────────────────── */}
      {editingMenuItem && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#241711]/55 p-0 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setEditingMenuItem(null)}
        >
          <form
            onSubmit={handleSaveMenuItem}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl bg-[#FAF9F7] shadow-2xl sm:max-h-[90vh] sm:rounded-lg"
          >
            <div className="flex items-center justify-between gap-3 border-b border-[#E6E0D8] px-4 py-3.5 sm:px-6 sm:py-4">
              <h3 className="min-w-0 truncate font-display text-2xl font-semibold text-[#241711]">
                {editingMenuItem.id ? 'Edit Menu Item' : 'Add Menu Item'}
              </h3>
              <button
                type="button"
                onClick={() => setEditingMenuItem(null)}
                aria-label="Close modal"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded border border-[#D4CBC0] sm:h-8 sm:w-8 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
              <div>
                <label className="block text-xs font-medium text-[#241711]">Name</label>
                <input
                  type="text"
                  required
                  value={editingMenuItem.name || ''}
                  onChange={(e) => setEditingMenuItem({ ...editingMenuItem, name: e.target.value })}
                  className="mt-1 h-10 w-full rounded-md border border-[#D4CBC0] bg-[#FFFFFF] px-3 text-sm focus:border-[#4B6443] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-[#241711]">Category</label>
                  <select
                    value={editingMenuItem.category || 'espressobased'}
                    onChange={(e) =>
                      setEditingMenuItem({ ...editingMenuItem, category: e.target.value as MenuCategoryId })
                    }
                    className="mt-1 h-10 w-full rounded-md border border-[#D4CBC0] bg-[#FFFFFF] px-3 text-sm focus:border-[#4B6443] focus:outline-none"
                  >
                    {initialState.categories.map((c) => (
                      <option key={c.id} value={c.id}>{c.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#241711]">Price (thousands IDR, e.g. 25 = 25K)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    required
                    value={editingMenuItem.priceK ?? ''}
                    onChange={(e) => setEditingMenuItem({ ...editingMenuItem, priceK: Number(e.target.value) })}
                    className="font-data mt-1 h-10 w-full rounded-md border border-[#D4CBC0] bg-[#FFFFFF] px-3 text-sm focus:border-[#4B6443] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#241711]">Description / Tasting Notes (optional)</label>
                <input
                  type="text"
                  value={editingMenuItem.description || ''}
                  onChange={(e) => setEditingMenuItem({ ...editingMenuItem, description: e.target.value })}
                  className="mt-1 h-10 w-full rounded-md border border-[#D4CBC0] bg-[#FFFFFF] px-3 text-sm focus:border-[#4B6443] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#241711]">Ingredients (optional)</label>
                <input
                  type="text"
                  value={editingMenuItem.ingredients || ''}
                  onChange={(e) => setEditingMenuItem({ ...editingMenuItem, ingredients: e.target.value })}
                  className="mt-1 h-10 w-full rounded-md border border-[#D4CBC0] bg-[#FFFFFF] px-3 text-sm focus:border-[#4B6443] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#241711]">Variants (comma-separated, optional)</label>
                <input
                  type="text"
                  value={menuVariantsText}
                  onChange={(e) => setMenuVariantsText(e.target.value)}
                  placeholder="Sambal Matah, Sambal Merah, Sambal Ijo"
                  className="mt-1 h-10 w-full rounded-md border border-[#D4CBC0] bg-[#FFFFFF] px-3 text-sm focus:border-[#4B6443] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#241711]">Image URL (optional)</label>
                <input
                  type="text"
                  value={editingMenuItem.image || ''}
                  onChange={(e) => setEditingMenuItem({ ...editingMenuItem, image: e.target.value })}
                  placeholder="/assets/aistudio/... or https://..."
                  className="mt-1 h-10 w-full rounded-md border border-[#D4CBC0] bg-[#FFFFFF] px-3 text-sm focus:border-[#4B6443] focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap gap-5 pt-1 text-sm">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(editingMenuItem.available)}
                    onChange={(e) => setEditingMenuItem({ ...editingMenuItem, available: e.target.checked })}
                    className="h-4 w-4 accent-[#4B6443]"
                  />
                  <span>Available</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(editingMenuItem.allowAddons)}
                    onChange={(e) => setEditingMenuItem({ ...editingMenuItem, allowAddons: e.target.checked })}
                    className="h-4 w-4 accent-[#4B6443]"
                  />
                  <span>Allow Drink Add-ons</span>
                </label>
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-[#E6E0D8] bg-[#FFFFFF] px-4 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-4">
              <button
                type="button"
                onClick={() => setEditingMenuItem(null)}
                className="h-10 rounded-md border border-[#D4CBC0] px-4 text-sm font-medium text-[#241711] hover:bg-[#F3EFE9] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingMenuItem}
                className="h-10 flex-1 rounded-md bg-[#241711] px-5 text-sm font-medium text-[#FAF9F7] hover:bg-[#4A2511] disabled:opacity-50 sm:flex-none cursor-pointer"
              >
                {savingMenuItem ? 'Saving...' : 'Save Item'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ── Ramadan Item Editor Modal ────────────────────────────────── */}
      {editingRamadanItem && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#241711]/55 p-0 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setEditingRamadanItem(null)}
        >
          <form
            onSubmit={handleSaveRamadanItem}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl bg-[#FAF9F7] shadow-2xl sm:max-h-[90vh] sm:rounded-lg"
          >
            <div className="flex items-center justify-between gap-3 border-b border-[#E6E0D8] px-4 py-3.5 sm:px-6 sm:py-4">
              <h3 className="min-w-0 truncate font-display text-2xl font-semibold text-[#241711]">
                {editingRamadanItem.id ? 'Edit Ramadan Item' : 'Add Ramadan Item'}
              </h3>
              <button
                type="button"
                onClick={() => setEditingRamadanItem(null)}
                aria-label="Close modal"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded border border-[#D4CBC0] sm:h-8 sm:w-8 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
              <div>
                <label className="block text-xs font-medium text-[#241711]">Item Name</label>
                <input
                  type="text"
                  required
                  value={editingRamadanItem.name || ''}
                  onChange={(e) => setEditingRamadanItem({ ...editingRamadanItem, name: e.target.value })}
                  className="mt-1 h-10 w-full rounded-md border border-[#D4CBC0] bg-[#FFFFFF] px-3 text-sm focus:border-[#4B6443] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-[#241711]">Course / Label</label>
                  <input
                    type="text"
                    required
                    value={editingRamadanItem.course || ''}
                    onChange={(e) => setEditingRamadanItem({ ...editingRamadanItem, course: e.target.value })}
                    placeholder="Iftar Special / Takjil / Bundle"
                    className="mt-1 h-10 w-full rounded-md border border-[#D4CBC0] bg-[#FFFFFF] px-3 text-sm focus:border-[#4B6443] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#241711]">Price (thousands IDR)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    required
                    value={editingRamadanItem.priceK ?? ''}
                    onChange={(e) => setEditingRamadanItem({ ...editingRamadanItem, priceK: Number(e.target.value) })}
                    className="font-data mt-1 h-10 w-full rounded-md border border-[#D4CBC0] bg-[#FFFFFF] px-3 text-sm focus:border-[#4B6443] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#241711]">Description (optional)</label>
                <textarea
                  rows={2}
                  value={editingRamadanItem.description || ''}
                  onChange={(e) => setEditingRamadanItem({ ...editingRamadanItem, description: e.target.value })}
                  className="mt-1 w-full rounded-md border border-[#D4CBC0] bg-[#FFFFFF] px-3 py-2 text-sm focus:border-[#4B6443] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#241711]">Image URL (optional)</label>
                <input
                  type="text"
                  value={editingRamadanItem.image || ''}
                  onChange={(e) => setEditingRamadanItem({ ...editingRamadanItem, image: e.target.value })}
                  placeholder="/assets/aistudio/... or https://..."
                  className="mt-1 h-10 w-full rounded-md border border-[#D4CBC0] bg-[#FFFFFF] px-3 text-sm focus:border-[#4B6443] focus:outline-none"
                />
              </div>

              <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(editingRamadanItem.available)}
                  onChange={(e) => setEditingRamadanItem({ ...editingRamadanItem, available: e.target.checked })}
                  className="h-4 w-4 accent-[#4B6443]"
                />
                <span>Available when Ramadan Menu is published</span>
              </label>
            </div>

            <div className="flex justify-end gap-2 border-t border-[#E6E0D8] bg-[#FFFFFF] px-4 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-4">
              <button
                type="button"
                onClick={() => setEditingRamadanItem(null)}
                className="h-10 rounded-md border border-[#D4CBC0] px-4 text-sm font-medium text-[#241711] hover:bg-[#F3EFE9] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingRamadanItem}
                className="h-10 flex-1 rounded-md bg-[#241711] px-5 text-sm font-medium text-[#FAF9F7] hover:bg-[#4A2511] disabled:opacity-50 sm:flex-none cursor-pointer"
              >
                {savingRamadanItem ? 'Saving...' : 'Save Ramadan Item'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
