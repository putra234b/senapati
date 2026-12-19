import { useEffect, useState, type FormEvent } from 'react';
import { Check, Minus, Plus, Search, Trash2, X } from 'lucide-react';
import type { Order, OrderType } from '../../shared/types.ts';
import { api, type TrackedOrder } from '../lib/api.ts';
import { formatOrderStatus, formatRp, formatTimestamp, statusTextColor } from '../lib/format.ts';

export interface CartEntry {
  key: string;
  menuItemId: string;
  isRamadan: boolean;
  name: string;
  unitPriceK: number;
  quantity: number;
  selectedVariant?: string;
  addons: Array<{ id: string; name: string; priceK: number }>;
  notes?: string;
  image?: string;
}

interface CartDrawerProps {
  open: boolean;
  items: CartEntry[];
  orderingOpen: boolean;
  onClose: () => void;
  onUpdateQty: (key: string, delta: number) => void;
  onRemove: (key: string) => void;
  onClearCart: () => void;
  onOrderCreated: (order: Order) => void;
}

export function CartDrawer({
  open,
  items,
  orderingOpen,
  onClose,
  onUpdateQty,
  onRemove,
  onClearCart,
  onOrderCreated,
}: CartDrawerProps) {
  const [tab, setTab] = useState<'bag' | 'track'>('bag');
  const [orderType, setOrderType] = useState<OrderType>('dine-in');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [tableNumber, setTableNumber] = useState('');
  const [customerNotes, setCustomerNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState<Order | null>(null);

  const [lookupCode, setLookupCode] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState('');
  const [trackedOrder, setTrackedOrder] = useState<TrackedOrder | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const subtotalK = items.reduce((sum, entry) => {
    const addonsSum = entry.addons.reduce((a, x) => a + x.priceK, 0);
    return sum + (entry.unitPriceK + addonsSum) * entry.quantity;
  }, 0);

  const handleCheckout = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!customerName.trim()) {
      setError('Please enter your name.');
      return;
    }
    if (orderType === 'dine-in' && !tableNumber.trim()) {
      setError('Please enter your table number.');
      return;
    }

    setSubmitting(true);
    try {
      const order = await api.submitOrder({
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        orderType,
        tableNumber: orderType === 'dine-in' ? tableNumber.trim() : undefined,
        customerNotes: customerNotes.trim() || undefined,
        items: items.map((entry) => ({
          menuItemId: entry.menuItemId,
          isRamadan: entry.isRamadan,
          quantity: entry.quantity,
          selectedVariant: entry.selectedVariant,
          addonIds: entry.addons.map((a) => a.id),
          notes: entry.notes,
        })),
      });
      setReceipt(order);
      setLookupCode(order.orderCode);
      onOrderCreated(order);
      onClearCart();
      setCustomerNotes('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to place your order. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLookup = async (e: FormEvent) => {
    e.preventDefault();
    if (!lookupCode.trim()) return;
    setLookupLoading(true);
    setLookupError('');
    setTrackedOrder(null);
    try {
      const data = await api.lookupOrder(lookupCode.trim());
      setTrackedOrder(data);
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : 'Order not found.');
    } finally {
      setLookupLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#241711]/50"
      role="dialog"
      aria-modal="true"
      aria-label="Order bag"
      onClick={onClose}
    >
      <div
        className="flex h-[100dvh] w-full max-w-full flex-col bg-[#FAF9F7] shadow-2xl sm:max-w-md"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top bar */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[#E6E0D8] px-4 py-3.5 sm:px-6 sm:py-4">
          <h2 className="font-display text-2xl font-semibold text-[#241711]">Your Order</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close order drawer"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[#E6E0D8] text-[#241711] hover:bg-[#F3EFE9] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Segmented tabs */}
        <div className="shrink-0 border-b border-[#E6E0D8] px-4 py-3 sm:px-6">
          <div className="grid grid-cols-2 gap-1 rounded-md bg-[#F3EFE9] p-1">
            <button
              type="button"
              onClick={() => setTab('bag')}
              className={`h-10 rounded text-xs font-medium transition-colors cursor-pointer whitespace-nowrap sm:h-9 ${
                tab === 'bag' ? 'bg-[#FFFFFF] text-[#241711] shadow-xs' : 'text-[#65564D] hover:text-[#241711]'
              }`}
            >
              Order Bag ({items.reduce((s, i) => s + i.quantity, 0)})
            </button>
            <button
              type="button"
              onClick={() => setTab('track')}
              className={`h-10 rounded text-xs font-medium transition-colors cursor-pointer whitespace-nowrap sm:h-9 ${
                tab === 'track' ? 'bg-[#FFFFFF] text-[#241711] shadow-xs' : 'text-[#65564D] hover:text-[#241711]'
              }`}
            >
              Track Order
            </button>
          </div>
        </div>

        {tab === 'track' ? (
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6 sm:py-6">
            <p className="text-sm text-[#65564D]">
              Enter your order code (for example <span className="font-data text-[#241711]">SNP-1001</span>) to check live kitchen status.
            </p>
            <form onSubmit={handleLookup} className="mt-4 flex gap-2">
              <input
                type="text"
                value={lookupCode}
                onChange={(e) => setLookupCode(e.target.value)}
                placeholder="SNP-1001"
                className="font-data h-11 min-w-0 flex-1 rounded-md border border-[#D4CBC0] bg-[#FFFFFF] px-3 text-sm uppercase text-[#241711] placeholder:normal-case placeholder:text-[#65564D]/60 focus:border-[#4B6443] focus:outline-none focus:ring-1 focus:ring-[#4B6443]"
              />
              <button
                type="submit"
                disabled={lookupLoading}
                className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-md bg-[#241711] px-4 text-sm font-medium text-[#FAF9F7] hover:bg-[#4A2511] disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <Search className="h-4 w-4" />
                <span>{lookupLoading ? 'Checking' : 'Check'}</span>
              </button>
            </form>

            {lookupError && (
              <p className="mt-4 text-sm text-[#9B2C2C]">{lookupError}</p>
            )}

            {trackedOrder && (
              <div className="mt-6 border border-[#E6E0D8] bg-[#FFFFFF] p-4 sm:p-5">
                <div className="flex items-start justify-between gap-3 border-b border-[#E6E0D8] pb-4">
                  <div className="min-w-0">
                    <p className="font-data text-sm font-medium text-[#241711]">{trackedOrder.orderCode}</p>
                    <p className="mt-0.5 break-words text-xs text-[#65564D]">
                      {trackedOrder.customerName} · {trackedOrder.orderType === 'dine-in' ? `Table ${trackedOrder.tableNumber}` : 'Takeaway'}
                    </p>
                  </div>
                  <span className={`shrink-0 text-sm font-semibold ${statusTextColor(trackedOrder.status)}`}>
                    {formatOrderStatus(trackedOrder.status)}
                  </span>
                </div>

                <ul className="mt-4 space-y-2.5 text-sm">
                  {trackedOrder.items.map((line, idx) => (
                    <li key={`${line.menuItemId}-${idx}`} className="flex justify-between gap-3">
                      <div className="min-w-0">
                        <span className="break-words font-medium text-[#241711]">
                          {line.quantity}× {line.name}
                        </span>
                        {line.selectedVariant && (
                          <span className="block break-words text-xs text-[#65564D]">{line.selectedVariant}</span>
                        )}
                        {line.addons.length > 0 && (
                          <span className="block break-words text-xs text-[#65564D]">
                            + {line.addons.map((a) => a.name).join(', ')}
                          </span>
                        )}
                      </div>
                      <span className="font-data shrink-0 text-[#241711]">{formatRp(line.lineTotalK)}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-4 flex items-center justify-between border-t border-[#E6E0D8] pt-3 text-sm font-semibold text-[#241711]">
                  <span>Total</span>
                  <span className="font-data">{formatRp(trackedOrder.totalK)}</span>
                </div>
                <p className="mt-2 text-xs text-[#65564D]">Placed {formatTimestamp(trackedOrder.createdAt)}</p>
              </div>
            )}
          </div>
        ) : receipt && items.length === 0 ? (
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-6 sm:py-8">
            <div className="border border-[#E6E0D8] bg-[#FFFFFF] p-5 sm:p-6">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#4B6443]/15 text-[#4B6443]">
                <Check className="h-5 w-5" />
              </div>
              <h3 className="mt-4 font-display text-2xl font-semibold text-[#241711] sm:text-3xl">Order Confirmed</h3>
              <p className="mt-1 text-sm text-[#65564D]">
                Please pay at the barista counter and share your order code.
              </p>

              <div className="mt-5 flex items-baseline justify-between gap-2 border-y border-[#E6E0D8] py-3">
                <span className="text-xs text-[#65564D]">Order Code</span>
                <span className="font-data text-lg font-medium text-[#241711]">{receipt.orderCode}</span>
              </div>

              <div className="mt-4 space-y-1 text-sm text-[#65564D]">
                <p className="break-words">
                  <span className="font-medium text-[#241711]">Guest:</span> {receipt.customerName}
                </p>
                <p>
                  <span className="font-medium text-[#241711]">Service:</span>{' '}
                  {receipt.orderType === 'dine-in' ? `Dine In · Table ${receipt.tableNumber}` : 'Takeaway'}
                </p>
                <p>
                  <span className="font-medium text-[#241711]">Status:</span>{' '}
                  <span className={`font-medium ${statusTextColor(receipt.status)}`}>
                    {formatOrderStatus(receipt.status)}
                  </span>
                </p>
              </div>

              <ul className="mt-5 space-y-2 border-t border-[#E6E0D8] pt-4 text-sm">
                {receipt.items.map((line, idx) => (
                  <li key={`${line.menuItemId}-${idx}`} className="flex justify-between gap-3">
                    <span className="min-w-0 break-words text-[#241711]">
                      {line.quantity}× {line.name}
                      {line.selectedVariant ? ` (${line.selectedVariant})` : ''}
                    </span>
                    <span className="font-data shrink-0 text-[#241711]">{formatRp(line.lineTotalK)}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-4 flex justify-between border-t border-[#E6E0D8] pt-3 text-base font-semibold text-[#241711]">
                <span>Total Due</span>
                <span className="font-data">{formatRp(receipt.totalK)}</span>
              </div>

              <div className="mt-6 flex flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  onClick={() => {
                    setTab('track');
                    setTrackedOrder(receipt);
                  }}
                  className="inline-flex h-11 flex-1 items-center justify-center rounded-md border border-[#D4CBC0] text-sm font-medium text-[#241711] hover:bg-[#F3EFE9] sm:h-10 cursor-pointer"
                >
                  Track Status
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setReceipt(null);
                    onClose();
                  }}
                  className="inline-flex h-11 flex-1 items-center justify-center rounded-md bg-[#241711] text-sm font-medium text-[#FAF9F7] hover:bg-[#4A2511] sm:h-10 cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
            <p className="font-display text-2xl font-semibold text-[#241711]">Your bag is empty</p>
            <p className="mt-2 max-w-xs text-sm text-[#65564D]">
              Add espresso drinks, Sila speciality teas, matcha, or kitchen dishes from the menu to place an order.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mt-6 inline-flex h-11 items-center justify-center rounded-md bg-[#241711] px-5 text-sm font-medium text-[#FAF9F7] hover:bg-[#4A2511] sm:h-10 cursor-pointer"
            >
              Browse Menu
            </button>
          </div>
        ) : (
          <form onSubmit={handleCheckout} className="flex min-h-0 flex-1 flex-col">
            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6">
              {/* Line items */}
              <ul className="divide-y divide-[#E6E0D8]">
                {items.map((entry) => {
                  const addonsSum = entry.addons.reduce((a, x) => a + x.priceK, 0);
                  const lineTotal = (entry.unitPriceK + addonsSum) * entry.quantity;
                  return (
                    <li key={entry.key} className="py-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <p className="break-words text-sm font-medium text-[#241711]">
                            {entry.name}
                            {entry.isRamadan && (
                              <span className="ml-2 text-xs font-normal text-[#4B6443]">· Ramadan</span>
                            )}
                          </p>
                          {entry.selectedVariant && (
                            <p className="mt-0.5 break-words text-xs text-[#65564D]">{entry.selectedVariant}</p>
                          )}
                          {entry.addons.length > 0 && (
                            <p className="mt-0.5 break-words text-xs text-[#65564D]">
                              + {entry.addons.map((a) => a.name).join(', ')}
                            </p>
                          )}
                          {entry.notes && (
                            <p className="mt-0.5 break-words text-xs italic text-[#65564D]">Note: {entry.notes}</p>
                          )}
                        </div>
                        <span className="font-data shrink-0 text-sm font-medium text-[#241711]">
                          {formatRp(lineTotal)}
                        </span>
                      </div>

                      <div className="mt-3 flex items-center justify-between gap-3">
                        <div className="inline-flex h-9 items-center rounded border border-[#D4CBC0] bg-[#FFFFFF]">
                          <button
                            type="button"
                            onClick={() => onUpdateQty(entry.key, -1)}
                            aria-label={`Decrease quantity for ${entry.name}`}
                            className="inline-flex h-full w-9 items-center justify-center text-[#241711] hover:bg-[#F3EFE9] cursor-pointer"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="font-data w-8 text-center text-xs font-medium text-[#241711]">
                            {entry.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => onUpdateQty(entry.key, 1)}
                            aria-label={`Increase quantity for ${entry.name}`}
                            className="inline-flex h-full w-9 items-center justify-center text-[#241711] hover:bg-[#F3EFE9] cursor-pointer"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => onRemove(entry.key)}
                          className="inline-flex min-h-[36px] items-center gap-1 px-2 text-xs text-[#65564D] hover:text-[#9B2C2C] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Remove</span>
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>

              {/* Checkout Details */}
              <div className="mt-6 space-y-4 border-t border-[#E6E0D8] pt-5">
                <p className="text-sm font-semibold text-[#241711]">Service &amp; Guest Details</p>

                <div className="grid grid-cols-2 gap-1 rounded-md bg-[#F3EFE9] p-1">
                  <button
                    type="button"
                    onClick={() => setOrderType('dine-in')}
                    className={`h-10 rounded text-xs font-medium transition-colors cursor-pointer sm:h-9 ${
                      orderType === 'dine-in' ? 'bg-[#FFFFFF] text-[#241711] shadow-xs' : 'text-[#65564D]'
                    }`}
                  >
                    Dine In
                  </button>
                  <button
                    type="button"
                    onClick={() => setOrderType('takeaway')}
                    className={`h-10 rounded text-xs font-medium transition-colors cursor-pointer sm:h-9 ${
                      orderType === 'takeaway' ? 'bg-[#FFFFFF] text-[#241711] shadow-xs' : 'text-[#65564D]'
                    }`}
                  >
                    Takeaway
                  </button>
                </div>

                <div>
                  <label htmlFor="guest-name" className="block text-xs font-medium text-[#241711]">
                    Name <span className="text-[#9B2C2C]">*</span>
                  </label>
                  <input
                    id="guest-name"
                    type="text"
                    required
                    maxLength={80}
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Your name"
                    className="mt-1.5 h-11 w-full rounded-md border border-[#D4CBC0] bg-[#FFFFFF] px-3 text-sm text-[#241711] focus:border-[#4B6443] focus:outline-none focus:ring-1 focus:ring-[#4B6443] sm:h-10"
                  />
                </div>

                <div className={`grid gap-3 ${orderType === 'dine-in' ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'}`}>
                  {orderType === 'dine-in' && (
                    <div>
                      <label htmlFor="table-no" className="block text-xs font-medium text-[#241711]">
                        Table Number <span className="text-[#9B2C2C]">*</span>
                      </label>
                      <input
                        id="table-no"
                        type="text"
                        required
                        maxLength={20}
                        value={tableNumber}
                        onChange={(e) => setTableNumber(e.target.value)}
                        placeholder="e.g. 04"
                        className="mt-1.5 h-11 w-full rounded-md border border-[#D4CBC0] bg-[#FFFFFF] px-3 text-sm text-[#241711] focus:border-[#4B6443] focus:outline-none focus:ring-1 focus:ring-[#4B6443] sm:h-10"
                      />
                    </div>
                  )}

                  <div>
                    <label htmlFor="guest-phone" className="block text-xs font-medium text-[#241711]">
                      Phone (optional)
                    </label>
                    <input
                      id="guest-phone"
                      type="tel"
                      maxLength={30}
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="WhatsApp / phone"
                      className="mt-1.5 h-11 w-full rounded-md border border-[#D4CBC0] bg-[#FFFFFF] px-3 text-sm text-[#241711] focus:border-[#4B6443] focus:outline-none focus:ring-1 focus:ring-[#4B6443] sm:h-10"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="order-notes" className="block text-xs font-medium text-[#241711]">
                    Order Notes (optional)
                  </label>
                  <textarea
                    id="order-notes"
                    rows={2}
                    maxLength={300}
                    value={customerNotes}
                    onChange={(e) => setCustomerNotes(e.target.value)}
                    placeholder="Allergies, seating note, or pickup timing..."
                    className="mt-1.5 w-full rounded-md border border-[#D4CBC0] bg-[#FFFFFF] px-3 py-2 text-sm text-[#241711] focus:border-[#4B6443] focus:outline-none focus:ring-1 focus:ring-[#4B6443]"
                  />
                </div>

                {error && <p className="text-sm text-[#9B2C2C]">{error}</p>}
              </div>
            </div>

            {/* Sticky Submit Bar */}
            <div className="shrink-0 border-t border-[#E6E0D8] bg-[#FFFFFF] px-4 py-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-4">
              <div className="mb-3 flex items-baseline justify-between gap-3">
                <span className="text-sm text-[#65564D]">Total (Pay at Counter)</span>
                <span className="font-data shrink-0 text-lg font-semibold text-[#241711]">{formatRp(subtotalK)}</span>
              </div>
              <button
                type="submit"
                disabled={submitting || !orderingOpen}
                className="inline-flex h-11 w-full items-center justify-center rounded-md bg-[#241711] px-4 text-sm font-medium text-[#FAF9F7] transition-colors hover:bg-[#4A2511] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
              >
                {!orderingOpen
                  ? 'Ordering Currently Paused'
                  : submitting
                    ? 'Submitting Order...'
                    : `Place Order · ${formatRp(subtotalK)}`}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
