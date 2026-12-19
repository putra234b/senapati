import { useEffect, useState } from 'react';
import { Minus, Plus, X } from 'lucide-react';
import type { MenuItem, RamadanItem } from '../../shared/types.ts';
import { formatRp } from '../lib/format.ts';
import { BrandImage } from './BrandImage.tsx';

export type OrderableItem =
  | { kind: 'regular'; data: MenuItem; categoryLabel: string }
  | { kind: 'ramadan'; data: RamadanItem; categoryLabel: string };

interface ItemModalProps {
  item: OrderableItem | null;
  addons: MenuItem[];
  orderingOpen: boolean;
  onClose: () => void;
  onAddToCart: (payload: {
    menuItemId: string;
    isRamadan: boolean;
    name: string;
    unitPriceK: number;
    quantity: number;
    selectedVariant?: string;
    addons: Array<{ id: string; name: string; priceK: number }>;
    notes?: string;
    image?: string;
  }) => void;
}

export function ItemModal({ item, addons, orderingOpen, onClose, onAddToCart }: ItemModalProps) {
  const [quantity, setQuantity] = useState(1);
  const [selectedVariant, setSelectedVariant] = useState<string>('');
  const [selectedAddonIds, setSelectedAddonIds] = useState<string[]>([]);
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!item) return;
    setQuantity(1);
    setNotes('');
    setSelectedAddonIds([]);
    if (item.kind === 'regular' && item.data.variants?.length) {
      setSelectedVariant(item.data.variants[0]);
    } else {
      setSelectedVariant('');
    }
  }, [item]);

  useEffect(() => {
    if (!item) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [item, onClose]);

  if (!item) return null;

  const isRegular = item.kind === 'regular';
  const name = item.data.name;
  const basePriceK = item.data.priceK;
  const image = item.data.image;
  const description = item.data.description;
  const ingredients = isRegular ? item.data.ingredients : undefined;
  const variants = isRegular ? item.data.variants : undefined;
  const showAddons = isRegular && Boolean(item.data.allowAddons) && addons.length > 0;

  const chosenAddons = addons.filter((a) => selectedAddonIds.includes(a.id));
  const addonsTotalK = chosenAddons.reduce((sum, a) => sum + a.priceK, 0);
  const lineTotalK = (basePriceK + addonsTotalK) * quantity;

  const toggleAddon = (id: string) => {
    setSelectedAddonIds((prev) =>
      prev.includes(id) ? prev.filter((itemId) => itemId !== id) : [...prev, id]
    );
  };

  const handleConfirm = () => {
    onAddToCart({
      menuItemId: item.data.id,
      isRamadan: !isRegular,
      name,
      unitPriceK: basePriceK,
      quantity,
      selectedVariant: selectedVariant || undefined,
      addons: chosenAddons.map((a) => ({ id: a.id, name: a.name, priceK: a.priceK })),
      notes: notes.trim() || undefined,
      image,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#241711]/55 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="item-modal-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92dvh] w-full max-w-full flex-col overflow-hidden rounded-t-2xl bg-[#FAF9F7] shadow-2xl sm:max-h-[90vh] sm:max-w-lg sm:rounded-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header image or clean title strip */}
        {image ? (
          <div className="relative aspect-[16/10] w-full shrink-0 bg-[#F3EFE9]">
            <BrandImage src={image} alt={name} fallbackLabel={name} className="h-full w-full object-cover" />
            <button
              type="button"
              onClick={onClose}
              aria-label="Close item details"
              className="absolute right-3 top-3 inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#FAF9F7]/95 text-[#241711] shadow-sm transition-colors hover:bg-[#FFFFFF] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[#E6E0D8] px-4 py-4 sm:px-6 sm:py-5">
            <div className="min-w-0">
              <p className="text-xs font-medium text-[#65564D]">{item.categoryLabel}</p>
              <h2 id="item-modal-title" className="mt-1 break-words font-display text-2xl font-semibold text-[#241711] sm:text-3xl">
                {name}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close item details"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[#E6E0D8] text-[#241711] hover:bg-[#F3EFE9] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
          {image && (
            <div className="mb-3 sm:mb-4">
              <p className="text-xs font-medium text-[#65564D]">{item.categoryLabel}</p>
              <h2 id="item-modal-title" className="mt-1 break-words font-display text-2xl font-semibold text-[#241711] sm:text-3xl">
                {name}
              </h2>
            </div>
          )}

          <p className="font-data text-lg font-medium text-[#241711]">{formatRp(basePriceK)}</p>

          {description && <p className="mt-2 break-words text-sm leading-relaxed text-[#65564D]">{description}</p>}
          {ingredients && (
            <p className="mt-2 break-words text-xs leading-relaxed text-[#65564D]">
              <span className="font-medium text-[#241711]">Ingredients:</span> {ingredients}
            </p>
          )}

          {/* Variants */}
          {variants && variants.length > 0 && (
            <div className="mt-5 border-t border-[#E6E0D8] pt-4 sm:mt-6 sm:pt-5">
              <p className="text-sm font-medium text-[#241711]">Select variant</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {variants.map((variant) => {
                  const active = selectedVariant === variant;
                  return (
                    <button
                      key={variant}
                      type="button"
                      onClick={() => setSelectedVariant(variant)}
                      className={`min-h-[42px] rounded-md border px-3.5 py-2 text-sm font-medium transition-colors cursor-pointer ${
                        active
                          ? 'border-[#241711] bg-[#241711] text-[#FAF9F7]'
                          : 'border-[#D4CBC0] bg-[#FFFFFF] text-[#241711] hover:border-[#241711]'
                      }`}
                    >
                      {variant}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Authentic Add-ons (Oatside Milk, Extra Ice Cream) */}
          {showAddons && (
            <div className="mt-5 border-t border-[#E6E0D8] pt-4 sm:mt-6 sm:pt-5">
              <p className="text-sm font-medium text-[#241711]">Optional add-ons</p>
              <div className="mt-2 divide-y divide-[#E6E0D8]/70">
                {addons.map((addon) => {
                  const checked = selectedAddonIds.includes(addon.id);
                  return (
                    <label
                      key={addon.id}
                      className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 py-2.5"
                    >
                      <span className="flex min-w-0 items-center gap-3 text-sm text-[#241711]">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleAddon(addon.id)}
                          className="h-4 w-4 shrink-0 rounded border-[#D4CBC0] accent-[#4B6443]"
                        />
                        <span className="break-words">{addon.name}</span>
                      </span>
                      <span className="font-data shrink-0 text-xs text-[#65564D]">+{formatRp(addon.priceK)}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {/* Notes */}
          <div className="mt-5 border-t border-[#E6E0D8] pt-4 sm:mt-6 sm:pt-5">
            <label htmlFor="item-notes" className="block text-sm font-medium text-[#241711]">
              Notes (optional)
            </label>
            <textarea
              id="item-notes"
              rows={2}
              maxLength={200}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Less sugar, served iced, extra sambal on the side..."
              className="mt-2 w-full rounded-md border border-[#D4CBC0] bg-[#FFFFFF] px-3 py-2.5 text-sm text-[#241711] placeholder:text-[#65564D]/60 focus:border-[#4B6443] focus:outline-none focus:ring-1 focus:ring-[#4B6443]"
            />
          </div>
        </div>

        {/* Footer purchase bar */}
        <div className="flex shrink-0 items-center gap-2.5 border-t border-[#E6E0D8] bg-[#FFFFFF] px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:gap-4 sm:px-6 sm:py-4">
          <div className="inline-flex h-11 shrink-0 items-center rounded-md border border-[#D4CBC0]">
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              aria-label="Decrease quantity"
              className="inline-flex h-full w-9 items-center justify-center text-[#241711] hover:bg-[#F3EFE9] sm:w-10 cursor-pointer"
            >
              <Minus className="h-4 w-4" />
            </button>
            <span className="font-data w-8 text-center text-sm font-medium text-[#241711] sm:w-10">{quantity}</span>
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.min(99, q + 1))}
              aria-label="Increase quantity"
              className="inline-flex h-full w-9 items-center justify-center text-[#241711] hover:bg-[#F3EFE9] sm:w-10 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>

          <button
            type="button"
            disabled={!orderingOpen}
            onClick={handleConfirm}
            className="inline-flex h-11 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-md bg-[#241711] px-3 text-sm font-medium text-[#FAF9F7] transition-colors hover:bg-[#4A2511] disabled:cursor-not-allowed disabled:opacity-50 sm:gap-2 sm:px-5 whitespace-nowrap cursor-pointer"
          >
            {orderingOpen ? (
              <>
                <span className="sm:hidden">Add</span>
                <span className="hidden sm:inline">Add to Order</span>
                <span className="font-data text-xs opacity-90">· {formatRp(lineTotalK)}</span>
              </>
            ) : (
              <span>Ordering Paused</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
