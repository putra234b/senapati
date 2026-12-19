import { useState } from 'react';
import { Coffee } from 'lucide-react';

interface BrandImageProps {
  src?: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
  loading?: 'lazy' | 'eager';
}

export function BrandImage({ src, alt, className = '', fallbackLabel, loading = 'lazy' }: BrandImageProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex flex-col items-center justify-center bg-[#F3EFE9] text-[#65564D] ${className}`}
      >
        <Coffee className="h-6 w-6 stroke-[1.5] text-[#4B6443]/70" />
        {fallbackLabel && (
          <span className="mt-2 px-3 text-center text-xs font-medium text-[#65564D] line-clamp-2">
            {fallbackLabel}
          </span>
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading={loading}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
