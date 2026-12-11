import { TestBed } from '@angular/core/testing';
import { Router, UrlTree, provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { authGuard } from './auth.guard';
import { AuthService } from './auth.service';

function setup(user: unknown) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: AuthService, useValue: { user: signal(user), whenReady: async () => undefined } },
    ],
  });
  return TestBed.runInInjectionContext(() => authGuard({} as any, {} as any));
}

describe('authGuard', () => {
  it('redirects to /entrar without a user', async () => {
    const result = await setup(null);
    expect(result).toBeInstanceOf(UrlTree);
    expect(TestBed.inject(Router).serializeUrl(result as UrlTree)).toBe('/entrar');
  });

  it('allows navigation with a user', async () => {
    expect(await setup({ uid: 'u1' })).toBe(true);
  });
});
