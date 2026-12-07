import { apiUrl } from '@core/api/api-url';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { tokenMedico } from '@core/api/testing/medico-fixtures';
import { apiAuthInterceptor } from './api-auth.interceptor';
import { MedicoSessionService } from './medico-session.service';

describe('interceptor de autenticación médica', () => {
  let client: HttpClient;
  let http: HttpTestingController;
  let session: MedicoSessionService;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([apiAuthInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    client = TestBed.inject(HttpClient);
    http = TestBed.inject(HttpTestingController);
    session = TestBed.inject(MedicoSessionService);
    session.iniciar(tokenMedico());
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  });
  afterEach(() => {
    http.verify();
    TestBed.resetTestingModule();
    sessionStorage.clear();
  });

  it('envía el bearer solo a la API y no al login ni a servidores externos', () => {
    client.get(apiUrl('ordenes')).subscribe();
    const own = http.expectOne(apiUrl('ordenes'));
    expect(own.request.headers.get('Authorization')).toBe('Bearer test-token.signature');
    own.flush({});
    for (const url of [
      apiUrl('auth/login'),
      'https://example.test/archivo.pdf',
      '/api/v10/archivo',
    ]) {
      client.get(url).subscribe();
      const other = http.expectOne(url);
      expect(other.request.headers.has('Authorization')).toBe(false);
      other.flush({});
    }
  });

  it('cierra la sesión cuando la API rechaza un token y conserva la sesión ante un 403', () => {
    client.get(apiUrl('usuarios')).subscribe({ error: () => undefined });
    http.expectOne(apiUrl('usuarios')).flush({}, { status: 403, statusText: 'Forbidden' });
    expect(session.sesion()).not.toBeNull();
    client.get(apiUrl('ordenes')).subscribe({ error: () => undefined });
    http.expectOne(apiUrl('ordenes')).flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(session.sesion()).toBeNull();
    expect(TestBed.inject(Router).navigate).toHaveBeenCalledOnce();
  });

  it('un 401 externo no cierra la sesión médica', () => {
    client.get('https://example.test/archivo').subscribe({ error: () => undefined });
    http
      .expectOne('https://example.test/archivo')
      .flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(session.sesion()).not.toBeNull();
    expect(TestBed.inject(Router).navigate).not.toHaveBeenCalled();
  });
});
