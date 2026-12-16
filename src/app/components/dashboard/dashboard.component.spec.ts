import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { ImmoApiService } from '../../immo-api.service';
import { ImmoStore } from '../../immo-store';
import { DashboardComponent } from './dashboard.component';

describe('DashboardComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [{
      provide: ImmoApiService,
      useValue: { getEstates: () => of([
        { id: 'bien-a', name: 'Maison A' }, { id: 'bien-b', name: 'Maison B' },
        { id: 'bien-c', name: 'Maison sans lot' },
      ]) },
    }] });
  });

  it('combine les filtres et accepte plusieurs biens depuis la barre commune', async () => {
    const properties = [
      { id: 'one', managerId: 'agent-a', city: 'Lomé', district: 'Centre', tenantId: 'tenant-a' },
      { id: 'two', managerId: 'agent-a', city: 'Lomé', district: 'Nord', tenantId: 'tenant-b' },
      { id: 'three', managerId: 'agent-b', city: 'Kara', district: 'Centre', tenantId: 'tenant-c' },
      { id: 'four', managerId: 'agent-a', city: 'Lomé', district: 'Centre', tenantId: 'tenant-d' },
      { id: 'five', estateId: 'bien-a', managerId: 'agent-a', city: 'Lomé', district: 'Centre' },
      { id: 'six', estateId: 'bien-b', managerId: 'agent-b', city: 'Kara', district: 'Centre' },
    ];
    TestBed.configureTestingModule({
      imports: [DashboardComponent],
      providers: [{
        provide: ImmoStore,
        useValue: {
          currentUser: () => ({ role: 'ADMIN' }),
          managers: () => [{ id: 'agent-a', name: 'Agent A' }, { id: 'agent-b', name: 'Agent B' }],
          visibleProperties: () => properties,
          visibleExpenses: () => [{ propertyId: 'one', expenseDate: '2026-01-15', amount: 500 }],
          rentHistoryForProperty: (id: string) => [{
            occupancyId: id, month: '2026-01', dueDate: '2026-01-13', expectedAmount: 10000,
            paidAmount: id === 'four' ? 10000 : 4000, deductionAmount: 0,
            remainingAmount: id === 'four' ? 0 : 6000,
          }],
        },
      }],
    });

    const fixture = TestBed.createComponent(DashboardComponent);
    const dashboard = fixture.componentInstance;
    dashboard.startDate.set('2026-01-01');
    dashboard.endDate.set('2026-01-31');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const toolbar = element.querySelector<HTMLElement>('#dashboard-filters')!;
    expect(toolbar.querySelectorAll('input[type="date"]')).toHaveLength(2);
    expect(toolbar.textContent).not.toContain('Réinitialiser');
    const filterToggle = element.querySelector<HTMLButtonElement>('.filter-toggle')!;
    filterToggle.click();
    fixture.detectChanges();
    expect(filterToggle.getAttribute('aria-expanded')).toBe('true');
    expect(toolbar.classList.contains('mobile-open')).toBe(true);
    const select = (index: number, label: string) => {
      const field = element.querySelectorAll<HTMLSelectElement>('.scope-filters select')[index];
      field.value = Array.from(field.options).find((option) => option.text === label)!.value;
      field.dispatchEvent(new Event('change'));
      fixture.detectChanges();
    };
    select(0, 'Agent A');
    select(1, 'Lomé');
    expect(dashboard.siteOptions().map((site) => site.label)).toEqual(['Centre', 'Nord']);
    select(2, 'Centre');
    expect(dashboard.filteredProperties().map(({ id }) => id)).toEqual(['one', 'four']);

    element.querySelector<HTMLInputElement>('.unpaid-filter input')!.click();
    fixture.detectChanges();
    expect(dashboard.filteredProperties().map(({ id }) => id)).toEqual(['one']);
    expect(dashboard.periodStats().remainingAmount).toBe(6000);
    expect(dashboard.filteredExpenses()[0].amount).toBe(500);
    expect(dashboard.rentSummaries()).toHaveLength(1);

    element.querySelector<HTMLButtonElement>('.clear-scope')!.click();
    fixture.detectChanges();
    expect(dashboard.filteredProperties()).toHaveLength(4);
    expect(dashboard.startDate()).toBe('2026-01-01');
    expect(dashboard.endDate()).toBe('2026-01-31');
    expect(dashboard.estateFilterLabel()).toBe('Lots non rattachés');
    const [unassigned, ...estateChecks] = toolbar.querySelectorAll<HTMLInputElement>('.estate-scope-options input[type="checkbox"]');
    expect(unassigned.checked).toBe(true);
    expect(estateChecks).toHaveLength(3);
    expect(toolbar.textContent).toContain('Maison sans lot');
    estateChecks[0].click();
    fixture.detectChanges();
    expect(unassigned.checked).toBe(false);
    expect(dashboard.filteredProperties().map(({ id }) => id)).toEqual(['five']);
    estateChecks[1].click();
    fixture.detectChanges();
    expect(dashboard.filteredProperties().map(({ id }) => id)).toEqual(['five', 'six']);
    expect(dashboard.estateFilterLabel()).toBe('2 biens sélectionnés');
    select(1, 'Lomé');
    expect(dashboard.filteredProperties().map(({ id }) => id)).toEqual(['five']);
    element.querySelector<HTMLButtonElement>('.clear-scope')!.click();
    fixture.detectChanges();
    expect(dashboard.filteredProperties().map(({ id }) => id)).toEqual(['one', 'two', 'three', 'four']);
    unassigned.click();
    fixture.detectChanges();
    expect(dashboard.filteredProperties()).toHaveLength(6);
    unassigned.click();
    fixture.detectChanges();
    expect(dashboard.filteredProperties()).toHaveLength(4);
  });

  it('ouvre le détail des loyers sélectionnés dans le graphique', () => {
    TestBed.configureTestingModule({
      imports: [DashboardComponent],
      providers: [{
        provide: ImmoStore,
        useValue: {
          currentUser: () => ({ role: 'ADMIN' }),
          managers: () => [],
          visibleProperties: () => [{ id: 'one', address: 'Rue des Jardins', district: 'Centre', rent: 10000 }],
          visibleExpenses: () => [],
          rentHistoryForProperty: () => [
            {
              occupancyId: 'occ-1', month: '2026-01', dueDate: '2026-01-13', tenantName: 'Locataire A',
              expectedAmount: 10000, paidAmount: 4000, deductionAmount: 0, remainingAmount: 6000,
            },
            {
              occupancyId: 'occ-1', month: '2026-02', dueDate: '2026-02-13', tenantName: 'Locataire A',
              expectedAmount: 10000, paidAmount: 10000, deductionAmount: 0, remainingAmount: 0,
            },
          ],
        },
      }],
    });

    const fixture = TestBed.createComponent(DashboardComponent);
    const dashboard = fixture.componentInstance;
    dashboard.startDate.set('2026-01-01');
    dashboard.endDate.set('2026-02-28');
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(dashboard.activeTab()).toBe('charts');
    expect(element.querySelector('.dashboard-header h1')?.textContent).toContain('Tableau de bord');
    expect(element.querySelector('.dashboard-header small')?.textContent).toBe('- 01 janv. 2026 au 28 févr. 2026');
    expect(Array.from(element.querySelectorAll('[role="tab"]'), (tab) => tab.textContent?.trim()))
      .toEqual(['Graphiques', 'Villes et quartiers', 'Dépenses', 'Tableau']);
    expect(element.querySelector('.dashboard-overview')).toBeTruthy();
    element.querySelector<HTMLButtonElement>('.remaining-ratio')!.click();
    fixture.detectChanges();

    expect(dashboard.chartRentDetails().map(({ point }) => point.dueDate)).toEqual(['2026-01-13']);
    expect(element.querySelector('#dashboard-chart-detail tbody')?.textContent).toContain('Rue des Jardins');
    element.querySelectorAll<HTMLButtonElement>('[role="tab"]')[3].click();
    fixture.detectChanges();
    expect(element.querySelector('.dashboard-overview')).toBeNull();
    expect(element.querySelector('.export-excel')).toBeTruthy();
    expect(element.querySelector('.dashboard-header h1')?.textContent).toContain('Tableau de bord');
  });
});
