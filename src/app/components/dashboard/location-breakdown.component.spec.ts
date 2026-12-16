import { TestBed } from '@angular/core/testing';
import { PropertyExpense, PropertyUnit, RentHistoryPoint } from '../../models';
import { LocationBreakdownComponent } from './location-breakdown.component';

describe('LocationBreakdownComponent', () => {
  it('agrège les villes et ouvre uniquement les lots du quartier sélectionné', () => {
    const fixture = TestBed.createComponent(LocationBreakdownComponent);
    const occupied = {
      id: 'one', city: 'Lomé', district: 'Centre', category: 'Studio', address: 'Rue des Jardins', tenantId: 'tenant',
    } as PropertyUnit;
    const available = { id: 'two', city: 'lome', district: 'Nord', category: 'Garage Seul' } as PropertyUnit;
    const otherCity = { id: 'three', city: 'Kara', district: 'Centre', category: 'Appartement' } as PropertyUnit;
    fixture.componentRef.setInput('properties', [occupied, available, otherCity]);
    fixture.componentRef.setInput('rents', [{
      property: occupied,
      point: { expectedAmount: 10000, paidAmount: 6000, deductionAmount: 1000, remainingAmount: 3000 } as RentHistoryPoint,
    }]);
    fixture.componentRef.setInput('expenses', [{ propertyId: 'one', amount: 2000 } as PropertyExpense]);
    fixture.detectChanges();

    const view = fixture.componentInstance;
    expect(view.cities().map(({ name }) => name)).toEqual(['Kara', 'Lomé']);
    expect(view.cities()[1]).toMatchObject({ occupied: 1, collected: 6000, deducted: 1000, remaining: 3000 });
    const element = fixture.nativeElement as HTMLElement;
    element.querySelectorAll<HTMLButtonElement>('.location-row')[1].click();
    fixture.detectChanges();
    expect(view.districts().map(({ name }) => name)).toEqual(['Centre', 'Nord']);
    element.querySelector<HTMLButtonElement>('.location-row')!.click();
    fixture.detectChanges();
    expect(view.district()?.properties).toHaveLength(1);
    expect(view.district()?.properties[0]).toMatchObject({ property: occupied, expected: 10000, expenses: 2000 });
    expect(element.querySelector('tbody')?.textContent).toContain('Rue des Jardins');
    expect(element.querySelector('tbody')?.textContent).not.toContain('Appartement');

  });
});
