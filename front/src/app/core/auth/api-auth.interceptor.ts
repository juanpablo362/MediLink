import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';

import { apiUrl, esUrlApi } from '@core/api/api-url';
import { MedicoSessionService } from './medico-session.service';

export const apiAuthInterceptor: HttpInterceptorFn = (request, next) => {
  if (!esUrlApi(request.url) || request.url === apiUrl('auth/login')) return next(request);
  const session = inject(MedicoSessionService);
  const token = session.token();
  const authorized =
    token && !request.headers.has('Authorization')
      ? request.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
      : request;
  return next(authorized).pipe(
    catchError((error: unknown) => {
      if (
        error instanceof HttpErrorResponse &&
        error.status === 401 &&
        token &&
        session.token() === token
      )
        session.expirar();
      return throwError(() => error);
    }),
  );
};
