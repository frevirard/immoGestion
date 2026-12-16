import { RentHistoryPoint } from './models';
import { propertyReportMonths } from './property-report';

describe('propertyReportMonths', () => {
  it('inclut le mois courant, agrège les virements du même mois et conserve les mois vides', () => {
    const point = {
      month: '2026-12', expectedAmount: 45000, paidAmount: 15000, deductionAmount: 10000, remainingAmount: 20000,
    } as RentHistoryPoint;
    const historical = { ...point, expectedAmount: 0, paidAmount: 5000, deductionAmount: 0, remainingAmount: 0 };
    const months = propertyReportMonths('2026-12-13', [point, historical]);

    expect(months).toHaveLength(16);
    expect(months[0]).toMatchObject({ label: 'septembre 2025', hasActivity: false });
    expect(months.at(-1)).toMatchObject({
      label: 'décembre 2026', expected: 45000, paid: 20000, deducted: 10000, remaining: 20000,
    });
  });
});
