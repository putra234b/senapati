import { useEffect } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import type { UploadedMenuAsset } from '../../shared/types.ts';
import { BrandImage } from './BrandImage.tsx';

interface MenuGalleryModalProps {
  assets: UploadedMenuAsset[];
  activeIndex: number | null;
  onChangeIndex: (index: number | null) => void;
}

export function MenuGalleryModal({ assets, activeIndex, onChangeIndex }: MenuGalleryModalProps) {
  useEffect(() => {
    if (activeIndex === null) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onChangeIndex(null);
      if (e.key === 'ArrowRight') onChangeIndex((activeIndex + 1) % assets.length);
      if (e.key === 'ArrowLeft') onChangeIndex((activeIndex - 1 + assets.length) % assets.length);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [activeIndex, assets.length, onChangeIndex]);

  if (activeIndex === null || !assets[activeIndex]) return null;
  const asset = assets[activeIndex];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#241711]/85 p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={asset.title}
      onClick={() => onChangeIndex(null)}
    >
      <div
        className="relative flex max-h-[92dvh] w-full max-w-full flex-col overflow-hidden rounded-lg bg-[#FAF9F7] shadow-2xl sm:max-w-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#E6E0D8] px-3 py-3 sm:px-5 sm:py-3.5">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-[#241711]">{asset.title}</p>
            <p className="truncate text-xs text-[#65564D]">
              {asset.subtitle} · {activeIndex + 1} / {assets.length}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => onChangeIndex((activeIndex - 1 + assets.length) % assets.length)}
              aria-label="Previous menu sheet"
              className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-[#D4CBC0] text-[#241711] hover:bg-[#F3EFE9] cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onChangeIndex((activeIndex + 1) % assets.length)}
              aria-label="Next menu sheet"
              className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-[#D4CBC0] text-[#241711] hover:bg-[#F3EFE9] cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onChangeIndex(null)}
              aria-label="Close gallery"
              className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-[#D4CBC0] text-[#241711] hover:bg-[#F3EFE9] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto bg-[#F3EFE9] p-2 sm:p-4">
          <BrandImage
            src={asset.imageUrl}
            alt={asset.title}
            fallbackLabel={asset.title}
            className="max-h-[76dvh] w-auto max-w-full rounded object-contain shadow-sm"
          />
        </div>
      </div>
    </div>
  );
}
