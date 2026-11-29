import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { ImmoStore } from '../../immo-store';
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

  beforeEach(async () => {
    register.mockClear();

    await TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [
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
