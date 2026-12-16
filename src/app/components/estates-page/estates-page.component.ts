import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, ElementRef, inject, OnInit, signal, viewChild } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { firstValueFrom } from 'rxjs';
import { ImmoApiService } from '../../immo-api.service';
import { Estate, EstateDocument } from '../../models';
import { LucideIconComponent } from '../lucide-icon.component';
import { TablePaginationComponent, TableSortHeaderComponent, TableView } from '../table-view';

const FILE_LIMIT = 10 * 1024 * 1024;
const FILE_TYPES = /\.(pdf|docx?|pptx?|png|jpe?g)$/i;

@Component({
  selector: 'app-estates-page',
  imports: [ReactiveFormsModule, LucideIconComponent, TablePaginationComponent, TableSortHeaderComponent],
  templateUrl: './estates-page.component.html',
  styleUrl: './estates-page.component.scss',
})
export class EstatesPageComponent implements OnInit {
  private readonly api = inject(ImmoApiService);
  private readonly fb = inject(FormBuilder);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly destroyRef = inject(DestroyRef);
  private readonly editor = viewChild<ElementRef<HTMLElement>>('estateEditor');
  private readonly register = viewChild<ElementRef<HTMLElement>>('estateRegister');
  private readonly estates = signal<Estate[]>([]);
  private readonly documents = signal<EstateDocument[]>([]);
  private readonly coordinates = /^\s*([+-]?\d+(?:\.\d+)?)\s*,\s*([+-]?\d+(?:\.\d+)?)\s*$/;
  private rawPreviewUrl?: string;
  private previewRequest = 0;
  private editorRevision = 0;

  readonly estateTable = new TableView(() => this.estates(), {
    'Nom du bien': (row) => this.estateLabel(row),
    'Adresse': (row) => row.address,
    'Ville': (row) => row.city,
    'Quartier': (row) => row.district,
    'Superficie': (row) => row.area,
  });
  readonly documentTable = new TableView(() => this.documents(), {
    'Fichier': (row) => row.name,
    'Taille': (row) => row.size,
  });
  readonly selected = signal<Estate | null>(null);
  readonly editorOpen = signal(false);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly deleting = signal(false);
  readonly returningToRegister = signal(false);
  readonly loadingDocuments = signal(false);
  readonly uploading = signal(false);
  readonly error = signal('');
  readonly mapError = signal('');
  readonly documentError = signal('');
  readonly previewError = signal('');
  readonly notice = signal('');
  readonly preview = signal<{ file: EstateDocument; url?: SafeResourceUrl; image?: string } | null>(null);
  readonly mapQuery = signal('');
  readonly mapsUrl = computed(() => this.mapQuery()
    ? 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(this.mapQuery())
    : '');
  readonly mapFrame = computed(() => this.mapQuery()
    ? this.sanitizer.bypassSecurityTrustResourceUrl(
      'https://www.google.com/maps?q=' + encodeURIComponent(this.mapQuery()) + '&output=embed',
    )
    : null);

  readonly form = this.fb.group({
    name: this.fb.nonNullable.control('', [Validators.required, Validators.maxLength(255)]),
    address: this.fb.nonNullable.control('', Validators.maxLength(255)),
    city: this.fb.nonNullable.control('', Validators.maxLength(120)),
    district: this.fb.nonNullable.control('', Validators.maxLength(120)),
    area: this.fb.control<number | null>(null, Validators.min(Number.MIN_VALUE)),
    latitude: this.fb.control<number | null>(null, [Validators.min(-90), Validators.max(90)]),
    longitude: this.fb.control<number | null>(null, [Validators.min(-180), Validators.max(180)]),
  });

  constructor() {
    this.destroyRef.onDestroy(() => this.closePreview());
  }

  async ngOnInit(): Promise<void> {
    try {
      this.estates.set(await firstValueFrom(this.api.getEstates()));
    } catch (error) {
      this.error.set(await this.message(error, 'Impossible de charger les biens.'));
    } finally {
      this.loading.set(false);
    }
  }

  edit(estate: Estate | null): void {
    this.editorRevision += 1;
    this.selected.set(estate);
    this.editorOpen.set(true);
    this.closePreview();
    this.error.set('');
    this.mapError.set('');
    this.notice.set('');
    this.documentError.set('');
    this.mapQuery.set('');
    this.form.reset(estate ? { ...estate, name: this.estateLabel(estate) }
      : { name: '', address: '', city: '', district: '', area: null, latitude: null, longitude: null });
    this.documents.set([]);
    this.loadingDocuments.set(false);
    this.documentTable.goTo(1);
    if (estate) void this.loadDocuments(estate.id);
    requestAnimationFrame(() => this.editor()?.nativeElement.focus());
  }

  closeEditor(): void {
    this.editorRevision += 1;
    this.returningToRegister.set(true);
    this.editorOpen.set(false);
    this.selected.set(null);
    this.error.set('');
    this.notice.set('');
    this.closePreview();
    requestAnimationFrame(() => this.register()?.nativeElement.focus());
  }

  estateLabel(estate: Estate | null): string {
    return estate?.name?.trim() || estate?.address?.trim() || 'Bien sans nom';
  }

  async delete(estate: Estate): Promise<void> {
    if (this.deleting() || !globalThis.confirm(
      `Supprimer « ${this.estateLabel(estate)} » et toutes les pièces jointes de son dossier ?`,
    )) return;

    this.deleting.set(true);
    this.error.set('');
    this.notice.set('');
    try {
      await firstValueFrom(this.api.deleteEstate(estate.id));
      this.estates.update((items) => items.filter((item) => item.id !== estate.id));
      this.estateTable.goTo(this.estateTable.page());
      this.notice.set('Bien supprimé.');
      requestAnimationFrame(() => this.register()?.nativeElement.focus());
    } catch (error) {
      this.error.set(await this.message(error, 'Impossible de supprimer le bien.'));
    } finally {
      this.deleting.set(false);
    }
  }

  async save(): Promise<void> {
    if (this.saving()) return;
    this.form.markAllAsTouched();
    this.error.set('');
    this.notice.set('');
    const values = this.form.getRawValue();
    const { latitude, longitude } = values;
    const name = values.name.trim();
    const address = values.address.trim();
    const city = values.city.trim();
    const district = values.district.trim();
    if (!name) {
      this.error.set('Renseigne le nom du bien.');
      return;
    }
    if (this.form.invalid) {
      this.error.set('Vérifie la longueur des champs, la superficie et les coordonnées si elles sont renseignées.');
      return;
    }
    if ((latitude === null) !== (longitude === null)) {
      this.error.set('Renseigne la latitude et la longitude ensemble.');
      return;
    }
    const id = this.selected()?.id;
    this.saving.set(true);
    try {
      const estate = await firstValueFrom(this.api.saveEstate({ ...values, name, address, city, district }, id));
      this.estates.update((items) => id ? items.map((item) => item.id === id ? estate : item) : [...items, estate]);
      this.selected.set(estate);
      if (estate.name !== name) {
        this.error.set('Le serveur n’a pas confirmé le nouveau nom. Vérifie que le backend est à jour, puis réessaie.');
        return;
      }
      this.form.reset(estate);
      this.notice.set(id ? 'Bien mis à jour.' : 'Bien créé. Tu peux ajouter les pièces jointes.');
    } catch (error) {
      this.error.set(await this.message(error, 'Impossible d’enregistrer le bien.'));
    } finally {
      this.saving.set(false);
    }
  }

  showMap(): void {
    const { address, city, district, latitude, longitude } = this.form.getRawValue();
    this.mapError.set('');
    if (latitude !== null || longitude !== null) {
      if (latitude === null || longitude === null || !this.validPosition(latitude, longitude)) {
        this.mapError.set('Renseigne une latitude et une longitude valides.');
        return;
      }
      this.mapQuery.set(`${latitude},${longitude}`);
      return;
    }
    const location = [address, district, city].map((part) => part.trim()).filter(Boolean).join(', ');
    if (location) this.mapQuery.set(location);
    else this.mapError.set('Renseigne une adresse ou des coordonnées pour afficher la carte.');
  }

  locate(): void {
    this.mapError.set('');
    if (!navigator.geolocation) {
      this.mapError.set('Ce navigateur ne permet pas de récupérer ta position.');
      return;
    }
    const revision = this.editorRevision;
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (this.destroyRef.destroyed || this.editorRevision !== revision) return;
      this.form.patchValue({ latitude: Number(coords.latitude.toFixed(7)), longitude: Number(coords.longitude.toFixed(7)) });
      this.showMap();
    }, () => {
      if (!this.destroyRef.destroyed && this.editorRevision === revision) {
        this.mapError.set('Position indisponible. Autorise la géolocalisation ou saisis les coordonnées.');
      }
    }, {
      enableHighAccuracy: true,
      timeout: 10000,
    });
  }

  importPosition(value: string): void {
    let match = this.coordinates.exec(value);
    if (!match) {
      try {
        const url = new URL(value.trim());
        if (url.protocol === 'https:' && ['www.google.com', 'google.com', 'maps.google.com'].includes(url.hostname)) {
          match = /!3d([+-]?[\d.]+)!4d([+-]?[\d.]+)/.exec(url.href) ??
            this.coordinates.exec(url.searchParams.get('query') ?? url.searchParams.get('q') ?? '') ??
            /@([+-]?[\d.]+),([+-]?[\d.]+)/.exec(url.pathname);
        }
      } catch {
        // A position must be a full Google Maps link or a coordinate pair.
      }
    }
    const latitude = Number(match?.[1]);
    const longitude = Number(match?.[2]);
    if (!this.validPosition(latitude, longitude)) {
      this.mapError.set('Colle un lien Google Maps complet contenant les coordonnées, ou saisis « latitude, longitude ».');
      return;
    }
    this.form.patchValue({ latitude, longitude });
    this.showMap();
  }

  async upload(input: HTMLInputElement): Promise<void> {
    const files = Array.from(input.files ?? []);
    input.value = '';
    const id = this.selected()?.id;
    if (!id || !files.length || this.uploading()) return;
    this.documentError.set('');
    this.uploading.set(true);
    const errors: string[] = [];
    try {
      for (const file of files) {
        if (!FILE_TYPES.test(file.name) || !file.size || file.size > FILE_LIMIT) {
          errors.push(`${file.name} · format, taille ou fichier vide non accepté.`);
          continue;
        }
        try {
          const document = await firstValueFrom(this.api.uploadEstateDocument(id, file));
          this.documents.update((items) => [...items, document]);
        } catch (error) {
          errors.push(`${file.name} · ${await this.message(error, 'Envoi impossible.')}`);
        }
      }
    } finally {
      this.documentError.set(errors.join('\n'));
      this.uploading.set(false);
    }
  }

  async openPreview(file: EstateDocument): Promise<void> {
    const id = this.selected()?.id;
    if (!id) return;
    this.closePreview();
    const request = this.previewRequest;
    this.preview.set({ file });
    try {
      const blob = await firstValueFrom(this.api.getEstateDocument(id, file.id, true));
      if (request !== this.previewRequest) return;
      if (!['application/pdf', 'image/png', 'image/jpeg'].includes(blob.type)) {
        this.previewError.set('Format de prévisualisation non reconnu.');
        return;
      }
      const url = URL.createObjectURL(blob);
      this.rawPreviewUrl = url;
      this.preview.set(blob.type.startsWith('image/')
        ? { file, image: url }
        : { file, url: this.sanitizer.bypassSecurityTrustResourceUrl(url) });
    } catch (error) {
      const message = await this.message(error, 'Impossible d’afficher l’aperçu.');
      if (request === this.previewRequest) this.previewError.set(message);
    }
  }

  closePreview(): void {
    this.previewRequest += 1;
    this.preview.set(null);
    this.previewError.set('');
    if (this.rawPreviewUrl) URL.revokeObjectURL(this.rawPreviewUrl);
    this.rawPreviewUrl = undefined;
  }

  async download(file: EstateDocument): Promise<void> {
    const id = this.selected()?.id;
    if (!id) return;
    this.documentError.set('');
    try {
      const blob = await firstValueFrom(this.api.getEstateDocument(id, file.id));
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = file.name;
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      this.documentError.set(await this.message(error, 'Impossible de télécharger le fichier.'));
    }
  }

  size(bytes: number): string {
    const inMegabytes = bytes >= 1024 * 1024;
    return new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })
      .format(bytes / (inMegabytes ? 1024 * 1024 : 1024)) + (inMegabytes ? ' Mo' : ' Ko');
  }

  private async loadDocuments(id: string): Promise<void> {
    const revision = this.editorRevision;
    this.loadingDocuments.set(true);
    try {
      const items = await firstValueFrom(this.api.getEstateDocuments(id));
      if (this.editorRevision === revision) this.documents.set(items);
    } catch (error) {
      const message = await this.message(error, 'Impossible de charger les pièces jointes.');
      if (this.editorRevision === revision) this.documentError.set(message);
    } finally {
      if (this.editorRevision === revision) this.loadingDocuments.set(false);
    }
  }

  private validPosition(latitude: number, longitude: number): boolean {
    return Number.isFinite(latitude) && Math.abs(latitude) <= 90 &&
      Number.isFinite(longitude) && Math.abs(longitude) <= 180;
  }

  private async message(error: unknown, fallback: string): Promise<string> {
    if (!(error instanceof HttpErrorResponse)) return fallback;
    let body = error.error;
    if (body instanceof Blob) {
      try { body = JSON.parse(await body.text()); } catch { return fallback; }
    }
    return body?.detail || body?.message || fallback;
  }
}
