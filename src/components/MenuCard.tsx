import { Plus } from 'lucide-react';
import type { MenuItem } from '../../shared/types.ts';
import { formatRp } from '../lib/format.ts';
import { BrandImage } from './BrandImage.tsx';

interface MenuCardProps {
  item: MenuItem;
  categoryLabel: string;
  onSelect: (item: MenuItem) => void;
  onQuickAdd: (item: MenuItem) => void;
  orderingOpen: boolean;
}

export function MenuCard({ item, categoryLabel, onSelect, onQuickAdd, orderingOpen }: MenuCardProps) {
  const needsConfiguration = Boolean(item.variants?.length) || Boolean(item.allowAddons);

  return (
    <article className="group flex min-w-0 flex-col justify-between border-b border-[#E6E0D8] py-4 transition-colors duration-150 sm:px-3 sm:py-5 sm:hover:bg-[#FFFFFF]">
      <div className="flex items-start justify-between gap-3 sm:gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#65564D]">
            <span>{categoryLabel}</span>
            {item.collectionNote && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-medium text-[#4B6443]">{item.collectionNote}</span>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => onSelect(item)}
            className="mt-1 block max-w-full break-words text-left text-[15px] font-medium leading-snug text-[#241711] transition-colors hover:text-[#4B6443] sm:text-base cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4B6443]"
          >
            {item.name}
          </button>

          {item.description && (
            <p className="mt-1 break-words text-sm leading-relaxed text-[#65564D]">{item.description}</p>
          )}
          {item.ingredients && (
            <p className="mt-1 break-words text-xs leading-relaxed text-[#65564D]/90">{item.ingredients}</p>
          )}
          {item.variants && item.variants.length > 0 && (
            <p className="mt-1.5 break-words text-xs text-[#65564D]">
              Choice of: {item.variants.join(' · ')}
            </p>
          )}
        </div>

        {item.image && (
          <button
            type="button"
            onClick={() => onSelect(item)}
            className="h-[72px] w-[72px] shrink-0 overflow-hidden rounded-md bg-[#F3EFE9] sm:h-20 sm:w-20 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4B6443]"
            aria-label={`View details for ${item.name}`}
          >
            <BrandImage
              src={item.image}
              alt={item.name}
              fallbackLabel={item.name}
              className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
            />
          </button>
        )}
      </div>

      <div className="mt-3.5 flex items-center justify-between gap-3 sm:mt-4">
        <span className="font-data text-sm font-medium text-[#241711]">{formatRp(item.priceK)}</span>

        <button
          type="button"
          disabled={!orderingOpen}
          onClick={() => (needsConfiguration ? onSelect(item) : onQuickAdd(item))}
          className="inline-flex h-10 items-center gap-1.5 rounded-md border border-[#D4CBC0] bg-[#FFFFFF] px-4 text-xs font-medium text-[#241711] transition-colors duration-150 hover:border-[#241711] hover:bg-[#241711] hover:text-[#FAF9F7] disabled:cursor-not-allowed disabled:opacity-50 sm:h-9 sm:px-3.5 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4B6443]"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{needsConfiguration ? 'Customize' : 'Add'}</span>
        </button>
      </div>
    </article>
  );
}
