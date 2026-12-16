import { monthsPerRent, rentDueDates } from './rent-schedule';

describe('rentDueDates', () => {
  it('affiche la première échéance mensuelle au jour anniversaire', () => {
    expect(rentDueDates('2025-12-13', '2026-01-12', 1)).toEqual([]);
    expect(rentDueDates('2025-12-13', '2026-01-13', 1)).toEqual(['2026-01-13']);
  });

  it('ne produit que les échéances trimestrielles, semestrielles ou annuelles échues', () => {
    expect(rentDueDates('2025-12-13', '2026-12-12', monthsPerRent('QUARTERLY')))
      .toEqual(['2026-03-13', '2026-06-13', '2026-09-13']);
    expect(rentDueDates('2025-12-13', '2026-12-12', monthsPerRent('SEMIANNUAL')))
      .toEqual(['2026-06-13']);
    expect(rentDueDates('2025-12-13', '2026-12-13', monthsPerRent('ANNUAL')))
      .toEqual(['2026-12-13']);
  });

  it('utilise le dernier jour des mois courts et retrouve le jour d’entrée ensuite', () => {
    expect(rentDueDates('2024-01-31', '2024-03-31', 1)).toEqual(['2024-02-29', '2024-03-31']);
  });
});
