import { DatePipe } from '@angular/common';
import { HttpErrorResponse, httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { SkeletonModule } from 'primeng/skeleton';

import { apiUrl } from '@core/api/api-url';
import { ResultadosCompartidos } from '@core/api/contracts';
import { Logo } from '@shared/ui/logo';
import { ResultadoCard } from '@shared/ui/resultado-card';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, SkeletonModule, Logo, ResultadoCard],
  host: { class: 'block min-h-dvh' },
  templateUrl: './paciente-resultados-page.html',
})
export default class PacienteResultadosPage {
  readonly token = input.required<string>();

  protected readonly resultados = httpResource<ResultadosCompartidos>(() => {
    const token = this.token();
    return /^[A-Za-z0-9_-]{43}$/.test(token) ? apiUrl(`resultados/${token}`) : undefined;
  });
  protected readonly contacto = httpResource<{ nombre: string; telefono: string; correo: string }>(
    () => apiUrl('resultados/contacto'),
  );
  protected readonly estado = computed(() => {
    if (this.resultados.isLoading()) return 'cargando';
    if (this.resultados.hasValue()) return 'ok';
    const error = this.resultados.error();
    if (error instanceof HttpErrorResponse && error.status === 410) return 'vencido';
    if (!error || (error instanceof HttpErrorResponse && error.status === 404)) return 'invalido';
    return 'error';
  });
}
