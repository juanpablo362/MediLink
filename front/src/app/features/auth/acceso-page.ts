import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { PasswordModule } from 'primeng/password';

import { SessionService } from '@core/auth/session.service';
import { Sucursal } from '@core/models';
import { Logo } from '@shared/ui/logo';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    ButtonModule,
    InputTextModule,
    PasswordModule,
    MessageModule,
    Logo,
  ],
  host: { class: 'grid min-h-dvh lg:grid-cols-[1.05fr_1fr]' },
  templateUrl: './acceso-page.html',
})
export default class AccesoPage implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly session = inject(SessionService);
  private readonly router = inject(Router);

  protected readonly cargando = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly sucursales = signal<Sucursal[]>([]);
  private enviado = signal(false);

  protected readonly beneficios = [
    { icono: 'pi pi-file-check', texto: 'Resultados PDF y DICOM en un mismo expediente' },
    { icono: 'pi pi-link', texto: 'Enlaces seguros con vigencia para pacientes' },
    { icono: 'pi pi-user-plus', texto: 'Acceso para médicos a los estudios de sus pacientes' },
  ];

  protected readonly form = this.fb.nonNullable.group({
    usuario: ['', Validators.required],
    contrasena: ['', Validators.required],
  });

  ngOnInit(): void {
    const s = this.session.sesion();
    if (s) void this.router.navigateByUrl(s.tipo === 'lab' ? '/lab' : '/medico');
  }

  protected invalido(campo: 'usuario' | 'contrasena'): boolean {
    const c = this.form.controls[campo];
    return c.invalid && (c.touched || this.enviado());
  }

  protected async entrar(): Promise<void> {
    this.enviado.set(true);
    if (this.form.invalid || this.cargando()) return;
    this.cargando.set(true);
    this.error.set(null);
    const { usuario, contrasena } = this.form.getRawValue();
    const r = await this.session.acceder(usuario, contrasena);
    this.cargando.set(false);
    if (!r.ok) {
      this.error.set(r.mensaje);
      return;
    }
    if (r.tipo === 'medico') {
      void this.router.navigateByUrl('/medico');
    } else if (r.sucursales.length > 1) {
      this.sucursales.set(r.sucursales);
    } else {
      void this.router.navigateByUrl('/lab');
    }
  }

  protected elegir(s: Sucursal): void {
    this.session.elegirSucursal(s.id);
    void this.router.navigateByUrl('/lab');
  }

  protected reiniciar(): void {
    this.session.cancelarAcceso();
    this.sucursales.set([]);
    this.form.reset();
    this.enviado.set(false);
  }
}
