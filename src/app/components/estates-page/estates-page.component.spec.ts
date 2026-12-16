import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { ImmoApiService } from '../../immo-api.service';
import { EstateInput } from '../../models';
import { EstatesPageComponent } from './estates-page.component';

describe('EstatesPageComponent', () => {
  it('crée un bien avec son seul nom, puis permet de consulter et de supprimer son dossier', async () => {
    const api = {
      getEstates: () => of([]),
      saveEstate: vi.fn((input: EstateInput) => of({ id: 'test-estate', ...input })),
      getEstateDocuments: vi.fn(() => of([])),
      deleteEstate: vi.fn(() => of(undefined)),
    };
    TestBed.configureTestingModule({ providers: [{ provide: ImmoApiService, useValue: api }] });
    const fixture = TestBed.createComponent(EstatesPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;

    host.querySelector<HTMLButtonElement>('button.primary-button')!.click();
    fixture.detectChanges();
    expect(host.querySelector('[aria-label="Registre des biens"]')).toBeNull();
    expect(Array.from(host.querySelectorAll('input[required]'), (input) => input.getAttribute('formControlName')))
      .toEqual(['name']);
    fixture.componentInstance.form.controls.name.setValue('Terrain à Lomé');
    await fixture.componentInstance.save();
    fixture.detectChanges();
    expect(api.saveEstate).toHaveBeenCalledWith(
      { name: 'Terrain à Lomé', address: '', city: '', district: '', area: null, latitude: null, longitude: null },
      undefined,
    );
    expect(host.querySelector('input[type="file"]')).toBeTruthy();

    fixture.componentInstance.closeEditor();
    fixture.detectChanges();
    expect(host.querySelector('summary')).toBeNull();
    const consult = host.querySelector<HTMLButtonElement>('.estate-actions button')!;
    expect(consult.title).toBe('Consulter');
    expect(consult.textContent?.trim()).toBe('');
    consult.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(host.querySelector('#estate-title')?.textContent).toBe('Terrain à Lomé');
    expect(host.querySelector<HTMLInputElement>('input[formControlName="name"]')?.value).toBe('Terrain à Lomé');
    expect(api.getEstateDocuments).toHaveBeenCalledWith('test-estate');

    fixture.componentInstance.form.controls.name.setValue('Nouveau nom');
    await fixture.componentInstance.save();
    fixture.detectChanges();
    fixture.componentInstance.closeEditor();
    fixture.detectChanges();
    expect(host.querySelector('tbody td')?.textContent).toBe('Nouveau nom');

    host.querySelector<HTMLButtonElement>('.estate-actions button')!.click();
    fixture.detectChanges();
    api.saveEstate.mockReturnValueOnce(of({
      id: 'test-estate', name: 'Nouveau nom', address: '', city: '', district: '',
      area: null, latitude: null, longitude: null,
    }));
    fixture.componentInstance.form.controls.name.setValue('Nom à réessayer');
    await fixture.componentInstance.save();
    expect(fixture.componentInstance.error()).toContain('n’a pas confirmé le nouveau nom');
    expect(fixture.componentInstance.notice()).toBe('');
    expect(fixture.componentInstance.form.controls.name.value).toBe('Nom à réessayer');

    fixture.componentInstance.closeEditor();
    fixture.detectChanges();
    vi.stubGlobal('confirm', vi.fn(() => true));
    try {
      host.querySelector<HTMLButtonElement>('button[title="Supprimer"]')!.click();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(api.deleteEstate).toHaveBeenCalledWith('test-estate');
      expect(host.textContent).toContain('Aucun bien enregistré.');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('préremplit le nom avec le libellé du registre pour un ancien bien sans nom', async () => {
    TestBed.configureTestingModule({
      providers: [{
        provide: ImmoApiService,
        useValue: {
          getEstates: () => of([{
            id: 'legacy', address: 'Rue du marché', city: 'Lomé', district: '',
            area: null, latitude: null, longitude: null,
          }]),
          getEstateDocuments: () => of([]),
        },
      }],
    });
    const fixture = TestBed.createComponent(EstatesPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    expect(host.querySelector('tbody td')?.textContent).toBe('Rue du marché');
    host.querySelector<HTMLButtonElement>('button[title="Consulter"]')!.click();
    fixture.detectChanges();
    expect(host.querySelector<HTMLInputElement>('input[formControlName="name"]')?.value).toBe('Rue du marché');
  });
});
