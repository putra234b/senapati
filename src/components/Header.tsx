import { Menu, ShoppingBag, X } from 'lucide-react';
import { useState } from 'react';

interface HeaderProps {
  brandName: string;
  cartCount: number;
  ramadanVisible: boolean;
  onOpenCart: () => void;
  onNavigateAdmin: () => void;
  onNavigateSection: (sectionId: string) => void;
}

export function Header({
  brandName,
  cartCount,
  ramadanVisible,
  onOpenCart,
  onNavigateAdmin,
  onNavigateSection,
}: HeaderProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems: Array<{ label: string; action: () => void }> = [
    { label: 'Signatures', action: () => onNavigateSection('signatures') },
    { label: 'Tea & Matcha', action: () => onNavigateSection('collections') },
    { label: 'Menu', action: () => onNavigateSection('menu') },
    ...(ramadanVisible ? [{ label: 'Ramadan', action: () => onNavigateSection('ramadan') }] : []),
    { label: 'Visit', action: () => onNavigateSection('visit') },
    { label: 'Admin', action: onNavigateAdmin },
  ];

  const handleLinkClick = (action: () => void) => {
    setMobileOpen(false);
    action();
  };

  const shortBrand = brandName.split(' ')[0] || brandName;

  return (
    <header className="sticky top-0 z-40 w-full border-b border-[#E6E0D8] bg-[#FAF9F7]/95 backdrop-blur-sm">
      <div className="mx-auto flex h-14 max-w-[1200px] items-center justify-between gap-2 px-4 sm:h-16 sm:gap-4 sm:px-6 lg:gap-8 lg:px-8">
        {/* Zone 1: Single-line Brand wordmark */}
        <a
          href="#top"
          aria-label={brandName}
          onClick={(e) => {
            e.preventDefault();
            setMobileOpen(false);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className="font-display min-w-0 truncate text-xl font-semibold tracking-tight text-[#241711] sm:text-2xl whitespace-nowrap"
        >
          <span className="sm:hidden">{shortBrand}</span>
          <span className="hidden sm:inline">{brandName}</span>
        </a>

        {/* Zone 2: Clean single-line navigation links */}
        <nav className="hidden items-center gap-5 md:flex lg:gap-6" aria-label="Primary">
          {navItems.map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={item.action}
              className="text-sm font-medium text-[#65564D] transition-colors duration-150 hover:text-[#241711] hover:underline hover:underline-offset-4 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4B6443]"
            >
              {item.label}
            </button>
          ))}
        </nav>

        {/* Zone 3: 1 primary action + mobile menu button */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenCart}
            className="inline-flex h-10 items-center gap-1.5 rounded-md bg-[#241711] px-3 text-sm font-medium text-[#FAF9F7] transition-colors duration-150 hover:bg-[#4A2511] sm:gap-2 sm:px-4 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4B6443] focus-visible:ring-offset-2"
            aria-label={`Open order bag (${cartCount} items)`}
          >
            <ShoppingBag className="h-4 w-4 stroke-[1.75] shrink-0" />
            <span>Order</span>
            <span className="font-data text-xs opacity-90">({cartCount})</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-[#E6E0D8] text-[#241711] md:hidden shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4B6443]"
            aria-label="Toggle navigation menu"
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile navigation drawer */}
      {mobileOpen && (
        <nav
          aria-label="Mobile"
          className="border-t border-[#E6E0D8] bg-[#FAF9F7] px-4 py-2 md:hidden"
        >
          <div className="flex flex-col divide-y divide-[#E6E0D8]/70">
            {navItems.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => handleLinkClick(item.action)}
                className="flex min-h-[44px] w-full items-center justify-between text-left text-sm font-medium text-[#241711] active:bg-[#F3EFE9] cursor-pointer"
              >
                <span>{item.label}</span>
              </button>
            ))}
          </div>
        </nav>
      )}
    </header>
  );
}
