import { AnimatedNumberComponent } from '../animated-number.component';
import { TableView, TablePaginationComponent, TableSortHeaderComponent } from '../table-view';
import { propertyLocation } from '../../property-location';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ImmoApiService } from '../../immo-api.service';
import { ImmoStore } from '../../immo-store';
import { Estate, ExpenseCategory, PropertyExpense, PropertyUnit, RentHistoryPoint } from '../../models';
import { LucideIconComponent } from '../lucide-icon.component';
import { LocationBreakdownComponent } from './location-breakdown.component';
import { localRentDate } from '../../rent-schedule';
import { downloadDashboardWorkbook } from './dashboard-export';

type DashboardTab = 'table' | 'charts' | 'expenses' | 'locations';

interface DashboardRentEntry {
  property: PropertyUnit;
  point: RentHistoryPoint;
}

interface DashboardAgentSummary {
  managerId: string;
  managerName: string;
  assignedCount: number;
  occupiedCount: number;
  availableCount: number;
  expectedAmount: number;
  collectedAmount: number;
  deductedFromDeposit: number;
  remainingAmount: number;
  unpaidRentCount: number;
}

interface DashboardManagerRentDetail {
  key: string;
  propertyLocationLabel: string;
  propertyCategory: string;
  tenantName: string;
  dueDate: string;
  expectedAmount: number;
  collectedAmount: number;
  deductedFromDeposit: number;
  remainingAmount: number;
  status: string;
  paidAt?: string;
  comment?: string;
}

interface DashboardManagerDetail {
  summary: DashboardAgentSummary;
  entries: DashboardManagerRentDetail[];
  unpaidEntries: DashboardManagerRentDetail[];
  collectedEntries: DashboardManagerRentDetail[];
}

interface BreakdownItem {
  key: 'collected' | 'deducted' | 'remaining';
  label: string;
  amount: number;
  percent: number;
}

interface MonthlyTrendPoint {
  month: string;
  expectedAmount: number;
  collectedAmount: number;
  deductedFromDeposit: number;
  remainingAmount: number;
}

interface ExpenseChartItem {
  key: string;
  label: string;
  amount: number;
  count: number;
}

interface FinancialRatioItem {
  key: 'collected' | 'remaining' | 'expenses';
  label: string;
  amount: number;
  percent: number;
}

type ChartSelection =
  | { kind: 'rent'; key: BreakdownItem['key']; label: string }
  | { kind: 'manager' | 'month'; key: string; label: string }
  | { kind: 'expense'; group?: 'category' | 'property' | 'manager'; key?: string; label: string };

@Component({
  selector: 'app-dashboard',
  imports: [AnimatedNumberComponent, TablePaginationComponent, TableSortHeaderComponent, LucideIconComponent, LocationBreakdownComponent],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss',
})
export class DashboardComponent implements OnInit {
  private readonly api = inject(ImmoApiService);
  readonly agentsTable = new TableView(() => this.rentSummaries(), {
    'Agent': (row) => row.managerName,
    'Lots loués': (row) => row.occupiedCount,
    'Attendu': (row) => row.expectedAmount,
    'Encaissé': (row) => row.collectedAmount,
    'Déduit caution': (row) => row.deductedFromDeposit,
    'Impayés': (row) => row.unpaidRentCount,
    'Reste': (row) => row.remainingAmount,
  });

  readonly agentDetailTable = new TableView(() => this.selectedManagerDetail()?.entries ?? [], {
    'Mois': (row) => row.dueDate,
    'Lot': (row) => row.propertyLocationLabel,
    'Locataire': (row) => row.tenantName,
    'Attendu': (row) => row.expectedAmount,
    'Encaissé': (row) => row.collectedAmount,
    'Déduit': (row) => row.deductedFromDeposit,
    'Reste': (row) => row.remainingAmount,
    'Statut': (row) => this.rentStatusLabel(row),
  });

  readonly chartExpensesTable = new TableView(() => this.chartExpenseDetails(), {
    'Date': (row) => row.expenseDate,
    'Lot': (row) => this.expensePropertyLabel(row.propertyId),
    'Catégorie': (row) => this.expenseCategoryLabel(row.category),
    'Montant': (row) => row.amount,
  });

  readonly chartRentsTable = new TableView(() => this.chartRentDetails(), {
    'Échéance': (row) => row.point.dueDate || row.point.month,
    'Lot': (row) => this.propertyLocation(row.property),
    'Locataire': (row) => row.point.tenantName,
    'Montant dû': (row) => row.point.expectedAmount,
    'Encaissé': (row) => row.point.paidAmount,
    'Caution déduite': (row) => row.point.deductionAmount,
    'Reste à percevoir': (row) => row.point.remainingAmount,
  });

  readonly store = inject(ImmoStore);

  readonly activeTab = signal<DashboardTab>('charts');
  readonly tabs = [
    { key: 'charts', label: 'Graphiques' },
    { key: 'locations', label: 'Villes et quartiers' },
    { key: 'expenses', label: 'Dépenses' },
    { key: 'table', label: 'Tableau' },
  ] as const;
  readonly startDate = signal(startOfYearDate());
  readonly endDate = signal(todayDate());
  readonly selectedManagerId = signal<string | null>(null);
  readonly areFiltersOpen = signal(false);
  readonly exporting = signal(false);
  readonly exportError = signal('');
  readonly chartSelection = signal<ChartSelection | null>(null);
  readonly propertyLocation = propertyLocation;
  readonly agentFilter = signal('');
  readonly cityFilter = signal('');
  readonly siteFilter = signal('');
  readonly unassignedEstate = 'unassigned';
  readonly estateFilter = signal<string[]>([this.unassignedEstate]);
  readonly estateOptions = signal<Pick<Estate, 'id' | 'name'>[]>([]);
  readonly estateOptionsError = signal(false);
  readonly estateFilterLabel = computed(() => {
    const ids = this.estateFilter();
    if (!ids.length) return 'Tous les lots';
    if (ids.includes(this.unassignedEstate)) return 'Lots non rattachés';
    return ids.length === 1
      ? this.estateOptions().find((estate) => estate.id === ids[0])?.name ?? '1 bien sélectionné'
      : `${ids.length} biens sélectionnés`;
  });
  readonly unpaidOnly = signal(false);
  readonly hasFilters = computed(() =>
    Boolean(this.agentFilter() || this.cityFilter() || this.siteFilter() ||
      !this.estateFilter().includes(this.unassignedEstate) || this.unpaidOnly()),
  );
  readonly agentOptions = computed(() => {
    const assigned = new Set(this.store.visibleProperties().map((property) => property.managerId));
    return this.store.managers()
      .filter((agent) => assigned.has(agent.id))
      .sort((first, second) => first.name.localeCompare(second.name, 'fr'));
  });
  private readonly agentProperties = computed(() => this.store.visibleProperties().filter(
    (property) => !this.agentFilter() || property.managerId === this.agentFilter(),
  ));
  readonly cityOptions = computed(() => this.locationOptions(this.agentProperties(), 'city', 'Ville non renseignée'));
  private readonly cityProperties = computed(() => this.agentProperties().filter(
    (property) => !this.cityFilter() || this.locationKey(property.city) === this.cityFilter(),
  ));
  readonly siteOptions = computed(() => this.locationOptions(this.cityProperties(), 'district', 'Quartier/Site non renseigné'));
  private readonly matchingProperties = computed(() => {
    const sites = this.siteFilter();
    const estates = this.estateFilter();
    return this.cityProperties().filter((property) =>
      (!sites || this.locationKey(property.district) === sites) &&
      (!estates.length || estates.includes(property.estateId || this.unassignedEstate)),
    );
  });
  readonly filteredProperties = computed(() => {
    if (!this.unpaidOnly()) return this.matchingProperties();
    const unpaidIds = new Set(this.filteredRentEntries().map(({ property }) => property.id));
    return this.matchingProperties().filter((property) => unpaidIds.has(property.id));
  });
  private readonly matchingExpenses = computed(() => {
    const propertyIds = new Set(this.filteredProperties().map((property) => property.id));
    return this.store.visibleExpenses().filter((expense) => propertyIds.has(expense.propertyId));
  });

  readonly portfolio = computed(() => {
    const properties = this.filteredProperties();
    const occupied = properties.filter((property) => Boolean(property.tenantId)).length;
    return {
      total: properties.length,
      occupied,
      available: properties.length - occupied,
      occupancyRate: this.barPercent(occupied, properties.length),
    };
  });

  async exportDashboard(): Promise<void> {
    if (this.exporting()) return;
    this.exporting.set(true);
    this.exportError.set('');
    try {
      await downloadDashboardWorkbook(this.store, localRentDate(), (category) => this.expenseCategoryLabel(category));
    } catch {
      this.exportError.set('Impossible de télécharger le fichier Excel. Réessaie dans un instant.');
    } finally {
      this.exporting.set(false);
    }
  }

  readonly filteredExpenses = computed(() => {
    const { startDate, endDate } = this.normalizedPeriodDates();
    return this.matchingExpenses()
      .filter((expense) => expense.expenseDate >= startDate && expense.expenseDate <= endDate);
  });

  readonly expenseStats = computed(() => {
    const expenses = this.filteredExpenses();
    const amount = expenses.reduce((total, expense) => total + expense.amount, 0);
    return {
      count: expenses.length,
      amount,
      average: expenses.length ? amount / expenses.length : 0,
      properties: new Set(expenses.map((expense) => expense.propertyId)).size,
    };
  });

  readonly expensesByCategory = computed(() =>
    this.groupExpenses(
      (expense) => expense.category,
      (category) => this.expenseCategoryLabel(category as ExpenseCategory),
    ),
  );

  readonly expensesByProperty = computed(() =>
    this.groupExpenses(
      (expense) => expense.propertyId,
      (propertyId) => propertyLocation(this.store.visibleProperties().find((property) => property.id === propertyId)),
    ),
  );

  readonly expensesByManager = computed(() =>
    this.groupExpenses(
      (expense) => expense.managerId || 'unassigned',
      (managerId) => (managerId === 'unassigned' ? 'Non attribué' : this.store.getManagerName(managerId)),
    ),
  );

  readonly maxExpenseAmount = computed(() =>
    Math.max(
      ...this.expensesByCategory().map((item) => item.amount),
      ...this.expensesByProperty().map((item) => item.amount),
      ...this.expensesByManager().map((item) => item.amount),
      1,
    ),
  );

  readonly filteredRentEntries = computed<DashboardRentEntry[]>(() => {
    const { startDate, endDate } = this.normalizedPeriodDates();

    return this.matchingProperties().flatMap((property) =>
      this.store
        .rentHistoryForProperty(property.id, endDate)
        .filter((point) => point.dueDate >= startDate && point.dueDate <= endDate
          && (!this.unpaidOnly() || point.remainingAmount > 0))
        .map((point) => ({ property, point })),
    );
  });

  readonly rentSummaries = computed<DashboardAgentSummary[]>(() => {
    const user = this.store.currentUser();
    const managers =
      user?.role === 'MANAGER'
        ? this.store.managers().filter((manager) => manager.id === user.id)
        : this.store.managers();
    const properties = this.filteredProperties();
    const entries = this.filteredRentEntries();

    return managers
      .map((manager) => {
        const assigned = properties.filter((property) => property.managerId === manager.id);
        const occupied = assigned.filter((property) => Boolean(property.tenantId));
        const managerEntries = entries.filter((entry) => entry.property.managerId === manager.id);
        const expectedAmount = managerEntries.reduce(
          (total, entry) => total + entry.point.expectedAmount,
          0,
        );
        const collectedAmount = managerEntries.reduce(
          (total, entry) => total + entry.point.paidAmount,
          0,
        );
        const deductedFromDeposit = managerEntries.reduce(
          (total, entry) => total + entry.point.deductionAmount,
          0,
        );
        const remainingAmount = managerEntries.reduce(
          (total, entry) => total + entry.point.remainingAmount,
          0,
        );
        const unpaidRentCount = managerEntries.filter((entry) => entry.point.remainingAmount > 0).length;

        return {
          managerId: manager.id,
          managerName: manager.name,
          assignedCount: assigned.length,
          occupiedCount: occupied.length,
          availableCount: assigned.length - occupied.length,
          expectedAmount,
          collectedAmount,
          deductedFromDeposit,
          remainingAmount,
          unpaidRentCount,
        };
      })
      .filter((summary) => !this.hasFilters() || summary.assignedCount > 0)
      .sort((first, second) => {
        const amountDelta = second.remainingAmount - first.remainingAmount;
        return amountDelta || first.managerName.localeCompare(second.managerName);
      });
  });

  readonly periodStats = computed(() => {
    return this.filteredRentEntries().reduce((totals, { point }) => ({
      expectedAmount: totals.expectedAmount + point.expectedAmount,
      collectedAmount: totals.collectedAmount + point.paidAmount,
      deductedFromDeposit: totals.deductedFromDeposit + point.deductionAmount,
      remainingAmount: totals.remainingAmount + point.remainingAmount,
    }), { expectedAmount: 0, collectedAmount: 0, deductedFromDeposit: 0, remainingAmount: 0 });
  });

  readonly chartRentDetails = computed(() => {
    const selection = this.chartSelection();
    if (!selection || selection.kind === 'expense') {
      return [];
    }
    return this.filteredRentEntries().filter(({ property, point }) => {
      switch (selection.kind) {
        case 'month': return point.month === selection.key;
        case 'manager': return property.managerId === selection.key && point.remainingAmount > 0;
        case 'rent':
          return ({
            collected: point.paidAmount,
            deducted: point.deductionAmount,
            remaining: point.remainingAmount,
          })[selection.key] > 0;
      }
    });
  });

  readonly chartExpenseDetails = computed(() => {
    const selection = this.chartSelection();
    if (selection?.kind !== 'expense') return [];
    return this.filteredExpenses().filter((expense) => {
      switch (selection.group) {
        case 'category': return expense.category === selection.key;
        case 'property': return expense.propertyId === selection.key;
        case 'manager': return (expense.managerId || 'unassigned') === selection.key;
        default: return true;
      }
    });
  });

  readonly financialRatio = computed<FinancialRatioItem[]>(() => {
    const stats = this.periodStats();
    const values = [
      {
        key: 'collected' as const,
        label: 'Loyers perçus',
        amount: Math.max(stats.collectedAmount, 0),
      },
      {
        key: 'remaining' as const,
        label: 'Reste à encaisser',
        amount: Math.max(stats.remainingAmount, 0),
      },
      {
        key: 'expenses' as const,
        label: 'Dépenses',
        amount: Math.max(this.expenseStats().amount, 0),
      },
    ];
    const total = values.reduce((sum, item) => sum + item.amount, 0);

    return values.map((item) => ({
      ...item,
      percent: total > 0 ? Math.round((item.amount / total) * 100) : 0,
    }));
  });

  readonly financialDonutGradient = computed(() => {
    const items = this.financialRatio();
    const total = items.reduce((sum, item) => sum + item.amount, 0);

    if (total <= 0) {
      return 'conic-gradient(var(--gray-200) 0 100%)';
    }

    const collectedEnd = (items[0].amount / total) * 100;
    const remainingEnd = collectedEnd + (items[1].amount / total) * 100;

    return `conic-gradient(
      var(--emerald-500) 0 ${collectedEnd}%,
      var(--rose-500) ${collectedEnd}% ${remainingEnd}%,
      var(--amber-500) ${remainingEnd}% 100%
    )`;
  });

  readonly selectedManagerDetail = computed<DashboardManagerDetail | null>(() => {
    const managerId = this.selectedManagerId();

    if (!managerId) {
      return null;
    }

    const summary = this.rentSummaries().find((candidate) => candidate.managerId === managerId);

    if (!summary) {
      return null;
    }

    const entries = this.filteredRentEntries()
      .filter((entry) => entry.property.managerId === managerId)
      .map<DashboardManagerRentDetail>((entry) => ({
        key: `${entry.property.id}-${entry.point.occupancyId}-${entry.point.month}`,
        propertyLocationLabel: propertyLocation(entry.property),
        propertyCategory: entry.property.category,
        tenantName: entry.point.tenantName,
        dueDate: entry.point.dueDate,
        expectedAmount: entry.point.expectedAmount,
        collectedAmount: entry.point.paidAmount,
        deductedFromDeposit: entry.point.deductionAmount,
        remainingAmount: entry.point.remainingAmount,
        status: entry.point.status,
        paidAt: entry.point.paidAt,
        comment: entry.point.comment,
      }))
      .sort((first, second) => {
        const dateDelta = second.dueDate.localeCompare(first.dueDate);
        return dateDelta || first.propertyLocationLabel.localeCompare(second.propertyLocationLabel);
      });

    return {
      summary,
      entries,
      unpaidEntries: entries.filter((entry) => entry.remainingAmount > 0),
      collectedEntries: entries.filter(
        (entry) => entry.collectedAmount > 0 || entry.deductedFromDeposit > 0,
      ),
    };
  });

  readonly statusBreakdown = computed<BreakdownItem[]>(() => {
    const stats = this.periodStats();
    const total = stats.collectedAmount + stats.deductedFromDeposit + stats.remainingAmount;

    return [
      {
        key: 'collected',
        label: 'Encaissé',
        amount: stats.collectedAmount,
        percent: this.barPercent(stats.collectedAmount, total),
      },
      {
        key: 'deducted',
        label: 'Déduit caution',
        amount: stats.deductedFromDeposit,
        percent: this.barPercent(stats.deductedFromDeposit, total),
      },
      {
        key: 'remaining',
        label: 'Reste',
        amount: stats.remainingAmount,
        percent: this.barPercent(stats.remainingAmount, total),
      },
    ];
  });

  readonly chartAgentSummaries = computed(() =>
    this.rentSummaries()
      .filter(
        (summary) =>
          summary.expectedAmount ||
          summary.collectedAmount ||
          summary.deductedFromDeposit ||
          summary.remainingAmount,
      )
      .slice(0, 8),
  );

  readonly maxAgentRemaining = computed(() =>
    Math.max(...this.chartAgentSummaries().map((summary) => summary.remainingAmount), 1),
  );

  readonly monthlyTrend = computed<MonthlyTrendPoint[]>(() => {
    const grouped = new Map<string, MonthlyTrendPoint>();

    for (const entry of this.filteredRentEntries()) {
      const existing =
        grouped.get(entry.point.month) ??
        {
          month: entry.point.month,
          expectedAmount: 0,
          collectedAmount: 0,
          deductedFromDeposit: 0,
          remainingAmount: 0,
        };

      existing.expectedAmount += entry.point.expectedAmount;
      existing.collectedAmount += entry.point.paidAmount;
      existing.deductedFromDeposit += entry.point.deductionAmount;
      existing.remainingAmount += entry.point.remainingAmount;
      grouped.set(entry.point.month, existing);
    }

    return [...grouped.values()].sort((first, second) => first.month.localeCompare(second.month)).slice(-12);
  });

  readonly maxTrendAmount = computed(() =>
    Math.max(1, ...this.monthlyTrend().map((point) =>
      Math.max(point.expectedAmount, point.collectedAmount, point.deductedFromDeposit, point.remainingAmount),
    )),
  );

  setActiveTab(tab: DashboardTab): void {
    this.chartSelection.set(null);
    this.activeTab.set(tab);
  }

  showChartDetails(selection: ChartSelection): void {
    this.chartSelection.set(selection);
    this.chartExpensesTable.goTo(1);
    this.chartRentsTable.goTo(1);
    requestAnimationFrame(() => {
      const detail = document.getElementById('dashboard-chart-detail');
      detail?.focus({ preventScroll: true });
      detail?.scrollIntoView?.({ block: 'nearest' });
    });
  }

  showFinancialDetails(item: FinancialRatioItem): void {
    this.showChartDetails(item.key === 'expenses'
      ? { kind: 'expense', label: item.label }
      : { kind: 'rent', key: item.key, label: item.label });
  }

  selectDonutSegment(event: MouseEvent): void {
    const items = this.financialRatio();
    const total = items.reduce((sum, item) => sum + item.amount, 0);
    if (!total) return;
    if (event.detail === 0) {
      const first = items.find((item) => item.amount > 0);
      if (first) this.showFinancialDetails(first);
      return;
    }
    const bounds = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const x = event.clientX - bounds.left - bounds.width / 2;
    const y = event.clientY - bounds.top - bounds.height / 2;
    if (Math.hypot(x, y) > bounds.width / 2) return;
    const position = ((Math.atan2(x, -y) / (2 * Math.PI) + 1) % 1) * total;
    let running = 0;
    const selected = items.find((item) => (running += item.amount) > position);
    if (selected) this.showFinancialDetails(selected);
  }

  expensePropertyLabel(propertyId: string): string {
    return propertyLocation(this.store.visibleProperties().find((property) => property.id === propertyId));
  }

  toggleFilters(): void {
    this.areFiltersOpen.update((isOpen) => !isOpen);
  }

  async ngOnInit(): Promise<void> {
    try {
      const request = this.store.currentUser()?.role === 'ADMIN'
        ? this.api.getEstates()
        : this.api.getEstateFilterOptions();
      const options = await firstValueFrom(request);
      this.estateOptions.set(options
        .map((estate) => ({
          id: estate.id,
          name: estate.name?.trim() ||
            ('address' in estate && typeof estate.address === 'string' ? estate.address.trim() : '') ||
            'Bien sans nom',
        }))
        .sort((first, second) => first.name.localeCompare(second.name, 'fr')));
    } catch {
      this.estateOptionsError.set(true);
    }
  }

  toggleEstate(id: string, checked: boolean): void {
    this.estateFilter.update((current) => {
      if (!checked) return current.filter((value) => value !== id);
      if (id === this.unassignedEstate) return [id];
      return [...current.filter((value) => value !== this.unassignedEstate && value !== id), id];
    });
    this.resetFilterDetails();
  }

  setScopeFilter(event: Event, field: 'agent' | 'city' | 'site'): void {
    const value = (event.target as HTMLSelectElement).value;
    const filters = { agent: this.agentFilter, city: this.cityFilter, site: this.siteFilter };
    filters[field].set(value);
    if (!this.cityOptions().some((city) => city.key === this.cityFilter())) this.cityFilter.set('');
    if (!this.siteOptions().some((site) => site.key === this.siteFilter())) this.siteFilter.set('');
    this.resetFilterDetails();
  }

  setUnpaidOnly(event: Event): void {
    this.unpaidOnly.set((event.target as HTMLInputElement).checked);
    this.resetFilterDetails();
  }

  resetScopeFilters(): void {
    this.agentFilter.set('');
    this.cityFilter.set('');
    this.siteFilter.set('');
    this.estateFilter.set([this.unassignedEstate]);
    this.unpaidOnly.set(false);
    this.resetFilterDetails();
  }

  private resetFilterDetails(): void {
    this.resetTablePage();
    this.selectedManagerId.set(null);
    this.chartSelection.set(null);
  }

  private locationKey(value?: string): string {
    return 'location:' + (value?.trim().replace(/\s+/g, ' ')
      .normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('fr') ?? '');
  }

  private locationOptions(properties: PropertyUnit[], field: 'city' | 'district', emptyLabel: string) {
    const options = new Map<string, string>();
    for (const property of properties) {
      const key = this.locationKey(property[field]);
      if (!options.has(key)) options.set(key, property[field]?.trim() || emptyLabel);
    }
    return [...options].map(([key, label]) => ({ key, label }))
      .sort((first, second) => first.label.localeCompare(second.label, 'fr'));
  }

  setStartDate(event: Event): void {
    this.startDate.set((event.target as HTMLInputElement).value);
    this.resetTablePage();
  }

  setEndDate(event: Event): void {
    this.endDate.set((event.target as HTMLInputElement).value);
    this.resetTablePage();
  }

  resetTablePage(): void {
    this.agentsTable.goTo(1);
    this.agentDetailTable.goTo(1);
  }

  selectManager(managerId: string): void {
    this.selectedManagerId.set(this.selectedManagerId() === managerId ? null : managerId);
    this.agentDetailTable.goTo(1);
  }

  clearSelectedManager(): void {
    this.selectedManagerId.set(null);
  }

  isManagerSelected(managerId: string): boolean {
    return this.selectedManagerId() === managerId;
  }

  barPercent(amount: number, max: number): number {
    return max > 0 ? Math.min(100, Math.round((amount / max) * 100)) : 0;
  }

  periodLabel(): string {
    const { startDate, endDate } = this.normalizedPeriodDates();
    return `- ${this.formatDate(startDate)} au ${this.formatDate(endDate)}`;
  }

  formatMoney(amount: number): string {
    return new Intl.NumberFormat('fr-FR', {
      style: 'currency',
      currency: 'XOF',
      maximumFractionDigits: 0,
    })
      .format(amount)
      .replace(/[\u00A0\u202F]/g, ' ');
  }

  formatDate(date: string): string {
    if (!date) {
      return 'date non définie';
    }

    return new Intl.DateTimeFormat('fr-FR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date(`${date}T00:00:00`));
  }

  formatMonth(month: string): string {
    return new Intl.DateTimeFormat('fr-FR', {
      month: 'long',
      year: 'numeric',
    }).format(new Date(`${month}-01T00:00:00`));
  }

  formatShortMonth(month: string): string {
    return new Intl.DateTimeFormat('fr-FR', {
      month: 'short',
      year: '2-digit',
    }).format(new Date(`${month}-01T00:00:00`));
  }

  rentStatusLabel(entry: Pick<DashboardManagerRentDetail, 'remainingAmount' | 'deductedFromDeposit' | 'collectedAmount' | 'status'>): string {
    if (entry.remainingAmount > 0) {
      return 'À encaisser';
    }

    if (entry.deductedFromDeposit > 0 && entry.collectedAmount === 0) {
      return 'Déduit caution';
    }

    if (entry.deductedFromDeposit > 0) {
      return 'Mixte';
    }

    return entry.status === 'PAID' ? 'Encaissé' : 'Soldé';
  }

  expenseCategoryLabel(category: ExpenseCategory): string {
    const labels: Record<ExpenseCategory, string> = {
      RENOVATION: 'Rénovation',
      MAINTENANCE: 'Entretien',
      REPAIR: 'Réparation',
      UTILITIES: 'Eau, électricité et charges',
      TAX: 'Taxes et frais',
      INSURANCE: 'Assurance',
      CLEANING: 'Nettoyage',
      SECURITY: 'Sécurité',
      EQUIPMENT: 'Équipement',
      OTHER: 'Autres',
    };
    return labels[category];
  }

  private groupExpenses(
    keySelector: (expense: PropertyExpense) => string,
    labelSelector: (key: string) => string,
  ): ExpenseChartItem[] {
    const groups = new Map<string, ExpenseChartItem>();

    for (const expense of this.filteredExpenses()) {
      const key = keySelector(expense);
      const group = groups.get(key) ?? { key, label: labelSelector(key), amount: 0, count: 0 };
      group.amount += expense.amount;
      group.count += 1;
      groups.set(key, group);
    }

    return [...groups.values()]
      .sort((first, second) => second.amount - first.amount || first.label.localeCompare(second.label))
      .slice(0, 8);
  }

  private normalizedPeriodDates(): { startDate: string; endDate: string } {
    const startDate = this.startDate() || startOfYearDate();
    const endDate = this.endDate() || todayDate();

    return startDate <= endDate
      ? { startDate, endDate }
      : { startDate: endDate, endDate: startDate };
  }

}

function todayDate(): string {
  return localRentDate();
}

function startOfYearDate(): string {
  const now = new Date();
  return `${now.getFullYear()}-01-01`;
}
