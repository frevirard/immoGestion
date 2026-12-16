import { TableView, TablePaginationComponent, TableSortHeaderComponent } from '../table-view';
import { Component, computed, input, signal } from '@angular/core';
import { PropertyExpense, PropertyUnit, RentHistoryPoint } from '../../models';

interface PropertySituation {
  property: PropertyUnit;
  expected: number;
  collected: number;
  deducted: number;
  remaining: number;
  expenses: number;
}

interface LocationGroup {
  key: string;
  name: string;
  properties: PropertySituation[];
  occupied: number;
  collected: number;
  deducted: number;
  remaining: number;
}

@Component({
  imports: [TablePaginationComponent, TableSortHeaderComponent],
  selector: 'app-location-breakdown',
  templateUrl: './location-breakdown.component.html',
  styleUrl: './location-breakdown.component.scss',
})
export class LocationBreakdownComponent {
  readonly districtTable = new TableView(() => this.district()?.properties ?? [], {
    'Lot': (row) => row.property.category,
    'Occupation actuelle': (row) => row.property.tenantId ? 'Loué' : 'Libre',
    'Attendu': (row) => row.expected,
    'Encaissé': (row) => row.collected,
    'Déduit de la caution': (row) => row.deducted,
    'Reste à percevoir': (row) => row.remaining,
    'Dépenses': (row) => row.expenses,
  });

  readonly properties = input.required<readonly PropertyUnit[]>();
  readonly rents = input.required<readonly { property: PropertyUnit; point: RentHistoryPoint }[]>();
  readonly expenses = input.required<readonly PropertyExpense[]>();

  readonly cityKey = signal<string | null>(null);
  readonly districtKey = signal<string | null>(null);
  private readonly currency = new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'XOF',
    maximumFractionDigits: 0,
  });

  private readonly situations = computed(() => {
    const situations = new Map<string, PropertySituation>();
    for (const property of this.properties()) {
      situations.set(property.id, { property, expected: 0, collected: 0, deducted: 0, remaining: 0, expenses: 0 });
    }
    for (const { property, point } of this.rents()) {
      const situation = situations.get(property.id);
      if (situation) {
        situation.expected += point.expectedAmount;
        situation.collected += point.paidAmount;
        situation.deducted += point.deductionAmount;
        situation.remaining += point.remainingAmount;
      }
    }
    for (const expense of this.expenses()) {
      const situation = situations.get(expense.propertyId);
      if (situation) {
        situation.expenses += expense.amount;
      }
    }
    return [...situations.values()];
  });

  readonly cities = computed(() => this.group(this.situations(), 'city', 'Ville non renseignée'));
  readonly city = computed(() => this.cities().find(({ key }) => key === this.cityKey()));
  readonly districts = computed(() =>
    this.group(this.city()?.properties ?? [], 'district', 'Quartier/Site non renseigné'),
  );
  readonly district = computed(() => this.districts().find(({ key }) => key === this.districtKey()));
  readonly maxRent = computed(() =>
    Math.max(1, ...this.cities().map(({ collected, deducted, remaining }) => collected + deducted + remaining)),
  );
  readonly maxProperties = computed(() => Math.max(1, ...this.districts().map(({ properties }) => properties.length)));

  showCities(): void {
    this.cityKey.set(null);
    this.districtKey.set(null);
  }

  selectCity(key: string): void {
    this.cityKey.set(key);
    this.districtKey.set(null);
  }

  selectDistrict(key: string): void {
    this.districtKey.set(key);
    this.districtTable.goTo(1);
  }

  formatMoney(amount: number): string {
    return this.currency.format(amount);
  }

  private group(
    situations: PropertySituation[],
    field: 'city' | 'district',
    fallback: string,
  ): LocationGroup[] {
    const groups = new Map<string, LocationGroup>();
    for (const situation of situations) {
      const name = situation.property[field]?.trim().replace(/\s+/g, ' ');
      const key = name?.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('fr') ?? '';
      let group = groups.get(key);
      if (!group) {
        group = { key, name: name || fallback, properties: [], occupied: 0, collected: 0, deducted: 0, remaining: 0 };
        groups.set(key, group);
      }
      group.properties.push(situation);
      group.occupied += Number(Boolean(situation.property.tenantId));
      group.collected += situation.collected;
      group.deducted += situation.deducted;
      group.remaining += situation.remaining;
    }
    return [...groups.values()].sort((first, second) =>
      Number(!first.key) - Number(!second.key) || first.name.localeCompare(second.name, 'fr'),
    );
  }
}
