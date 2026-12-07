import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { apiUrl } from '@core/api/api-url';
import PacienteResultadosPage from './paciente-resultados-page';

describe('Resultados por enlace sin sesión', () => {
  const token = 'a'.repeat(43);

  function abrir() {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const fixture = TestBed.createComponent(PacienteResultadosPage);
    fixture.componentRef.setInput('token', token);
    fixture.detectChanges();
    TestBed.tick();
    const http = TestBed.inject(HttpTestingController);
    http.expectOne(apiUrl('resultados/contacto')).flush({ nombre: 'Laboratorio', correo: '', telefono: '' });
    return { fixture, http, consulta: http.expectOne(apiUrl(`resultados/${token}`)) };
  }

  it('muestra las órdenes devueltas por el enlace y los archivos originales de cada estudio', async () => {
    const { fixture, http, consulta } = abrir();
    consulta.flush({
      estado: 'ok', pacienteNombre: 'Paciente de prueba', expira: '2027-01-01T12:00:00Z',
      ordenes: [{
        id: 'orden-1', folio: 47, estado: 'cerrada', fechaEntrega: '2026-12-01',
        estudios: [{
          estudioId: 'estudio-1', nombre: 'Imagen de prueba', clave: 'IMG', dicom: true,
          adjuntos: [
            { id: 'pdf-1', nombre: 'informe.pdf', tipo: 'pdf' },
            { id: 'dicom-1', nombre: 'imagen.dcm', tipo: 'dicom' },
          ],
        }],
      }],
    });
    await fixture.whenStable();
    fixture.detectChanges();
    const pagina: HTMLElement = fixture.nativeElement;
    expect(pagina.textContent).toContain('Paciente de prueba');
    expect(pagina.textContent).toContain('Imagen de prueba');
    expect(pagina.textContent).toContain('1 orden lista');
    expect(Array.from(pagina.querySelectorAll('a[download]'), a => a.getAttribute('href'))).toEqual([
      apiUrl(`resultados/${token}/archivos/pdf-1`), apiUrl(`resultados/${token}/archivos/dicom-1`),
    ]);
    http.verify();
  });

  it('distingue un enlace vencido de uno sin órdenes liberadas', async () => {
    const { fixture, http, consulta } = abrir();
    consulta.flush({}, { status: 410, statusText: 'Gone' });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Este enlace ya no está vigente');
    expect(fixture.nativeElement.textContent).not.toContain('sin órdenes');
    http.verify();
  });
});
