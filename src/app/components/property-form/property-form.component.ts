import { TableView, TablePaginationComponent, TableSortHeaderComponent } from '../table-view';
import { Component, computed, ElementRef, EventEmitter, inject, input, Output, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { ImmoApiService } from '../../immo-api.service';
import { ImmoStore } from '../../immo-store';
import { Estate, PropertyUnit, RentPeriodicity } from '../../models';
import { propertyLocation } from '../../property-location';
import { RENT_PERIODS } from '../../rent-schedule';
import { LucideIconComponent } from '../lucide-icon.component';

type PropertyRegistryFilter = 'ALL' | 'OCCUPIED' | 'FREE';
type LocationFields = Pick<PropertyUnit, 'address' | 'district'> & { city: string };

@Component({
  selector: 'app-property-form',
  imports: [TablePaginationComponent, TableSortHeaderComponent, ReactiveFormsModule, LucideIconComponent],
  templateUrl: './property-form.component.html',
  styleUrl: './property-form.component.scss',
})
export class PropertyFormComponent {
  readonly propertiesTable = new TableView(() => this.filteredProperties(), {
    'Lot': (row) => row.category,
    'Localisation': (row) => this.propertyLocation(row),
    'Composition': (row) => this.store.propertyComposition(row),
    'Affectations': (row) => this.store.getManagerName(row.managerId),
    'Loyer': (row) => row.rent,
    'Statut': (row) => this.propertyStatusLabel(row),
  });

  readonly store = inject(ImmoStore);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly api = inject(ImmoApiService);
  readonly estates = signal<Estate[]>([]);
  readonly estateLoadError = signal(false);
  readonly selectedPropertyId = signal<string | null>(null);
  readonly isPropertyModalOpen = signal(false);
  readonly propertySearch = signal('');
  readonly propertyFilter = signal<PropertyRegistryFilter>('ALL');
  readonly modalOnly = input(false);
  readonly propertyLocation = propertyLocation;
  readonly rentPeriods = RENT_PERIODS;
  private confirmedEstateId = '';
  private readonly locationDialog = viewChild<ElementRef<HTMLDialogElement>>('locationDialog');
  readonly pendingLocation = signal<{
    estateId: string;
    location: LocationFields;
    changes: { label: string; current: string; proposed: string }[];
  } | null>(null);

  @Output() readonly notice = new EventEmitter<string>();

  readonly propertyForm = this.fb.group({
    estateId: [''],
    address: [''],
    city: [''],
    district: ['', Validators.required],
    category: ['Chambre', Validators.required],
    bedroomCount: [1, [Validators.required, Validators.min(0)]],
    hasLivingRoom: [false],
    hasInternalWc: [true],
    hasPrivateShower: [true],
    hasKitchen: [false],
    hasBalcony: [false],
    hasGarage: [false],
    rent: [50000, [Validators.required, Validators.min(1)]],
    deposit: [100000, [Validators.required, Validators.min(0)]],
    charges: [0, [Validators.required, Validators.min(0)]],
    managerId: [''],
    tenantId: [''],
    rentPeriodicity: this.fb.control<RentPeriodicity>('MONTHLY'),
    notes: [''],
  });

  constructor() {
    this.propertyForm.controls.estateId.valueChanges.pipe(takeUntilDestroyed()).subscribe((estateId) => {
      this.selectEstate(estateId);
    });
    this.propertyForm.controls.category.valueChanges.pipe(takeUntilDestroyed()).subscribe((category) => {
      if (!this.categoryHasBedrooms(category)) {
        this.propertyForm.controls.bedroomCount.setValue(0);
      }
    });
    this.propertyForm.controls.tenantId.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.propertyForm.controls.rentPeriodicity.setValue('MONTHLY');
    });
  }

  categoryHasBedrooms(category: string): boolean {
    return !['Eglise', 'Garage Seul'].includes(category);
  }

  readonly filteredProperties = computed(() => {
    const query = this.normalize(this.propertySearch());

    return this.store
      .properties()
      .filter((property) => {
        if (this.propertyFilter() === 'OCCUPIED') {
          return Boolean(property.tenantId);
        }

        if (this.propertyFilter() === 'FREE') {
          return !property.tenantId;
        }

        return true;
      })
      .filter((property) => {
        if (!query) {
          return true;
        }

        return this.normalize(
          [
            property.category,
            property.address,
            property.district,
            property.city,
            this.store.propertyComposition(property),
            this.store.getManagerName(property.managerId),
            this.store.getTenantName(property.tenantId),
          ].join(' '),
        ).includes(query);
      })
      .sort((first, second) => propertyLocation(first).localeCompare(propertyLocation(second), 'fr'));
  });

  setPropertySearch(event: Event): void {
    this.propertySearch.set((event.target as HTMLInputElement).value);
    this.propertiesTable.goTo(1);
  }

  setPropertyFilter(filter: PropertyRegistryFilter): void {
    this.propertyFilter.set(filter);
    this.propertiesTable.goTo(1);
  }

  resetPropertyFilters(): void {
    this.propertySearch.set('');
    this.propertyFilter.set('ALL');
    this.propertiesTable.goTo(1);
  }

  async openCreateProperty(): Promise<void> {
    await this.store.refresh();
    await this.store.refreshTenants();
    this.selectedPropertyId.set(null);
    this.resetForm();
    await this.loadEstates();
    this.isPropertyModalOpen.set(true);
  }

  async openEditProperty(property: PropertyUnit): Promise<void> {
    await this.store.refresh();
    await this.store.refreshTenants();
    const freshProperty = this.store.properties().find((candidate) => candidate.id === property.id) ?? property;

    this.selectedPropertyId.set(freshProperty.id);
    this.confirmedEstateId = freshProperty.estateId ?? '';
    this.propertyForm.reset({
      estateId: this.confirmedEstateId,
      address: freshProperty.address ?? '',
      city: freshProperty.city ?? '',
      district: freshProperty.district,
      category: freshProperty.category,
      bedroomCount: this.categoryHasBedrooms(freshProperty.category) ? freshProperty.bedroomCount : 0,
      hasLivingRoom: freshProperty.hasLivingRoom,
      hasInternalWc: freshProperty.hasInternalWc,
      hasPrivateShower: freshProperty.hasPrivateShower,
      hasKitchen: freshProperty.hasKitchen,
      hasBalcony: freshProperty.hasBalcony,
      hasGarage: freshProperty.hasGarage ?? false,
      rent: freshProperty.rent,
      deposit: freshProperty.deposit,
      charges: freshProperty.charges,
      managerId: freshProperty.managerId ?? '',
      tenantId: freshProperty.tenantId ?? '',
      rentPeriodicity: this.currentRentPeriodicity(freshProperty),
      notes: freshProperty.notes ?? '',
    });
    await this.loadEstates();
    this.isPropertyModalOpen.set(true);
  }

  private selectEstate(estateId: string): void {
    if (estateId === this.confirmedEstateId) return;
    const estate = this.estates().find((item) => item.id === estateId);
    if (estate) {
      const location = {
        address: estate.address ?? '',
        city: estate.city ?? '',
        district: estate.district ?? '',
      };
      const current = this.propertyForm.getRawValue();
      const fields = [
        ['address', 'Adresse'],
        ['city', 'Ville'],
        ['district', 'Quartier/Site'],
      ] as const;
      const changes = fields
        .filter(([field]) => current[field].trim() && current[field].trim() !== location[field].trim())
        .map(([field, label]) => ({ label, current: current[field].trim(), proposed: location[field].trim() }));
      if (changes.length) {
        this.propertyForm.controls.estateId.setValue(this.confirmedEstateId, { emitEvent: false });
        this.pendingLocation.set({ estateId, location, changes });
        this.locationDialog()?.nativeElement.showModal();
        return;
      }
      this.propertyForm.patchValue(location);
    }
    this.confirmedEstateId = estateId;
  }

  confirmLocation(): void {
    const pending = this.pendingLocation();
    if (!pending) return;
    this.confirmedEstateId = pending.estateId;
    this.propertyForm.patchValue({ estateId: pending.estateId, ...pending.location }, { emitEvent: false });
    this.cancelLocation();
  }

  cancelLocation(event?: Event): void {
    event?.preventDefault();
    this.pendingLocation.set(null);
    this.locationDialog()?.nativeElement.close();
  }

  estateLabel(estate: Estate): string {
    const name = estate.name?.trim();
    const location = [estate.district, estate.city].filter(Boolean).join(' · ');
    return [name || estate.address || 'Bien sans nom', location].filter(Boolean).join(' — ');
  }

  private async loadEstates(): Promise<void> {
    this.estateLoadError.set(false);
    try {
      const estates = await firstValueFrom(this.api.getEstates());
      this.estates.set(estates.sort((first, second) => this.estateLabel(first).localeCompare(this.estateLabel(second), 'fr')));
    } catch {
      this.estates.set([]);
      this.estateLoadError.set(true);
    }
  }

  closePropertyModal(): void {
    if (this.pendingLocation()) this.cancelLocation();
    this.isPropertyModalOpen.set(false);
  }

  async saveProperty(): Promise<void> {
    if (this.propertyForm.invalid) {
      this.propertyForm.markAllAsTouched();
      return;
    }

    const { tenantId, rentPeriodicity, ...input } = this.propertyForm.getRawValue();
    const selectedPropertyId = this.selectedPropertyId();

    try {
      if (selectedPropertyId) {
        const previousProperty = this.store.properties().find((property) => property.id === selectedPropertyId);
        const property = await this.store.updateProperty(selectedPropertyId, input);
        await this.syncTenantAssignment(property.id, tenantId, rentPeriodicity, previousProperty);
        this.notice.emit(`Lot ${propertyLocation(property)} mis à jour.`);
        this.closePropertyModal();
        return;
      }

      const property = await this.store.addProperty(input);
      this.selectedPropertyId.set(property.id);
      await this.syncTenantAssignment(property.id, tenantId, rentPeriodicity);
      this.notice.emit(`Lot ${propertyLocation(property)} créé.`);
      this.closePropertyModal();
    } catch {
      this.notice.emit('Impossible d’enregistrer ce lot.');
    }
  }

  async deleteProperty(property: PropertyUnit): Promise<void> {
    if (!globalThis.confirm(`Supprimer le lot ${propertyLocation(property)} ?`)) {
      return;
    }

    try {
      await this.store.deleteProperty(property.id);

      if (this.selectedPropertyId() === property.id) {
        this.selectedPropertyId.set(null);
        this.resetForm();
        this.closePropertyModal();
      }

      this.notice.emit(`Lot ${propertyLocation(property)} supprimé.`);
    } catch (error) {
      this.notice.emit(
        error instanceof Error ? error.message : 'Impossible de supprimer ce lot.',
      );
    }
  }

  canDeleteProperty(property: PropertyUnit): boolean {
    return this.store.canDeleteProperty(property.id);
  }

  propertyStatusLabel(property: PropertyUnit): string {
    return property.tenantId ? 'Loué' : 'Libre';
  }

  deleteStatusLabel(property: PropertyUnit): string {
    if (this.canDeleteProperty(property)) {
      return 'Supprimable';
    }

    return property.tenantId ? 'Occupé' : 'Historique';
  }

  canSelectTenant(tenantId: string): boolean {
    const selectedPropertyId = this.selectedPropertyId() ?? undefined;
    return !this.store.isTenantAttachedToAnotherProperty(tenantId, selectedPropertyId);
  }

  tenantOptionLabel(tenantId: string): string {
    return this.canSelectTenant(tenantId) ? '' : ' — déjà rattaché';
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

  private normalize(value: string): string {
    return value
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .toLowerCase()
      .trim();
  }

  private resetForm(): void {
    this.confirmedEstateId = '';
    this.propertyForm.reset({
      estateId: '',
      address: '',
      city: '',
      district: '',
      category: 'Chambre',
      bedroomCount: 1,
      hasLivingRoom: false,
      hasInternalWc: true,
      hasPrivateShower: true,
      hasKitchen: false,
      hasBalcony: false,
      hasGarage: false,
      rent: 50000,
      deposit: 100000,
      charges: 0,
      managerId: '',
      tenantId: '',
      rentPeriodicity: 'MONTHLY',
      notes: '',
    });
  }

  private async syncTenantAssignment(
    propertyId: string,
    tenantId: string,
    periodicity: RentPeriodicity,
    previous?: PropertyUnit,
  ): Promise<void> {
    if (tenantId) {
      if (tenantId !== previous?.tenantId || periodicity !== this.currentRentPeriodicity(previous)) {
        await this.store.assignTenantToProperty(propertyId, tenantId, Boolean(previous?.tenantId), periodicity);
      }
    } else if (previous?.tenantId) {
      await this.store.unassignTenantFromProperty(propertyId);
    }
  }

  private currentRentPeriodicity(property?: PropertyUnit): RentPeriodicity {
    if (!property?.tenantId) {
      return 'MONTHLY';
    }
    return this.store.occupancyHistoryForProperty(property.id).find(
      (record) => !record.endedAt && record.tenantId === property.tenantId,
    )?.rentPeriodicity ?? 'MONTHLY';
  }
}
