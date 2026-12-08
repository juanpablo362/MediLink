import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { MessageService } from 'primeng/api';
import { EMPTY } from 'rxjs';

import { SessionService } from '@core/auth/session.service';
import { OfflineOrdersService } from '@core/offline/offline-orders.service';
import LabShell from './lab-shell';

@Component({ template: '' })
class EstudiosStub {}

describe('Navegación móvil de laboratorio', () => {
  it('abre Estudios directamente para laboratorio y conserva Más para administración', async () => {
    const esAdmin = signal(false);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'lab/estudios', component: EstudiosStub }]),
        MessageService,
        {
          provide: SessionService,
          useValue: { esAdmin, lab: () => null, sucursalesDelUsuario: () => [], sucursalActual: () => null },
        },
        {
          provide: OfflineOrdersService,
          useValue: { conectada: () => true, pendientes: () => [], sincronizadas$: EMPTY },
        },
      ],
    });
    const fixture = TestBed.createComponent(LabShell);
    await fixture.whenStable();
    const host: HTMLElement = fixture.nativeElement;
    const barra = host.querySelector('nav.md\\:hidden')!;
    const estudios = barra.querySelector<HTMLAnchorElement>('a[href="/lab/estudios"]')!;
    expect(estudios.textContent?.trim()).toBe('Estudios');
    expect(barra.querySelector('button')).toBeNull();

    estudios.click();
    await fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/lab/estudios');
    expect(estudios.getAttribute('aria-current')).toBe('page');

    esAdmin.set(true);
    await fixture.whenStable();
    expect(barra.querySelector('a[href="/lab/estudios"]')).toBeNull();
    expect(barra.querySelector('button')?.textContent?.trim()).toBe('Más');
  });
});
