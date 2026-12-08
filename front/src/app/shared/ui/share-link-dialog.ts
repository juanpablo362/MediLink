import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, signal } from '@angular/core';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { TooltipModule } from 'primeng/tooltip';

import { MockApiService } from '@core/api/mock-api.service';
import { EnlaceSeguro, Id } from '@core/models';
import { nombreCompleto, telefonoWhatsApp } from '@core/util/format';

@Component({
  selector: 'ml-share-link-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DialogModule, ButtonModule, InputTextModule, TooltipModule, DatePipe],
  templateUrl: './share-link-dialog.html',
})
export class ShareLinkDialog {
  private readonly api = inject(MockApiService);
  private readonly toast = inject(MessageService);

  readonly visible = model(false);
  readonly pacienteId = input.required<Id>();
  readonly ordenId = input<Id>();

  protected readonly enlace = signal<EnlaceSeguro | null>(null);
  protected readonly generando = signal(false);
  protected readonly enviando = signal(false);
  protected readonly errorEnlace = signal('');
  protected readonly reintento = signal(0);
  protected readonly copiado = signal(false);
  protected readonly invitacion = signal<{ codigo: string; expira: string } | null>(null);
  protected readonly generandoInvitacion = signal(false);
  protected readonly errorInvitacion = signal('');

  protected readonly paciente = computed(() => this.api.pacientesPorId().get(this.pacienteId()));
  protected readonly nombre = computed(() => nombreCompleto(this.paciente()));
  protected readonly url = computed(() => {
    const e = this.enlace();
    return e ? `${location.origin}/r/${e.token}` : '';
  });

  constructor() {
    effect((onCleanup) => {
      this.reintento();
      this.enlace.set(null);
      this.errorEnlace.set('');
      this.copiado.set(false);
      if (!this.visible()) return;

      let vigente = true;
      onCleanup(() => { vigente = false; });
      this.generando.set(true);
      void this.api.crearEnlace(this.pacienteId(), this.ordenId())
        .then(enlace => { if (vigente) this.enlace.set(enlace); })
        .catch((error: unknown) => {
          if (vigente) this.errorEnlace.set(error instanceof Error ? error.message : 'No se pudo generar el enlace.');
        })
        .finally(() => { if (vigente) this.generando.set(false); });
    });
  }

  protected reintentarEnlace(): void {
    this.reintento.update(n => n + 1);
  }

  protected async copiar(): Promise<void> {
    await navigator.clipboard.writeText(this.url());
    this.copiado.set(true);
    setTimeout(() => this.copiado.set(false), 2000);
  }

  protected async generarInvitacion(): Promise<void> {
    if (this.generandoInvitacion()) return;
    this.generandoInvitacion.set(true);
    this.errorInvitacion.set('');
    const pacienteId = this.pacienteId();
    try {
      const invitacion = await this.api.crearInvitacionPaciente(pacienteId);
      if (this.visible() && pacienteId === this.pacienteId()) this.invitacion.set(invitacion);
    } catch (err) {
      if (this.visible() && pacienteId === this.pacienteId()) {
        this.errorInvitacion.set(err instanceof Error ? err.message : 'Intenta de nuevo.');
      }
    } finally {
      this.generandoInvitacion.set(false);
    }
  }

  protected limpiarInvitacion(): void {
    this.invitacion.set(null);
    this.errorInvitacion.set('');
  }

  protected async enviarCorreo(): Promise<void> {
    const enlace = this.enlace();
    if (!enlace || this.enviando()) return;
    this.enviando.set(true);
    try {
      await this.api.enviarCorreo(enlace);
      this.toast.add({ severity: 'success', summary: 'Correo aceptado', detail: 'Brevo aceptó el correo para su entrega.' });
    } catch (err) {
      this.toast.add({
        severity: 'error',
        summary: 'No se pudo confirmar el envío',
        detail: err instanceof Error ? err.message : 'Revisa la conexión e intenta de nuevo.',
      });
    } finally {
      this.enviando.set(false);
    }
  }

  protected abrirWhatsApp(telefono: string): void {
    const texto = `Hola ${this.paciente()?.nombre}, tus resultados de laboratorio están listos. Consúltalos aquí: ${this.url()}`;
    window.open(`https://wa.me/${telefonoWhatsApp(telefono)}?text=${encodeURIComponent(texto)}`, '_blank', 'noopener');
  }
}
