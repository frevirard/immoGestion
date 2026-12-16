import { RentPeriodicity } from './models';

export const RENT_PERIODS = [
  { value: 'MONTHLY', label: 'Mensuelle', months: 1 },
  { value: 'QUARTERLY', label: 'Trimestrielle', months: 3 },
  { value: 'SEMIANNUAL', label: 'Semestrielle', months: 6 },
  { value: 'ANNUAL', label: 'Annuelle', months: 12 },
] as const;

export function monthsPerRent(periodicity?: RentPeriodicity | null): number {
  return RENT_PERIODS.find((period) => period.value === periodicity)?.months ?? 1;
}

export function localRentDate(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function rentDueDates(start: string, through: string, months: number): string[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || start >= through) {
    return [];
  }
  const [year, month, day] = start.split('-').map(Number);
  if (new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10) !== start) {
    return [];
  }

  const result: string[] = [];
  for (let offset = months; ; offset += months) {
    const lastDay = new Date(Date.UTC(year, month + offset, 0)).getUTCDate();
    const due = new Date(Date.UTC(year, month - 1 + offset, Math.min(day, lastDay))).toISOString().slice(0, 10);
    if (due > through) {
      return result;
    }
    result.push(due);
  }
}
