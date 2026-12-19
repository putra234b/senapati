export type MenuCategoryId =
  | 'espressobased'
  | 'milkbase'
  | 'tea'
  | 'speciality-tea'
  | 'matcha'
  | 'mocktail'
  | 'pitcher'
  | 'main-course'
  | 'snack'
  | 'dessert'
  | 'additional';

export interface MenuCategory {
  id: MenuCategoryId;
  label: string;
  description?: string;
  order: number;
}

export interface MenuItem {
  id: string;
  name: string;
  category: MenuCategoryId;
  /** Price in thousands of IDR (e.g., 24 means Rp 24.000) */
  priceK: number;
  description?: string;
  ingredients?: string;
  image?: string;
  variants?: string[];
  allowAddons?: boolean;
  featured?: boolean;
  available: boolean;
  /** Optional subtitle for special collabs such as "Sila Collaboration" */
  collectionNote?: string;
}

export interface RamadanItem {
  id: string;
  name: string;
  course: string;
  priceK: number;
  description?: string;
  image?: string;
  available: boolean;
  createdAt: string;
}

export interface RamadanConfig {
  enabled: boolean;
  title: string;
  subtitle: string;
  servingHours: string;
  notes: string;
  updatedAt: string;
}

export interface BusinessSettings {
  name: string;
  tagline: string;
  address: string;
  city: string;
  phone: string;
  email: string;
  openingHours: string;
  instagram: string;
  orderingOpen: boolean;
  logoUrl: string;
}

export type OrderType = 'dine-in' | 'takeaway';

export type OrderStatus = 'pending' | 'preparing' | 'ready' | 'completed' | 'cancelled';

export interface OrderItemAddon {
  id: string;
  name: string;
  priceK: number;
}

export interface OrderItem {
  menuItemId: string;
  isRamadan: boolean;
  name: string;
  unitPriceK: number;
  quantity: number;
  selectedVariant?: string;
  addons: OrderItemAddon[];
  notes?: string;
  lineTotalK: number;
}

export interface Order {
  id: string;
  orderCode: string;
  customerName: string;
  customerPhone: string;
  orderType: OrderType;
  tableNumber?: string;
  customerNotes?: string;
  items: OrderItem[];
  totalK: number;
  status: OrderStatus;
  createdAt: string;
  updatedAt: string;
}

export interface UploadedMenuAsset {
  id: string;
  title: string;
  subtitle: string;
  imageUrl: string;
}

export interface PublicCatalogResponse {
  settings: BusinessSettings;
  categories: MenuCategory[];
  menuItems: MenuItem[];
  addons: MenuItem[];
  uploadedAssets: UploadedMenuAsset[];
  ramadan: {
    enabled: boolean;
    config?: RamadanConfig;
    items?: RamadanItem[];
  };
}

export interface AdminAuthStatus {
  needsSetup: boolean;
  authenticated: boolean;
  username?: string;
}

export interface AdminStateResponse {
  settings: BusinessSettings;
  categories: MenuCategory[];
  menuItems: MenuItem[];
  ramadanConfig: RamadanConfig;
  ramadanItems: RamadanItem[];
  orders: Order[];
  uploadedAssets: UploadedMenuAsset[];
}
