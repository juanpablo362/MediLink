import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';

import { MockApiService } from '@core/api/mock-api.service';
import MedicosPage from './medicos-page';

describe('Catálogo de médicos', () => {
  it('muestra la siguiente página y busca en todo el catálogo', async () => {
    const medicos = Array.from({ length: 13 }, (_, index) => ({
      id: String(index),
      nombre: index === 12 ? 'Dra. Ana López' : `Médico ${index + 1}`,
      especialidad: 'General',
      cedula: String(1234567 + index),
      telefono: '',
      correo: '',
      usuario: `medico${index + 1}`,
    }));
    TestBed.configureTestingModule({
      providers: [MessageService, { provide: MockApiService, useValue: { medicos: signal(medicos) } }],
    });
    const fixture = TestBed.createComponent(MedicosPage);
    await fixture.whenStable();
    const host: HTMLElement = fixture.nativeElement;
    const cards = () => host.querySelectorAll('ul[role="list"] > li');
    expect(cards()).toHaveLength(12);
    host.querySelector<HTMLButtonElement>('.p-paginator-next')!.click();
    await fixture.whenStable();
    expect(cards()).toHaveLength(1);
    expect(cards()[0].textContent).toContain('Dra. Ana López');

    const search = host.querySelector<HTMLInputElement>('input[type="search"]')!;
    search.value = 'ana lopez';
    search.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(cards()).toHaveLength(1);
    expect(cards()[0].textContent).toContain('Dra. Ana López');
    expect(host.querySelector('p-paginator')).toBeNull();

    search.value = '';
    search.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(cards()).toHaveLength(12);
    expect(host.querySelector('p-paginator')).not.toBeNull();
  });
});
