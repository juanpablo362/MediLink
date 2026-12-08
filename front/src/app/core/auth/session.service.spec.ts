import { apiUrl } from '@core/api/api-url';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { tokenMedico } from '@core/api/testing/medico-fixtures';
import { apiAuthInterceptor } from './api-auth.interceptor';
import { MEDICO_STORAGE_KEY, MedicoSessionService } from './medico-session.service';
import { SessionService } from './session.service';

describe('inicio de sesión con la API', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([apiAuthInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => {
    http.verify();
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    sessionStorage.clear();
    vi.useRealTimers();
  });

  it('valida la contraseña en el backend y restaura la identidad de la respuesta', async () => {
    const session = TestBed.inject(SessionService);
    const login = session.acceder('  medico.demo  ', 'contrasena-real');
    const request = http.expectOne(apiUrl('auth/login'));
    expect(request.request.body).toEqual({
      usuario: 'medico.demo',
      contrasena: 'contrasena-real',
    });
    expect(request.request.headers.has('Authorization')).toBe(false);
    request.flush(tokenMedico());
    expect(await login).toEqual({ ok: true, tipo: 'medico', sucursales: [] });
    expect(session.medico()).toEqual({
      tipo: 'medico',
      medicoId: 'medico-1',
      nombre: 'Dra. Pruebas',
    });
    expect(session.lab()).toBeNull();
    expect(sessionStorage.getItem(MEDICO_STORAGE_KEY)).toContain('test-token.signature');
  });

  it('rechaza las credenciales incorrectas incluso si el médico existe en los datos simulados', async () => {
    const session = TestBed.inject(SessionService);
    const login = session.acceder('emarquez', 'cualquier-clave');
    http
      .expectOne(apiUrl('auth/login'))
      .flush(
        { title: 'Usuario o contraseña incorrectos.' },
        { status: 401, statusText: 'Unauthorized' },
      );
    expect((await login).ok).toBe(false);
    expect(session.medico()).toBeNull();
    expect(sessionStorage.getItem(MEDICO_STORAGE_KEY)).toBeNull();
  });

  it('espera la selección de una sucursal asignada antes de iniciar la sesión de laboratorio', async () => {
    const session = TestBed.inject(SessionService);
    const sucursales = [
      { id: 'norte', nombre: 'Norte', direccion: '', telefono: '', usuarioIds: ['lab-1'] },
      { id: 'sur', nombre: 'Sur', direccion: '', telefono: '', usuarioIds: ['lab-1'] },
    ];
    const login = session.acceder('laboratorio', 'contrasena-real');
    const request = http.expectOne(apiUrl('auth/login'));
    expect(request.request.body).toEqual({ usuario: 'laboratorio', contrasena: 'contrasena-real' });
    request.flush({
      ...tokenMedico(),
      sesion: { id: 'lab-1', nombre: 'Laboratorio', tipo: 'lab', rol: 'lab', sucursales },
    });

    expect(await login).toEqual({ ok: true, tipo: 'lab', sucursales });
    expect(session.sesion()).toBeNull();
    session.elegirSucursal('otra');
    expect(session.sesion()).toBeNull();
    session.elegirSucursal('sur');
    expect(session.lab()?.sucursalId).toBe('sur');
  });

  it('permite una sesión en memoria si el navegador bloquea el almacenamiento', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Storage blocked');
    });
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new DOMException('Storage blocked');
    });
    const session = TestBed.inject(SessionService);
    const login = session.acceder('medico.demo', 'contrasena-real');
    http.expectOne(apiUrl('auth/login')).flush(tokenMedico());
    expect((await login).ok).toBe(true);
    expect(session.medico()?.medicoId).toBe('medico-1');
  });

  it('informa un fallo de conexión sin iniciar una sesión simulada', async () => {
    const session = TestBed.inject(SessionService);
    const login = session.acceder('medico.demo', 'contrasena-real');
    http.expectOne(apiUrl('auth/login')).error(new ProgressEvent('error'));
    const result = await login;
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.mensaje).toContain('No se pudo conectar');
    expect(session.sesion()).toBeNull();
  });

  it('descarta las sesiones médicas antiguas que no tenían token', () => {
    sessionStorage.setItem(
      'medilink.sesion',
      JSON.stringify({ tipo: 'medico', medicoId: 'm1', nombre: 'Médico simulado' }),
    );
    expect(TestBed.inject(SessionService).medico()).toBeNull();
    expect(sessionStorage.getItem('medilink.sesion')).toBeNull();
  });

  it('restaura una sesión vigente después de recargar y descarta una vencida', () => {
    const token = tokenMedico();
    sessionStorage.setItem(
      MEDICO_STORAGE_KEY,
      JSON.stringify({
        medicoId: token.sesion.id,
        nombre: token.sesion.nombre,
        accessToken: token.accessToken,
        expira: token.expira,
      }),
    );
    const store = TestBed.inject(MedicoSessionService);
    expect(store.sesion()?.medicoId).toBe(token.sesion.id);
    expect(store.token()).toBe(token.accessToken);
    store.limpiar();
    TestBed.resetTestingModule();
    sessionStorage.setItem(
      MEDICO_STORAGE_KEY,
      JSON.stringify({
        medicoId: 'id',
        nombre: 'Vencida',
        accessToken: 'viejo',
        expira: '2020-01-01T00:00:00Z',
      }),
    );
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    expect(TestBed.inject(MedicoSessionService).sesion()).toBeNull();
    expect(sessionStorage.getItem(MEDICO_STORAGE_KEY)).toBeNull();
  });

  it('limpia la sesión y solicita un nuevo acceso al vencer el token', () => {
    vi.useFakeTimers();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const store = TestBed.inject(MedicoSessionService);
    store.iniciar({ ...tokenMedico(), expira: new Date(Date.now() + 1000).toISOString() });
    vi.advanceTimersByTime(1001);
    expect(store.sesion()).toBeNull();
    expect(sessionStorage.getItem(MEDICO_STORAGE_KEY)).toBeNull();
    expect(navigate).toHaveBeenCalledWith(['/sesion-cerrada'], {
      queryParams: { perfil: 'medico', motivo: 'expirada' },
    });
  });

  it('cierra la sesión local y revoca el token en el servidor', async () => {
    const session = TestBed.inject(SessionService);
    const login = session.acceder('medico.demo', 'contrasena-real');
    http.expectOne(apiUrl('auth/login')).flush(tokenMedico());
    await login;
    session.cerrarSesion();
    expect(session.sesion()).toBeNull();
    expect(sessionStorage.getItem(MEDICO_STORAGE_KEY)).toBeNull();
    const logout = http.expectOne(apiUrl('auth/logout'));
    expect(logout.request.method).toBe('POST');
    expect(logout.request.headers.get('Authorization')).toBe('Bearer test-token.signature');
    logout.flush(null, { status: 204, statusText: 'No Content' });
  });
});
