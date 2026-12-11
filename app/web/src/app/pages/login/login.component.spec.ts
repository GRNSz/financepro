import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { LoginComponent } from './login.component';
import { AuthService } from '../../core/auth.service';

function setup(overrides: Partial<Record<keyof AuthService, unknown>> = {}) {
  const auth = {
    user: signal(null),
    signInWithGoogle: vi.fn(async () => undefined),
    signInWithEmail: vi.fn(async () => undefined),
    signUpWithEmail: vi.fn(async () => undefined),
    ...overrides,
  };
  TestBed.configureTestingModule({
    imports: [LoginComponent],
    providers: [provideRouter([]), { provide: AuthService, useValue: auth }],
  });
  const fixture = TestBed.createComponent(LoginComponent);
  const router = TestBed.inject(Router);
  const nav = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const type = (sel: string, value: string) => {
    const input = el.querySelector<HTMLInputElement>(sel)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  return { fixture, el, auth, nav, type };
}

describe('LoginComponent', () => {
  it('shows the Google button and the email/password form with visible labels', () => {
    const { el } = setup();
    expect(el.textContent).toContain('Continuar com Google');
    expect(el.querySelector('label[for="email"]')?.textContent).toContain('E-mail');
    expect(el.querySelector('label[for="password"]')?.textContent).toContain('Senha');
  });

  it('keeps the submit button disabled while the email is invalid', () => {
    const { el, type } = setup();
    const submit = () => el.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    type('#email', 'nao-e-email');
    type('#password', '123456');
    expect(submit().disabled).toBe(true);
    type('#email', 'ana@exemplo.com');
    expect(submit().disabled).toBe(false);
  });

  it('shows a generic credential error (role=alert) that does not reveal whether the email exists', async () => {
    const { fixture, el, type } = setup({ signInWithEmail: vi.fn(async () => { throw { code: 'auth/invalid-credential' }; }) });
    type('#email', 'ana@exemplo.com');
    type('#password', 'errada1');
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    fixture.detectChanges();
    const alert = el.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain('E-mail ou senha incorretos.');
  });

  it('navigates to / after a successful login', async () => {
    const { fixture, el, nav, type, auth } = setup();
    type('#email', 'ana@exemplo.com');
    type('#password', 'certa123');
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    expect(auth.signInWithEmail).toHaveBeenCalledWith('ana@exemplo.com', 'certa123');
    expect(nav).toHaveBeenCalledWith('/');
  });

  it('switches to sign-up and requires 6+ characters', async () => {
    const { fixture, el, type, auth } = setup();
    el.querySelector<HTMLButtonElement>('[data-test="toggle-mode"]')!.click();
    fixture.detectChanges();
    expect(el.querySelector<HTMLButtonElement>('button[type="submit"]')!.textContent).toContain('Criar conta');
    type('#email', 'ana@exemplo.com');
    type('#password', '123');
    expect(el.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(true);
    type('#password', '123456');
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    expect(auth.signUpWithEmail).toHaveBeenCalledWith('ana@exemplo.com', '123456');
  });

  it('signs in with Google and navigates home', async () => {
    const { fixture, el, nav, auth } = setup();
    el.querySelector<HTMLButtonElement>('[data-test="google"]')!.click();
    await fixture.whenStable();
    expect(auth.signInWithGoogle).toHaveBeenCalled();
    expect(nav).toHaveBeenCalledWith('/');
  });
});
