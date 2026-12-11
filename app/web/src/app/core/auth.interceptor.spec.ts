import { environment } from '../../environments/environment';
import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { authInterceptor } from './auth.interceptor';
import { AuthService } from './auth.service';

describe('authInterceptor', () => {
  let http: HttpClient;
  let ctrl: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { getIdToken: async () => 'tok123' } },
      ],
    });
    http = TestBed.inject(HttpClient);
    ctrl = TestBed.inject(HttpTestingController);
  });

  it('adds the Bearer token to /api calls', async () => {
    http.get(`${environment.apiBase}/me`).subscribe();
    await new Promise((r) => setTimeout(r));
    const req = ctrl.expectOne(`${environment.apiBase}/me`);
    expect(req.request.headers.get('Authorization')).toBe('Bearer tok123');
  });

  it('does NOT add the token to other origins', async () => {
    http.get('https://outro.site/x').subscribe();
    await new Promise((r) => setTimeout(r));
    const req = ctrl.expectOne('https://outro.site/x');
    expect(req.request.headers.has('Authorization')).toBe(false);
  });
});
