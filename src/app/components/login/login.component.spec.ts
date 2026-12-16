import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { ImmoStore } from '../../immo-store';
import { AuthSessionService } from '../../auth-session.service';
import { User } from '../../models';
import { LoginComponent } from './login.component';

describe('LoginComponent', () => {
  const createdUser: User = {
    id: 'usr-test',
    name: 'Afi Mensah',
    username: 'afi_mensah',
    firstName: 'Afi',
    lastName: 'Mensah',
    email: 'afi@example.com',
    phone: '+22890000000',
    birthDate: '1995-05-10',
    role: 'USER',
    status: 'ACTIVE',
  };

  const register = vi.fn().mockResolvedValue(createdUser);
  const requestPasswordReset = vi.fn().mockResolvedValue(undefined);
  const completePasswordReset = vi.fn().mockResolvedValue(undefined);

  beforeEach(async () => {
    register.mockClear();
    requestPasswordReset.mockClear();
    completePasswordReset.mockClear();

    await TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [
        { provide: AuthSessionService, useValue: { requestPasswordReset, completePasswordReset } },
        {
          provide: ImmoStore,
          useValue: {
            apiError: signal(''),
            register,
            login: vi.fn(),
          },
        },
      ],
    }).compileComponents();
  });

  it('reprend l’adresse saisie et demande un lien de réinitialisation', async () => {
    const component = TestBed.createComponent(LoginComponent).componentInstance;
    component.loginForm.controls.email.setValue(createdUser.email);
    component.openForgot();
    await component.requestReset();

    expect(requestPasswordReset).toHaveBeenCalledWith(createdUser.email);
    expect(component.resetNotice()).toContain('par e-mail');
  });

  it('confirme le nouveau mot de passe puis ferme le parcours', async () => {
    const fixture = TestBed.createComponent(LoginComponent);
    const component = fixture.componentInstance;
    const token = 'A'.repeat(43);
    const password = 'nouveau-secret-local';
    fixture.componentRef.setInput('resetToken', token);
    const closed = vi.fn();
    component.resetClosed.subscribe(closed);
    component.resetForm.setValue({ password, confirmPassword: password });

    await component.completeReset();

    expect(completePasswordReset).toHaveBeenCalledWith(token, password);
    expect(closed).toHaveBeenCalledWith(true);
    expect(component.resetForm.controls.password.value).toBe('');
  });

  it('refuse une confirmation de mot de passe différente', async () => {
    const fixture = TestBed.createComponent(LoginComponent);
    const component = fixture.componentInstance;
    component.setMode('register');
    component.registerForm.setValue({
      username: 'afi_mensah',
      firstName: 'Afi',
      lastName: 'Mensah',
      phone: '+22890000000',
      email: 'afi@example.com',
      birthDate: '1995-05-10',
      password: 'secret123',
      confirmPassword: 'autre-secret',
    });

    await component.register();

    expect(register).not.toHaveBeenCalled();
    expect(component.registerError()).toBe('Les deux mots de passe ne correspondent pas.');
  });

  it('revient à la connexion après la création sans connecter le compte', async () => {
    const fixture = TestBed.createComponent(LoginComponent);
    const component = fixture.componentInstance;
    component.setMode('register');
    component.registerForm.setValue({
      username: 'afi_mensah',
      firstName: 'Afi',
      lastName: 'Mensah',
      phone: '+22890000000',
      email: 'afi@example.com',
      birthDate: '1995-05-10',
      password: 'secret123',
      confirmPassword: 'secret123',
    });

    await component.register();

    expect(register).toHaveBeenCalledOnce();
    expect(component.authMode()).toBe('login');
    expect(component.loginForm.getRawValue()).toEqual({
      email: 'afi@example.com',
      password: '',
    });
    expect(component.registerMessage()).toContain('Connecte-toi maintenant');
  });
});
