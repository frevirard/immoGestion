import { DOCUMENT } from '@angular/common';
import { afterNextRender, Component, computed, ElementRef, inject, Injectable, input, signal, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ImmoStore } from '../immo-store';
import { managementPaths, portalPaths } from '../navigation-paths';
import { LucideIconComponent } from './lucide-icon.component';

type GuideStep = 'intro' | 'return';

@Injectable({ providedIn: 'root' })
class WorkspaceGuide {
  private readonly browser = inject(DOCUMENT).defaultView;
  private readonly completed = new Set<string>();
  private tryingSwitchFor?: string;

  stepFor(userId: string): GuideStep | null {
    if (this.completed.has(userId)) return null;
    try {
      if (this.browser?.localStorage.getItem(this.storageKey(userId))) return null;
    } catch {
      // The guide still works for the current session when storage is disabled.
    }
    return this.tryingSwitchFor === userId ? 'return' : 'intro';
  }

  trySwitch(userId: string): void {
    this.tryingSwitchFor = userId;
  }

  cancelSwitch(userId: string): void {
    if (this.tryingSwitchFor === userId) this.tryingSwitchFor = undefined;
  }

  finish(userId: string): void {
    this.cancelSwitch(userId);
    this.completed.add(userId);
    try {
      this.browser?.localStorage.setItem(this.storageKey(userId), '1');
    } catch {
      // The session keeps the dismissal in memory.
    }
  }

  private storageKey(userId: string): string {
    return `togo-habitat:workspace-guide:v1:${userId}`;
  }
}

@Component({
  selector: 'app-workspace-switcher',
  imports: [LucideIconComponent, RouterLink],
  template: `
    @if (canSwitch()) {
      <a class="secondary-button workspace-link" [routerLink]="destination()"
        [attr.aria-label]="destinationLabel()" [attr.title]="destinationLabel()">
        <app-lucide-icon name="arrow-left-right" />
        {{ buttonLabel() }}
      </a>

      <dialog #guideDialog aria-labelledby="workspace-guide-title" aria-describedby="workspace-guide-description"
        (cancel)="dismiss($event)">
        <span class="guide-icon"><app-lucide-icon name="arrow-left-right" /></span>
        <h2 id="workspace-guide-title">{{ step() === 'return' ? 'Tu as changé d’espace' : 'Deux espaces, un seul compte' }}</h2>
        <p id="workspace-guide-description">
          @if (step() === 'return') {
            Pour revenir, clique sur « {{ buttonLabel() }} » en haut de l’écran, à côté du menu.
          } @else {
            L’espace Annonces te donne accès à la même interface que les autres utilisateurs.
            L’espace Gestion te permet de gérer la location avec les droits de ton compte.
            Le bouton « {{ buttonLabel() }} », à côté du menu, te permet de passer de l’un à l’autre sans te déconnecter.
          }
        </p>
        @if (navigationFailed()) {
          <p role="alert">Impossible de changer d’espace. Tu peux réessayer.</p>
        }
        <div class="guide-actions">
          @if (step() !== 'return') {
            <button type="button" class="secondary-button" (click)="dismiss()" [disabled]="switching()">Passer</button>
          }
          <button type="button" class="primary-button" autofocus [disabled]="switching()"
            (click)="step() === 'return' ? dismiss() : demonstrate()">
            {{ step() === 'return' ? 'Terminer' : 'Essayer la bascule' }}
          </button>
        </div>
      </dialog>
    }
  `,
  styles: `
    .workspace-link {
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      padding-inline: 0.65rem;
      white-space: nowrap;
      text-decoration: none;
      color: var(--brand-800);
      background: var(--brand-50);
    }

    .workspace-link:focus-visible {
      outline: 2px solid var(--brand-600);
      outline-offset: 2px;
    }

    dialog {
      width: min(28rem, calc(100vw - 2rem));
      max-height: calc(100dvh - 2rem);
      margin: auto;
      padding: clamp(1rem, 5vw, 1.5rem);
      border: 1px solid var(--border);
      border-radius: var(--radius-xl);
      background: var(--surface);
      color: var(--text-strong);
      box-shadow: var(--shadow-pop);
    }

    dialog::backdrop {
      background: rgb(26 39 48 / 55%);
    }

    .guide-icon {
      display: inline-grid;
      place-items: center;
      width: 2.5rem;
      height: 2.5rem;
      border-radius: var(--radius-md);
      background: var(--brand-50);
      color: var(--brand-700);
    }

    h2 {
      margin: 0.75rem 0 0.5rem;
      font-size: 1.35rem;
    }

    p {
      margin: 0;
      color: var(--text);
      line-height: 1.5;
    }

    p[role="alert"] {
      margin-top: 0.5rem;
      color: var(--danger);
    }

    .guide-actions {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: 0.5rem;
      margin-top: 1.25rem;
    }
  `,
})
export class WorkspaceSwitcherComponent {
  readonly area = input.required<'management' | 'portal'>();
  private readonly store = inject(ImmoStore);
  private readonly router = inject(Router);
  private readonly guide = inject(WorkspaceGuide);
  private readonly dialog = viewChild<ElementRef<HTMLDialogElement>>('guideDialog');

  readonly canSwitch = computed(() => {
    const role = this.store.currentUser()?.role;
    return role === 'ADMIN' || role === 'MANAGER';
  });
  readonly destination = computed(() => this.area() === 'management'
    ? ['/espace', portalPaths.home]
    : ['/gestion', managementPaths.dashboard]);
  readonly buttonLabel = computed(() => this.area() === 'management' ? 'Annonces' : 'Gestion');
  readonly destinationLabel = computed(() => this.area() === 'management'
    ? 'Accéder à l’espace utilisateur'
    : 'Accéder à l’espace de gestion');
  readonly step = signal<GuideStep | null>(null);
  readonly switching = signal(false);
  readonly navigationFailed = signal(false);

  constructor() {
    afterNextRender(() => {
      const userId = this.store.currentUser()?.id;
      if (!userId || !this.canSwitch()) return;
      this.step.set(this.guide.stepFor(userId));
      if (this.step()) this.dialog()?.nativeElement.showModal?.();
    });
  }

  async demonstrate(): Promise<void> {
    const userId = this.store.currentUser()?.id;
    if (!userId || this.switching()) return;
    this.switching.set(true);
    this.navigationFailed.set(false);
    this.guide.trySwitch(userId);
    try {
      if (await this.router.navigate(this.destination())) return;
    } catch {
      // Keep the guide open so the user can retry.
    }
    this.guide.cancelSwitch(userId);
    this.switching.set(false);
    this.navigationFailed.set(true);
  }

  dismiss(event?: Event): void {
    event?.preventDefault();
    if (this.switching()) return;
    const userId = this.store.currentUser()?.id;
    if (userId) this.guide.finish(userId);
    this.dialog()?.nativeElement.close?.();
    this.step.set(null);
  }
}
