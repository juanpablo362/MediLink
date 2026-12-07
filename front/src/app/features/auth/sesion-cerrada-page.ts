import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';

import { Logo } from '@shared/ui/logo';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ButtonModule, Logo],
  templateUrl: './sesion-cerrada-page.html',
})
export default class SesionCerradaPage {
  readonly perfil = input<string>();
  readonly motivo = input<string>();
}
