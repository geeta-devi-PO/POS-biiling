export function formatMoney(value: number): string {
  return value.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

  export function getBillSeriesPrefix(
    date: Date = new Date(),
    seriesChar = 'B'
  ): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const cleanChar = seriesChar.trim().replace(/[^a-zA-Z0-9]/g, '').slice(0, 1).toUpperCase() || 'B';
    return `${year}${month}-${cleanChar}-`;
  }

  export function generateBillNumber(
    existingCount: number,
    date: Date = new Date(),
    seriesChar = 'B'
  ): string {
    return `${getBillSeriesPrefix(date, seriesChar)}${String(existingCount + 1).padStart(4, '0')}`;
  }
