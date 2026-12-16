import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, input, output, signal } from '@angular/core';
import {
  AbstractControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { ImmoStore } from '../../immo-store';
import { AuthSessionService } from '../../auth-session.service';

const passwordsMatch = (control: AbstractControl): ValidationErrors | null => {
  const password = control.get('password')?.value;
  const confirmation = control.get('confirmPassword')?.value;

  return password === confirmation ? null : { passwordsMismatch: true };
};

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule],
  templateUrl: './login.component.html',
  styleUrl: './login.component.scss',
})
export class LoginComponent {
  readonly store = inject(ImmoStore);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly session = inject(AuthSessionService);

  readonly authMode = signal<'login' | 'register' | 'forgot'>('login');
  readonly resetToken = input('');
  readonly passwordResetCompleted = input(false);
  readonly resetClosed = output<boolean>();
  readonly mode = computed(() => this.resetToken() ? 'reset' : this.authMode());
  readonly resetError = signal('');
  readonly resetNotice = signal('');
  readonly isResetting = signal(false);
  readonly loginError = signal('');
  readonly registerError = signal('');
  readonly registerMessage = signal('');
  readonly isLoggingIn = signal(false);
  readonly isRegistering = signal(false);

  readonly loginForm = this.fb.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
  });

  readonly forgotForm = this.fb.group({
    email: ['', [Validators.required, Validators.email, Validators.maxLength(255)]],
  });

  readonly resetForm = this.fb.group(
    {
      password: ['', [Validators.required, Validators.minLength(12)]],
      confirmPassword: ['', Validators.required],
    },
    { validators: passwordsMatch },
  );

  readonly registerForm = this.fb.group(
    {
      username: [
        '',
        [
          Validators.required,
          Validators.minLength(3),
          Validators.maxLength(30),
          Validators.pattern(/^[\p{L}0-9._-]+$/u),
        ],
      ],
      firstName: ['', Validators.required],
      lastName: ['', Validators.required],
      phone: ['', Validators.required],
      email: ['', [Validators.required, Validators.email]],
      birthDate: ['', Validators.required],
      password: ['', [Validators.required, Validators.minLength(6)]],
      confirmPassword: ['', Validators.required],
    },
    { validators: passwordsMatch },
  );

  async login(): Promise<void> {
    if (this.isLoggingIn()) {
      return;
    }

    if (this.loginForm.invalid) {
      this.loginForm.markAllAsTouched();
      this.loginError.set('Renseigne un email valide et ton mot de passe.');
      return;
    }

    const credentials = this.loginForm.getRawValue();

    this.isLoggingIn.set(true);
    this.loginError.set('');

    try {
      if (!(await this.store.login(credentials.email, credentials.password))) {
        this.loginError.set('Identifiants incorrects ou compte non actif.');
      }
    } finally {
      this.isLoggingIn.set(false);
    }
  }

  async register(): Promise<void> {
    if (this.isRegistering()) {
      return;
    }

    if (this.registerForm.invalid) {
      this.registerForm.markAllAsTouched();
      if (this.registerForm.hasError('passwordsMismatch')) {
        this.registerError.set('Les deux mots de passe ne correspondent pas.');
        return;
      }
      this.registerError.set(
        'Complète tous les champs avec un pseudo unique, un email valide et un mot de passe de 6 caractères minimum, puis confirme-le.',
      );
      return;
    }

    this.isRegistering.set(true);
    this.registerError.set('');
    this.registerMessage.set('');

    try {
      const registration = this.registerForm.getRawValue();
      const user = await this.store.register({
        username: registration.username,
        firstName: registration.firstName,
        lastName: registration.lastName,
        phone: registration.phone,
        email: registration.email,
        birthDate: registration.birthDate,
        password: registration.password,
      });
      this.registerMessage.set(
        `Compte ${user.username || user.name} créé avec succès. Connecte-toi maintenant avec ton email et ton mot de passe.`,
      );
      this.loginForm.patchValue({ email: user.email, password: '' });
      this.registerForm.reset({
        username: '',
        firstName: '',
        lastName: '',
        phone: '',
        email: '',
        birthDate: '',
        password: '',
        confirmPassword: '',
      });
      this.authMode.set('login');
    } catch (error) {
      this.registerError.set(this.registrationErrorMessage(error));
    } finally {
      this.isRegistering.set(false);
    }
  }

  openForgot(): void {
    this.forgotForm.controls.email.setValue(this.loginForm.controls.email.value);
    this.setMode('forgot');
  }

  async requestReset(): Promise<void> {
    if (this.isResetting()) return;
    this.resetError.set('');
    this.resetNotice.set('');
    if (this.forgotForm.invalid) {
      this.resetError.set('Renseigne une adresse e-mail valide.');
      return;
    }
    this.isResetting.set(true);
    try {
      await this.session.requestPasswordReset(this.forgotForm.controls.email.value.trim());
      this.resetNotice.set(
        'Si cette adresse correspond à un compte actif, tu recevras un lien de réinitialisation par e-mail.',
      );
    } catch {
      this.resetError.set('Impossible d’envoyer la demande pour le moment. Réessaie dans un instant.');
    } finally {
      this.isResetting.set(false);
    }
  }

  async completeReset(): Promise<void> {
    if (this.isResetting()) return;
    this.resetError.set('');
    if (this.resetForm.invalid) {
      this.resetError.set(this.resetForm.hasError('passwordsMismatch')
        ? 'Les deux mots de passe doivent être identiques.'
        : 'Choisis un mot de passe d’au moins 12 caractères.');
      return;
    }
    const password = this.resetForm.controls.password.value;
    if (new TextEncoder().encode(password).length > 72) {
      this.resetError.set('Le mot de passe est trop long. Raccourcis-le ou utilise moins de caractères spéciaux.');
      return;
    }
    this.isResetting.set(true);
    try {
      await this.session.completePasswordReset(this.resetToken(), password);
      this.resetForm.reset();
      this.resetClosed.emit(true);
    } catch (error) {
      this.resetError.set(error instanceof HttpErrorResponse && error.status === 400
        ? 'Ce lien est invalide, expiré ou déjà utilisé. Demande un nouveau lien.'
        : 'Le serveur est indisponible. Réessaie dans un instant.');
    } finally {
      this.isResetting.set(false);
    }
  }

  setMode(mode: 'login' | 'register' | 'forgot'): void {
    this.authMode.set(mode);
    this.loginError.set('');
    this.registerError.set('');
    this.registerMessage.set('');
    this.resetError.set('');
    this.resetNotice.set('');
  }

  private registrationErrorMessage(error: unknown): string {
    const status =
      typeof error === 'object' && error !== null && 'status' in error
        ? Number((error as { status: unknown }).status)
        : 0;

    if (status === 0) {
      return 'Serveur indisponible';
    }

    if (status === 409) {
      return 'Un compte existe déjà avec cet email ou ce nom d’utilisateur.';
    }

    return 'Impossible de créer ce compte. Vérifie les informations puis réessaie.';
  }
}
