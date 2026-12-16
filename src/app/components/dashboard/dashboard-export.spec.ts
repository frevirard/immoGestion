import { signal } from '@angular/core';
import { vi } from 'vitest';
import { buildDashboardWorkbook, downloadDashboardWorkbook } from './dashboard-export';
import type { PropertyExpense, PropertyUnit, RentHistoryPoint } from '../../models';

describe('Dashboard Excel export', () => {
  it('prépare un classeur complet en respectant le périmètre des lots visibles', () => {
    const workbook = buildDashboardWorkbook({
      visibleProperties: signal([{ id: 'b1', city: 'Lomé', district: 'Centre', rent: 30000 } as PropertyUnit]),
      visibleExpenses: signal([
        { id: 'e1', propertyId: 'b1', amount: 2700 } as PropertyExpense,
        { id: 'private', propertyId: 'other', amount: 9900 } as PropertyExpense,
      ]),
      getManagerName: () => 'Agent Test',
      getTenantForProperty: () => undefined,
      occupancyHistoryForProperty: () => [],
      paymentHistoryForProperty: () => [],
      rentHistoryForProperty: () => [{
        month: '2025-11', dueDate: '2025-11-13', expectedAmount: 30000,
        paidAmount: 15000, deductionAmount: 2000, remainingAmount: 13000,
      } as RentHistoryPoint],
    }, '2026-12-13', () => 'Réparation');

    expect(workbook.map((item) => item.sheet)).toEqual([
      'Synthèse', 'Lots', 'Villes et sites', 'Agents', 'Échéances', 'Encaissements', 'Dépenses',
    ]);
    expect(workbook[4].data[1][11]).toMatchObject({ value: 13000, type: Number });
    expect(workbook[6].data).toHaveLength(2);
  });

  it('déclenche le téléchargement d’un classeur volumineux sans Web Worker', async () => {
    const createObjectURL = vi.fn((_blob: Blob) => 'blob:excel-test');
    const revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      expect(this.download).toBe('tableau-de-bord-immogestion-2026-12-13.xlsx');
    });
    vi.stubGlobal('URL', Object.assign(class extends URL {}, { createObjectURL, revokeObjectURL }));
    vi.stubGlobal('Worker', undefined);
    vi.useFakeTimers();

    try {
      await downloadDashboardWorkbook({
        visibleProperties: signal(Array.from({ length: 60 }, (_, index) => ({
          id: 'lot-' + index, rent: '30000', charges: 250, deposit: 150000,
        } as unknown as PropertyUnit))),
        visibleExpenses: signal([]),
        getManagerName: () => 'Agent Test',
        getTenantForProperty: () => undefined,
        occupancyHistoryForProperty: () => [],
        paymentHistoryForProperty: () => [],
        rentHistoryForProperty: () => Array.from({ length: 30 }, () => ({
          month: '2026-01', dueDate: '2026-01-13', expectedAmount: 30000,
          paidAmount: 15000, deductionAmount: 0, remainingAmount: 15000,
        } as RentHistoryPoint)),
      }, '2026-12-13', () => '');

      expect(click).toHaveBeenCalledOnce();
      const [[file]] = createObjectURL.mock.calls;
      expect(file.type).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      expect(file.size).toBeGreaterThan(0);
    } finally {
      vi.runAllTimers();
      vi.useRealTimers();
      vi.unstubAllGlobals();
      click.mockRestore();
    }
  });
});
