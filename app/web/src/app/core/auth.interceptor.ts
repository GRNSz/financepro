import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { from, switchMap } from 'rxjs';
import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';

/** Anexa o ID token somente às chamadas da nossa API — nunca a outras origens. */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const isOurApi = req.url === environment.apiBase || req.url.startsWith(`${environment.apiBase}/`);
  if (!isOurApi) return next(req);
  const auth = inject(AuthService);
  return from(auth.getIdToken()).pipe(
    switchMap((token) => next(token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req)),
  );
};
