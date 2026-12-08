import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { apiUrl } from '@core/api/api-url';
import { SessionService } from '@core/auth/session.service';
import PanelPage from './panel-page';

describe('Carga del panel de laboratorio', () => {
  it('distingue datos pendientes, errores y ceros confirmados al cambiar de sucursal', async () => {
    const lab = signal({ tipo: 'lab', usuarioId: 'ana', nombre: 'Ana', sucursalId: 'a', sucursales: [], accessToken: 'prueba' });
    TestBed.configureTestingModule({ providers: [
      provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
      { provide: SessionService, useValue: { lab, sesion: lab, sucursalActual: () => null } },
    ] });
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(PanelPage);
    const panel: HTMLElement = fixture.nativeElement;
    fixture.detectChanges();
    TestBed.tick();
    expect(panel.querySelectorAll('ml-stat-card [data-stat-skeleton]')).toHaveLength(4);
    expect(panel.querySelector('section[aria-label="Resumen"]')?.getAttribute('aria-busy')).toBe('true');
    expect(panel.querySelector('.sr-only[role="status"]')?.textContent).toContain('Cargando resumen');
    expect(panel.textContent).not.toContain('Sin pendientes urgentes');
    const ordenesA = http.expectOne(r => r.url === apiUrl('ordenes'));
    const actividadA = http.expectOne(r => r.url === apiUrl('actividad'));
    const resumenA = http.expectOne(r => r.url === apiUrl('panel'));
    const contestarCatalogos = () => {
      for (const ruta of ['pacientes', 'medicos', 'estudios']) {
        http.expectOne(r => r.url === apiUrl(ruta)).flush({ items: [], total: 0 });
      }
      http.expectOne(apiUrl('institucion')).flush({});
    };
    contestarCatalogos();
    lab.update(s => ({ ...s, sucursalId: 'b' }));
    TestBed.tick();
    expect(ordenesA.cancelled).toBe(true);
    expect(actividadA.cancelled).toBe(true);
    expect(resumenA.cancelled).toBe(true);
    contestarCatalogos();
    http.expectOne(r => r.url === apiUrl('actividad') && r.params.get('sucursalId') === 'b').flush([]);
    http.expectOne(r => r.url === apiUrl('panel') && r.params.get('sucursalId') === 'b')
      .flush({ enProceso: 130, atrasadas: 0, entreganHoy: 0, listasSemana: 0 });
    http.expectOne(r => r.url === apiUrl('ordenes') && r.params.get('sucursalId') === 'b')
      .flush({}, { status: 503, statusText: 'Unavailable' });
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(panel.textContent).toContain('No se pudo cargar');
    });
    expect(panel.textContent).not.toContain('Sin pendientes urgentes');

    panel.querySelector<HTMLButtonElement>('ml-carga-laboratorio button')!.click();
    TestBed.tick();
    http.expectOne(r => r.url === apiUrl('ordenes') && r.params.get('sucursalId') === 'b').flush({ items: [], total: 0 });
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(panel.textContent).toContain('Sin pendientes urgentes');
    });
    expect(panel.textContent).toContain('Aún no hay actividad');
    const valores = [...panel.querySelectorAll('ml-stat-card .tabular-nums')].map((el) => el.textContent?.trim());
    expect(valores).toEqual(['130', '0', '0', '0']);
    expect(panel.querySelector('ml-stat-card [data-stat-skeleton]')).toBeNull();
    http.verify();
  });
});
