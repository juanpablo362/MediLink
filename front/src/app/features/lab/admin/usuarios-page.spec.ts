import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';

import { apiUrl } from '@core/api/api-url';
import UsuariosPage from './usuarios-page';

describe('Administración de usuarios', () => {
  it('envía la contraseña inicial exacta y permite reintentar después de un conflicto', async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]), MessageService],
    });
    const http = TestBed.inject(HttpTestingController);
    const page = TestBed.runInInjectionContext(() => new UsuariosPage());
    page['abrir'](null);
    page['form'].patchValue({ nombre: 'Personal', usuario: 'personal', correo: 'lab@example.test' });
    expect(page['form'].invalid).toBe(true);
    const contrasena = ' una clave de prueba ';
    page['form'].patchValue({ contrasena });
    const intento = page['guardar']();
    const request = http.expectOne(apiUrl('usuarios'));
    expect(request.request.method).toBe('POST');
    expect(request.request.body.contrasena).toBe(contrasena);
    request.flush({ title: 'Usuario duplicado' }, { status: 409, statusText: 'Conflict' });
    await intento;
    expect(page['guardando']()).toBe(false);
    expect(page['dialogo']()).toBe(true);
    expect(page['form'].controls.contrasena.value).toBe(contrasena);

    page['abrir']({ id: 'u1', nombre: 'Personal', usuario: 'personal', correo: 'lab@example.test', activo: true, rol: 'lab' });
    expect(page['form'].valid).toBe(true);
    const edicion = page['guardar']();
    const put = http.expectOne(apiUrl('usuarios/u1'));
    expect(put.request.method).toBe('PUT');
    expect(put.request.body.contrasena).toBeNull();
    put.flush({ ...put.request.body, id: 'u1' });
    await edicion;
    expect(page['dialogo']()).toBe(false);
    http.verify();
  });
});
