import { Component, OnInit, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ImmoApiService } from '../../immo-api.service';
import { WhatsAppMessage, WhatsAppSettings } from '../../models';
import { TablePaginationComponent, TableSortHeaderComponent, TableView } from '../table-view';

@Component({
  selector: 'app-whatsapp-settings',
  imports: [TablePaginationComponent, TableSortHeaderComponent],
  templateUrl: './whatsapp-settings.component.html',
  styleUrl: './whatsapp-settings.component.scss',
})
export class WhatsAppSettingsComponent implements OnInit {
  private readonly api = inject(ImmoApiService);
  readonly settings = signal<WhatsAppSettings | null>(null);
  readonly messages = signal<WhatsAppMessage[]>([]);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly labels: Record<WhatsAppMessage['status'], string> = {
    QUEUED: 'En attente',
    SENDING: 'En cours',
    ACCEPTED: 'Accepté par WasenderAPI',
    SIMULATED: 'Simulé',
    INVALID_RECIPIENT: 'Numéro invalide',
    FAILED: 'Échec',
  };
  readonly historyTable = new TableView(() => this.messages(), {
    'Date': (message) => message.createdAt,
    'Destinataire': (message) => message.recipientName,
    'Numéro': (message) => message.phone,
    'Statut': (message) => this.labels[message.status],
    'Message': (message) => message.text,
  });
  private readonly dateFormat = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' });

  ngOnInit(): void {
    void this.refresh();
  }

  async refresh(): Promise<void> {
    if (this.loading()) return;
    this.loading.set(true);
    this.error.set('');
    try {
      const [settings, messages] = await Promise.all([
        firstValueFrom(this.api.getWhatsAppSettings()),
        firstValueFrom(this.api.getWhatsAppMessages()),
      ]);
      this.settings.set(settings);
      this.messages.set(messages);
    } catch {
      this.error.set('Impossible de charger le paramétrage et l’historique WhatsApp.');
    } finally {
      this.loading.set(false);
    }
  }

  async changeMode(input: HTMLInputElement): Promise<void> {
    if (this.saving()) return;
    this.saving.set(true);
    this.error.set('');
    try {
      this.settings.set(await firstValueFrom(this.api.setWhatsAppEnabled(input.checked)));
    } catch {
      input.checked = this.settings()?.enabled ?? false;
      this.error.set('Impossible de modifier le mode d’envoi WhatsApp.');
    } finally {
      this.saving.set(false);
    }
  }

  formatDate(date: string): string {
    return this.dateFormat.format(new Date(date));
  }
}
