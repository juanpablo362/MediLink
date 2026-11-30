import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { MockApiService } from '@core/api/mock-api.service';
import { MedicoApiService } from '@core/api/medico-api.service';
import { mensajeApi } from '@core/api/api-error';
import { Id, RolUsuario, Sucursal } from '@core/models';
import { MedicoSessionService, SesionMedico } from './medico-session.service';

type SesionLab = { tipo: 'lab'; usuarioId: Id; nombre: string; rol: RolUsuario; sucursalId: Id };
export type Sesion = SesionLab | SesionMedico;

export type ResultadoAcceso = { ok: true; sucursales: Sucursal[] } | { ok: false; mensaje: string };

const STORAGE_KEY = 'medilink.sesion';

/** Acceso médico por API; el portal de laboratorio conserva su sesión de demostración. */
@Injectable({ providedIn: 'root' })
export class SessionService {
  private readonly api = inject(MockApiService);
  private readonly medicoApi = inject(MedicoApiService);
  private readonly medicoSession = inject(MedicoSessionService);
  private readonly _sesion = signal<SesionLab | null>(leer());
  private pendiente: { usuarioId: Id } | null = null;

  readonly sesion = computed<Sesion | null>(() => this.medicoSession.sesion() ?? this._sesion());
  readonly lab = computed(() => {
    const s = this.sesion();
    return s?.tipo === 'lab' ? s : null;
  });
  readonly medico = computed(() => {
    const s = this.sesion();
    return s?.tipo === 'medico' ? s : null;
  });
  readonly esAdmin = computed(() => this.lab()?.rol === 'admin');
  readonly sucursalActual = computed(() => {
    const id = this.lab()?.sucursalId;
    return id ? (this.api.sucursalesPorId().get(id) ?? null) : null;
  });
  readonly sucursalesDelUsuario = computed(() => {
    const id = this.lab()?.usuarioId;
    return id ? this.api.sucursales().filter((s) => s.usuarioIds.includes(id)) : [];
  });

  constructor() {
    if (this.medicoSession.sesion()) {
      this._sesion.set(null);
      borrarSesionGuardada();
    }
  }

  async accederLaboratorio(usuario: string, contrasena: string): Promise<ResultadoAcceso> {
    await new Promise((r) => setTimeout(r, 450));
    const u = this.api
      .usuarios()
      .find((x) => x.usuario.toLowerCase() === usuario.trim().toLowerCase());
    if (!u || !contrasena) return { ok: false, mensaje: 'Usuario o contraseña incorrectos.' };
    if (!u.activo)
      return {
        ok: false,
        mensaje: 'Tu cuenta está desactivada. Pide a un administrador que la reactive.',
      };
    const sucursales = this.api.sucursales().filter((s) => s.usuarioIds.includes(u.id));
    if (sucursales.length === 0)
      return { ok: false, mensaje: 'Tu cuenta no tiene sucursales asignadas.' };
    if (this.medicoSession.sesion()) this.cerrarSesion();
    this.pendiente = { usuarioId: u.id };
    if (sucursales.length === 1) this.elegirSucursal(sucursales[0].id);
    return { ok: true, sucursales };
  }

  elegirSucursal(sucursalId: Id): void {
    const usuarioId = this.pendiente?.usuarioId ?? this.lab()?.usuarioId;
    const u = this.api.usuarios().find((x) => x.id === usuarioId);
    if (!u) return;
    this.guardar({ tipo: 'lab', usuarioId: u.id, nombre: u.nombre, rol: u.rol, sucursalId });
    this.pendiente = null;
  }

  async accederMedico(usuario: string, contrasena: string): Promise<ResultadoAcceso> {
    try {
      const response = await firstValueFrom(this.medicoApi.login(usuario, contrasena));
      this.medicoSession.iniciar(response);
      this._sesion.set(null);
      this.pendiente = null;
      borrarSesionGuardada();
      return { ok: true, sucursales: [] };
    } catch (error) {
      return { ok: false, mensaje: mensajeApi(error, 'No se pudo iniciar la sesión médica.') };
    }
  }

  cerrarSesion(): void {
    const token = this.medicoSession.token();
    this.medicoSession.limpiar();
    this.pendiente = null;
    this._sesion.set(null);
    borrarSesionGuardada();
    if (token) void firstValueFrom(this.medicoApi.logout(token)).catch(() => undefined);
  }

  private guardar(s: SesionLab): void {
    this._sesion.set(s);
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(s));
    } catch {
      /* La sesión sigue en memoria. */
    }
  }
}

function leer(): SesionLab | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    const value = raw ? (JSON.parse(raw) as Partial<Sesion>) : null;
    if (
      value?.tipo === 'lab' &&
      typeof value.usuarioId === 'string' &&
      typeof value.sucursalId === 'string' &&
      typeof value.nombre === 'string' &&
      (value.rol === 'admin' || value.rol === 'lab')
    )
      return value as SesionLab;
    borrarSesionGuardada();
    return null;
  } catch {
    return null;
  }
}

function borrarSesionGuardada(): void {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    /* El navegador puede bloquear el almacenamiento. */
  }
}
