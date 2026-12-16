import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { of } from 'rxjs';
import { ImmoApiService } from '../../immo-api.service';
import { ImmoStore } from '../../immo-store';
import { PropertyUnit, UserRole } from '../../models';
import { PropertiesPageComponent } from './properties-page.component';

describe('PropertiesPageComponent', () => {
  const currentUser = signal({ role: 'ADMIN' as UserRole });
  const properties = signal<PropertyUnit[]>([]);

  beforeEach(() => {
    currentUser.set({ role: 'ADMIN' });
    properties.set([]);
    TestBed.configureTestingModule({
      imports: [PropertiesPageComponent],
      providers: [{
        provide: ImmoApiService,
        useValue: { getEstates: () => of([{
          id: 'bien-1', name: 'Résidence du marché', address: 'Rue du marché', city: 'Lomé',
          district: 'Centre', area: null, latitude: null, longitude: null,
        }]) },
      }, {
        provide: ImmoStore,
        useValue: {
          currentUser,
          visibleProperties: properties,
          managers: () => [],
          tenants: () => [],
          getTenantForProperty: () => undefined,
          getContractForProperty: () => undefined,
          rentHistoryForProperty: () => [],
          getManagerName: () => 'Non attribué',
          getTenantName: () => 'Aucun locataire',
          propertyComposition: () => '1 chambre',
          refresh: vi.fn().mockResolvedValue(undefined),
          refreshTenants: vi.fn().mockResolvedValue(undefined),
        },
      }],
    });
  });

  it('ouvre le formulaire depuis la liste pour un administrateur', async () => {
    const fixture = TestBed.createComponent(PropertiesPageComponent);
    fixture.componentRef.setInput('selectedMonth', '2026-12');
    fixture.detectChanges();

    fixture.nativeElement.querySelector('.list-hero-actions .primary-button').click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="dialog"] h2')?.textContent)
      .toContain('Ajouter un lot');
    expect(fixture.nativeElement.querySelector('.property-crud-page')).toBeNull();
    const form = fixture.componentInstance.propertyForm()!.propertyForm;
    const estate = fixture.nativeElement.querySelector('select[formControlName="estateId"]') as HTMLSelectElement;
    expect(estate.options[1].textContent).toContain('Résidence du marché');
    estate.value = 'bien-1';
    estate.dispatchEvent(new Event('change'));
    expect(form.getRawValue()).toMatchObject({
      estateId: 'bien-1', address: 'Rue du marché', city: 'Lomé', district: 'Centre',
    });
    form.patchValue({ estateId: '', address: '' });
    form.patchValue({ city: 'Lomé', district: 'Tokoin' });
    expect(form.controls.address.value).toBe('');
    expect(form.valid).toBe(true);
    expect(fixture.nativeElement.querySelector('[formcontrolname="rentPeriodicity"]')).toBeNull();
    form.controls.tenantId.setValue('tenant-1');
    fixture.detectChanges();
    const period = fixture.nativeElement.querySelector('[formcontrolname="rentPeriodicity"]') as HTMLSelectElement;
    expect(Array.from(period.options, (option) => option.value))
      .toEqual(['MONTHLY', 'QUARTERLY', 'SEMIANNUAL', 'ANNUAL']);
  });

  it('masque la création pour un gestionnaire', () => {
    currentUser.set({ role: 'MANAGER' });
    const fixture = TestBed.createComponent(PropertiesPageComponent);
    fixture.componentRef.setInput('selectedMonth', '2026-12');
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.list-hero-actions .primary-button')).toBeNull();
  });

  it('demande confirmation avant de remplacer la localisation déjà saisie', async () => {
    const fixture = TestBed.createComponent(PropertiesPageComponent);
    fixture.componentRef.setInput('selectedMonth', '2026-12');
    fixture.detectChanges();
    fixture.nativeElement.querySelector('.list-hero-actions .primary-button').click();
    await fixture.whenStable();
    fixture.detectChanges();

    const form = fixture.componentInstance.propertyForm()!.propertyForm;
    const initial = { address: 'Rue des Palmiers', city: 'Lomé', district: 'Tokoin' };
    form.patchValue(initial);
    const estate = fixture.nativeElement.querySelector('select[formControlName="estateId"]') as HTMLSelectElement;
    const dialog = fixture.nativeElement.querySelector('dialog.location-confirmation') as HTMLDialogElement;
    dialog.showModal ??= () => { dialog.open = true; };
    dialog.close ??= () => { dialog.open = false; };

    estate.value = 'bien-1';
    estate.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(dialog.open).toBe(true);
    expect(dialog.textContent).toContain('Tokoin');
    expect(dialog.textContent).toContain('Centre');
    expect(dialog.textContent).not.toContain('Lomé');
    expect(form.getRawValue()).toMatchObject({ estateId: '', ...initial });
    dialog.querySelector<HTMLButtonElement>('.secondary-button')!.click();
    expect(dialog.open).toBe(false);
    expect(estate.value).toBe('');

    estate.value = 'bien-1';
    estate.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    dialog.querySelector<HTMLButtonElement>('.primary-button')!.click();
    expect(dialog.open).toBe(false);
    expect(form.getRawValue()).toMatchObject({
      estateId: 'bien-1', address: 'Rue du marché', city: 'Lomé', district: 'Centre',
    });
  });

  it('regroupe les informations et les actions dans un seul en-tête de fiche', () => {
    properties.set([{
      id: 'lot-1', reference: '', address: '', district: 'Ave Maria', city: 'Lomé',
      category: 'Chambre', bedroomCount: 1, hasLivingRoom: false, hasInternalWc: false,
      hasPrivateShower: false, hasKitchen: false, hasBalcony: false, rent: 30000,
      deposit: 0, charges: 0, tenantId: 'locataire-1', createdAt: '2026-01-25',
    }]);
    const fixture = TestBed.createComponent(PropertiesPageComponent);
    fixture.componentRef.setInput('selectedMonth', '2026-12');
    fixture.detectChanges();

    fixture.nativeElement.querySelector('.register-row > button').click();
    fixture.detectChanges();

    const header: HTMLElement = fixture.nativeElement.querySelector('.property-heading');
    expect(fixture.nativeElement.querySelector('.stage-head')).toBeNull();
    expect(header.querySelector('h1')?.textContent).toBe('Ave Maria · Lomé');
    expect(header.querySelector('.property-rent')?.textContent).toBe('30 000 F CFA / mois');
    expect(header.querySelector('.property-manager select')).toBeTruthy();
    expect(header.querySelector('.property-report')?.textContent).toContain('Télécharger la fiche PDF');
    header.querySelector<HTMLButtonElement>('.back-button')!.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.register-row')).toBeTruthy();
  });
});
