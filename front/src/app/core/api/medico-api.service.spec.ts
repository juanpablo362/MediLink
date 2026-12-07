import { apiUrl } from '@core/api/api-url';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { apiAuthInterceptor } from '@core/auth/api-auth.interceptor';
import { MedicoSessionService } from '@core/auth/medico-session.service';
import { MedicoApiService } from './medico-api.service';
import { ordenMedico, tokenMedico } from './testing/medico-fixtures';

describe('API del portal médico', () => {
  let api: MedicoApiService;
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
    TestBed.inject(MedicoSessionService).iniciar(tokenMedico());
    api = TestBed.inject(MedicoApiService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => {
    http.verify();
    TestBed.resetTestingModule();
    sessionStorage.clear();
  });

  it('consulta los filtros y la paginación del servidor usando el paciente y los estudios incluidos', async () => {
    const result = firstValueFrom(
      api.listarOrdenes({
        page: 2,
        pageSize: 10,
        q: 'ML-01040',
        estado: 'cerrada',
        desde: '2026-11-01T00:00:00Z',
        hasta: '2026-11-30T23:59:59Z',
      }),
    );
    const request = http.expectOne((r) => r.url === apiUrl('ordenes'));
    expect(request.request.params.get('page')).toBe('2');
    expect(request.request.params.get('pageSize')).toBe('10');
    expect(request.request.params.get('q')).toBe('1040');
    expect(request.request.params.get('estado')).toBe('cerrada');
    expect(request.request.params.get('desde')).toBe('2026-11-01T00:00:00Z');
    expect(request.request.params.get('hasta')).toBe('2026-11-30T23:59:59Z');
    expect(request.request.params.has('sucursalId')).toBe(false);
    request.flush({ items: [ordenMedico()], pageNumber: 2, pageSize: 10, total: 12 });
    const page = await result;
    expect(page.total).toBe(12);
    expect(page.items[0].paciente?.nombre).toBe('Paciente real de API');
    expect(page.items[0].estudiosDetalle[0].nombre).toBe('Estudio de API');
    expect(page.items[0].estudiosDetalle[0].adjuntos).toHaveLength(2);
    expect(page.items[0].medicoNombre).toBe('Dra. Pruebas');
  });

  it('descarga el archivo original como blob por la ruta protegida', async () => {
    const blob = new Blob(['DICOM original'], { type: 'application/dicom' });
    const result = firstValueFrom(api.contenido('orden-1', 'estudio-1', 'archivo-2'));
    const request = http.expectOne(
      apiUrl('ordenes/orden-1/estudios/estudio-1/adjuntos/archivo-2/contenido'),
    );
    expect(request.request.responseType).toBe('blob');
    expect(request.request.headers.get('Authorization')).toBe('Bearer test-token.signature');
    request.flush(blob);
    expect(await result).toBe(blob);
  });
});
