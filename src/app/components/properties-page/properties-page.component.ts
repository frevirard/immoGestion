import { AnimatedNumberComponent } from '../animated-number.component';
import { TableView, TablePaginationComponent } from '../table-view';
import { propertyLocation } from '../../property-location';
import { Component, computed, EventEmitter, inject, Input, Output, signal, viewChild } from '@angular/core';
import { ImmoStore } from '../../immo-store';
import { PropertyUnit, RentPaymentStatus } from '../../models';
import { PropertyDetailComponent } from '../property-detail/property-detail.component';
import { PropertyFormComponent } from '../property-form/property-form.component';
import { createPropertyPdf } from '../../property-report';
import { localRentDate, RENT_PERIODS } from '../../rent-schedule';
import { LucideIconComponent } from '../lucide-icon.component';

type PropertyFilter = 'ALL' | 'OCCUPIED' | 'AVAILABLE';
type RecoveryFilter = 'ALL' | 'COLLECTED' | 'REMAINING';
type PropertyViewMode = 'LIST' | 'DETAIL';

interface PropertyRecoverySummary {
  expectedAmount: number;
  collectedAmount: number;
  deductedFromDeposit: number;
  remainingAmount: number;
  monthCount: number;
  unpaidMonthCount: number;
}

interface PropertyCard {
  property: PropertyUnit;
  recovery: PropertyRecoverySummary;
}

@Component({
  selector: 'app-properties-page',
  imports: [AnimatedNumberComponent, TablePaginationComponent, PropertyDetailComponent, PropertyFormComponent, LucideIconComponent],
  templateUrl: './properties-page.component.html',
  styleUrl: './properties-page.component.scss',
})
export class PropertiesPageComponent {
  readonly propertyLocation = propertyLocation;
  readonly store = inject(ImmoStore);
  readonly filter = signal<PropertyFilter>('ALL');
  readonly recoveryFilter = signal<RecoveryFilter>('ALL');
  readonly search = signal('');
  readonly startDate = signal('');
  readonly endDate = signal('');
  readonly selectedPropertyId = signal<string | null>(null);
  readonly viewMode = signal<PropertyViewMode>('LIST');
  readonly filtersOpen = signal(false);
  readonly propertyForm = viewChild(PropertyFormComponent);
  readonly canAddProperty = computed(() => this.store.currentUser()?.role === 'ADMIN');
  readonly downloadingPropertyReport = signal(false);

  @Input({ required: true }) selectedMonth = '';
  @Input() noticeMessage = '';
  @Output() readonly notice = new EventEmitter<string>();

  async downloadPropertyReport(property: PropertyUnit): Promise<void> {
    if (this.downloadingPropertyReport()) return;
    this.downloadingPropertyReport.set(true);
    try {
      const date = localRentDate();
      const tenant = this.store.getTenantForProperty(property);
      const occupancy = this.store.occupancyHistoryForProperty(property.id).find(
        (record) => !record.endedAt && record.tenantId === tenant?.id,
      );
      const report = await createPropertyPdf({
        property,
        location: propertyLocation(property),
        composition: this.store.propertyComposition(property),
        manager: this.store.getManagerName(property.managerId),
        tenant,
        entryDate: occupancy?.startedAt ?? tenant?.startDate,
        periodicity: RENT_PERIODS.find((period) => period.value === occupancy?.rentPeriodicity)?.label ?? 'Mensuelle',
        history: this.store.rentHistoryForProperty(property.id, date),
        date,
      });
      const location = propertyLocation(property).normalize('NFD')
        .replace(/\p{Diacritic}/gu, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 65);
      report.save(`fiche-lot-${location || property.id}-${date}.pdf`);
    } catch {
      this.handleNotice('Impossible de télécharger la fiche PDF du lot.');
    } finally {
      this.downloadingPropertyReport.set(false);
    }
  }

  readonly totalPropertyCount = computed(() => this.store.visibleProperties().length);
  readonly occupiedPropertyCount = computed(
    () => this.store.visibleProperties().filter((property) => this.isOccupied(property)).length,
  );
  readonly availablePropertyCount = computed(
    () => this.totalPropertyCount() - this.occupiedPropertyCount(),
  );
  readonly hasActiveFilters = computed(
    () =>
      this.filter() !== 'ALL' ||
      this.recoveryFilter() !== 'ALL' ||
      Boolean(this.search().trim()) ||
      Boolean(this.startDate()) ||
      Boolean(this.endDate()),
  );

  readonly propertyCards = computed<PropertyCard[]>(() => {
    const properties = this.store.visibleProperties();
    const query = this.normalize(this.search());

    const filteredByStatus = (() => {
      switch (this.filter()) {
        case 'OCCUPIED':
          return properties.filter((property) => this.isOccupied(property));
        case 'AVAILABLE':
          return properties.filter((property) => !this.isOccupied(property));
        default:
          return properties;
      }
    })();

    return filteredByStatus
      .map((property) => ({
        property,
        recovery: this.recoverySummaryForProperty(property),
      }))
      .filter((card) => this.matchesSearch(card.property, query))
      .filter((card) => this.matchesRecoveryFilter(card.recovery));
  });

  readonly visibleProperties = computed(() => {
    return this.propertyCards().map((card) => card.property);
  });

  readonly propertyRegister = new TableView(() => this.propertyCards(), {
    'Lot': (row) => this.propertyLocation(row.property),
    'Gérant': (row) => this.store.getManagerName(row.property.managerId),
    'Locataire': (row) => this.store.getTenantName(row.property.tenantId),
    'Loyer': (row) => row.property.rent,
    'Recouvrement': (row) => row.recovery.remainingAmount,
  });

  readonly periodTotals = computed(() => {
    return this.propertyCards().reduce(
      (totals, card) => ({
        expectedAmount: totals.expectedAmount + card.recovery.expectedAmount,
        collectedAmount: totals.collectedAmount + card.recovery.collectedAmount,
        deductedFromDeposit: totals.deductedFromDeposit + card.recovery.deductedFromDeposit,
        remainingAmount: totals.remainingAmount + card.recovery.remainingAmount,
      }),
      {
        expectedAmount: 0,
        collectedAmount: 0,
        deductedFromDeposit: 0,
        remainingAmount: 0,
      },
    );
  });

  readonly selectedProperty = computed(() => {
    const selectedPropertyId = this.selectedPropertyId();
    return selectedPropertyId
      ? this.store.visibleProperties().find((property) => property.id === selectedPropertyId) ?? null
      : null;
  });

  setFilter(filter: PropertyFilter): void {
    this.filter.set(filter);
    this.resetPropertyPage();
  }

  setRecoveryFilter(filter: RecoveryFilter): void {
    this.recoveryFilter.set(filter);
    this.resetPropertyPage();
  }

  setSearch(event: Event): void {
    this.search.set((event.target as HTMLInputElement).value);
    this.resetPropertyPage();
  }

  setStartDate(event: Event): void {
    this.startDate.set((event.target as HTMLInputElement).value);
    this.resetPropertyPage();
  }

  setEndDate(event: Event): void {
    this.endDate.set((event.target as HTMLInputElement).value);
    this.resetPropertyPage();
  }

  resetPeriodFilters(): void {
    this.startDate.set('');
    this.endDate.set('');
    this.recoveryFilter.set('ALL');
    this.resetPropertyPage();
  }

  resetAllFilters(): void {
    this.filter.set('ALL');
    this.recoveryFilter.set('ALL');
    this.search.set('');
    this.startDate.set('');
    this.endDate.set('');
    this.resetPropertyPage();
  }

  toggleFilters(): void {
    this.filtersOpen.update((isOpen) => !isOpen);
  }

  selectProperty(propertyId: string): void {
    this.selectedPropertyId.set(propertyId);
  }

  openProperty(propertyId: string): void {
    this.selectedPropertyId.set(propertyId);
    this.viewMode.set('DETAIL');
  }

  openSelectedProperty(): void {
    if (this.selectedProperty()) {
      this.viewMode.set('DETAIL');
    }
  }

  backToList(): void {
    this.viewMode.set('LIST');
  }

  resetPropertyPage(): void {
    this.propertyRegister.goTo(1);
  }

  handleNotice(message: string): void {
    this.notice.emit(message);
  }

  isOccupied(property: PropertyUnit): boolean {
    return Boolean(property.tenantId);
  }

  recoveryStatusLabel(property: PropertyUnit, recovery: PropertyRecoverySummary): string {
    if (!this.isOccupied(property)) {
      return 'Libre';
    }

    if (!recovery.expectedAmount) {
      return 'Aucune échéance';
    }

    if (recovery.remainingAmount > 0) {
      return 'Reste à encaisser';
    }

    return 'Encaissé';
  }

  recoveryStatusClass(property: PropertyUnit, recovery: PropertyRecoverySummary): 'PENDING' | 'PAID' | 'EMPTY' {
    if (!this.isOccupied(property)) {
      return 'EMPTY';
    }

    return recovery.remainingAmount > 0 || !recovery.expectedAmount ? 'PENDING' : 'PAID';
  }

  recoveredAmount(recovery: PropertyRecoverySummary): number {
    return recovery.collectedAmount + recovery.deductedFromDeposit;
  }

  collectionRate(recovery: PropertyRecoverySummary): number {
    if (!recovery.expectedAmount) {
      return 0;
    }

    return Math.min(100, Math.round((this.recoveredAmount(recovery) / recovery.expectedAmount) * 100));
  }

  unpaidMonthLabel(recovery: PropertyRecoverySummary): string {
    if (!recovery.unpaidMonthCount) {
      return 'Aucun mois impayé';
    }

    return `${recovery.unpaidMonthCount} mois non encaissé${recovery.unpaidMonthCount > 1 ? 's' : ''}`;
  }

  periodLabel(): string {
    const { startDate, endDate } = this.normalizedPeriodDates();

    if (!startDate && !endDate) {
      return 'Toutes les échéances connues';
    }

    if (startDate && endDate) {
      return `Du ${this.formatDate(startDate)} au ${this.formatDate(endDate)}`;
    }

    if (startDate) {
      return `Depuis le ${this.formatDate(startDate)}`;
    }

    return `Jusqu’au ${this.formatDate(endDate)}`;
  }

  paymentStatusLabel(snapshot?: { status?: RentPaymentStatus }): string {
    switch (snapshot?.status) {
      case 'PAID':
        return 'Encaissé';
      case 'DEDUCTED_FROM_DEPOSIT':
        return 'Déduit caution';
      default:
        return 'À encaisser';
    }
  }

  paymentStatusClass(snapshot?: { status?: RentPaymentStatus }): RentPaymentStatus {
    return snapshot?.status ?? 'PENDING';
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
    return new Intl.DateTimeFormat('fr-FR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date(`${date}T00:00:00`));
  }

  private recoverySummaryForProperty(property: PropertyUnit): PropertyRecoverySummary {
    const { startDate, endDate } = this.normalizedPeriodDates();
    const history = this.store
      .rentHistoryForProperty(property.id, endDate || undefined)
      .filter((point) => !startDate || point.dueDate >= startDate);

    return history.reduce(
      (summary, point) => ({
        expectedAmount: summary.expectedAmount + point.expectedAmount,
        collectedAmount: summary.collectedAmount + point.paidAmount,
        deductedFromDeposit: summary.deductedFromDeposit + point.deductionAmount,
        remainingAmount: summary.remainingAmount + point.remainingAmount,
        monthCount: summary.monthCount + 1,
        unpaidMonthCount: summary.unpaidMonthCount + (point.remainingAmount > 0 ? 1 : 0),
      }),
      {
        expectedAmount: 0,
        collectedAmount: 0,
        deductedFromDeposit: 0,
        remainingAmount: 0,
        monthCount: 0,
        unpaidMonthCount: 0,
      },
    );
  }

  private matchesSearch(property: PropertyUnit, query: string): boolean {
    if (!query) {
      return true;
    }

    return this.normalize(
      [
        property.category,
        property.address,
        property.district,
        property.city,
        this.store.getManagerName(property.managerId),
        this.store.getTenantName(property.tenantId),
      ].join(' '),
    ).includes(query);
  }

  private matchesRecoveryFilter(recovery: PropertyRecoverySummary): boolean {
    switch (this.recoveryFilter()) {
      case 'COLLECTED':
        return recovery.expectedAmount > 0 && recovery.remainingAmount === 0;
      case 'REMAINING':
        return recovery.remainingAmount > 0;
      default:
        return true;
    }
  }

  private normalizedPeriodDates(): { startDate: string; endDate: string } {
    const startDate = this.startDate();
    const endDate = this.endDate();

    if (startDate && endDate && startDate > endDate) {
      return { startDate: endDate, endDate: startDate };
    }

    return { startDate, endDate };
  }

  private normalize(value: string): string {
    return value
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .toLowerCase()
      .trim();
  }
}
