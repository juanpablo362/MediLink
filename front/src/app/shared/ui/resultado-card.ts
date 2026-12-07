import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { apiUrl } from '@core/api/api-url';
import { OrdenCompartida } from '@core/api/contracts';
import { folio } from '@core/util/format';
import { StatusBadge } from './status-badge';

@Component({
  selector: 'ml-resultado-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, StatusBadge],
  host: { class: 'block min-w-0' },
  templateUrl: './resultado-card.html',
})
export class ResultadoCard {
  readonly orden = input.required<OrdenCompartida>();
  readonly token = input.required<string>();
  protected readonly fmtFolio = folio;

  protected archivoUrl(id: string): string {
    return apiUrl(`resultados/${encodeURIComponent(this.token())}/archivos/${encodeURIComponent(id)}`);
  }
}
