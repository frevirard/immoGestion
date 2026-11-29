import { Component, inject, signal } from '@angular/core';
import {
  AbstractControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { ImmoStore } from '../../immo-store';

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

  readonly authMode = signal<'login' | 'register'>('login');
  readonly loginError = signal('');
  readonly registerError = signal('');
  readonly registerMessage = signal('');
  readonly isLoggingIn = signal(false);
  readonly isRegistering = signal(false);

  readonly loginForm = this.fb.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
  });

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

  setMode(mode: 'login' | 'register'): void {
    this.authMode.set(mode);
    this.loginError.set('');
    this.registerError.set('');
    this.registerMessage.set('');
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
