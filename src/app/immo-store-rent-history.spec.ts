import { TestBed } from '@angular/core/testing';
import { AuthSessionService } from './auth-session.service';
import { ImmoApiService } from './immo-api.service';
import { ImmoStore } from './immo-store';
import { PropertyUnit } from './models';

describe('ImmoStore rent history', () => {
  it('conserve un encaissement antérieur à la date d’entrée sans créer de dette', () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthSessionService, useValue: { restoreSession: async () => null } },
        { provide: ImmoApiService, useValue: {} },
      ],
    });
    const store = TestBed.inject(ImmoStore);
    store.state.update((state) => ({
      ...state,
      properties: [{ id: 'b1', tenantId: 't1', rent: 30000 } as PropertyUnit],
      occupancies: [{
        id: 'o1', propertyId: 'b1', tenantId: 't1', tenantName: 'Locataire',
        startedAt: '2026-01-25', createdAt: '2026-12-13', rentPeriodicity: 'MONTHLY',
      }],
      payments: [{
        id: 'p1', propertyId: 'b1', tenantId: 't1', month: '2025-05',
        expectedAmount: 30000, paidAmount: 30000, deductionAmount: 0, status: 'PAID',
        paidAt: '', createdAt: '2026-12-13', updatedAt: '2026-12-13',
      }],
    }));

    expect(store.rentHistoryForProperty('b1', '2025-12')).toMatchObject([
      { month: '2025-05', expectedAmount: 0, paidAmount: 30000, remainingAmount: 0 },
    ]);
  });
});
