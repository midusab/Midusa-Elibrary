/**
 * Currency formatter for Kenyan Shillings (KES / KSh)
 */
export function formatPrice(amount: number | string | null | undefined): string {
  if (amount === undefined || amount === null || Number.isNaN(Number(amount))) {
    return 'KSh 0';
  }

  const num = Math.round(Number(amount));
  return `KSh ${num.toLocaleString()}`;
}
