import type { OrderStatus } from '../../shared/types.ts';

export function formatRp(priceK: number): string {
  const value = Math.round(priceK * 1000);
  return `Rp ${value.toLocaleString('id-ID')}`;
}

export function formatK(priceK: number): string {
  if (Number.isInteger(priceK)) return `${priceK}K`;
  return `${priceK.toFixed(1)}K`;
}

export function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatOrderStatus(status: OrderStatus): string {
  switch (status) {
    case 'pending':
      return 'Pending';
    case 'preparing':
      return 'Preparing';
    case 'ready':
      return 'Ready';
    case 'completed':
      return 'Completed';
    case 'cancelled':
      return 'Cancelled';
  }
}

export function statusTextColor(status: OrderStatus): string {
  switch (status) {
    case 'pending':
      return 'text-[#9A6300]';
    case 'preparing':
      return 'text-[#1D4E89]';
    case 'ready':
      return 'text-[#2E6A3E]';
    case 'completed':
      return 'text-[#65564D]';
    case 'cancelled':
      return 'text-[#9B2C2C]';
  }
}
