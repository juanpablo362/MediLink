import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { environment } from '@env/environment';
import { mensajeApi } from '@core/api/api-error';
import { MedicoApiService } from '@core/api/medico-api.service';
import { MedicoSessionService, SesionMedico } from './medico-session.service';
import { Id, RolUsuario, Sucursal } from '@core/models';

type SesionLab = {
  tipo: 'lab';
  usuarioId: Id;
  nombre: string;
  rol: RolUsuario;
  sucursalId: Id;
  sucursales: Sucursal[];
  accessToken: string;
  expira: string;
};

export type Sesion = SesionLab | SesionMedico;

export type ResultadoAcceso =
  | { ok: true; sucursales: Sucursal[] }
  | { ok: false; mensaje: string };

interface TokenDto {
  accessToken: string;
  tokenType: string;
  expira: string;
  sesion: {
    id: string;
    nombre: string;
    tipo: 'lab' | 'medico';
    rol: RolUsuario;
    sucursales: Sucursal[];
  };
}

const STORAGE_KEY = 'medilink.sesion';

@Injectable({ providedIn: 'root' })
export class SessionService {
  private readonly http = inject(HttpClient);
  private readonly medicoApi = inject(MedicoApiService);
  private readonly medicoSession = inject(MedicoSessionService);
  private readonly _sesion = signal<SesionLab | null>(leer());
  private pendiente: TokenDto | null = null;

  readonly sesion = computed<Sesion | null>(() => this.medicoSession.sesion() ?? this._sesion());
  readonly accessToken = computed(() => this._sesion()?.accessToken ?? null);

  readonly lab = computed(() => this.medicoSession.sesion() ? null : this._sesion());
  readonly medico = this.medicoSession.sesion;

  readonly esAdmin = computed(() => this.lab()?.rol === 'admin');

  readonly sucursalesDelUsuario = computed(() => this.lab()?.sucursales ?? []);

  readonly sucursalActual = computed(() => {
    const lab = this.lab();
    if (!lab) return null;
    return lab.sucursales.find((s) => s.id === lab.sucursalId) ?? null;
  });

  async accederLaboratorio(usuario: string, contrasena: string): Promise<ResultadoAcceso> {
    try {
      const res = await firstValueFrom(
        this.http.post<TokenDto>(`${environment.apiUrl}/auth/login`, {
          usuario: usuario.trim(),
          contrasena,
          tipo: 'lab',
        }),
      );

      const sucursales = res.sesion.sucursales ?? [];
      if (sucursales.length === 0) {
        return { ok: false, mensaje: 'Tu cuenta no tiene sucursales asignadas.' };
      }

      if (this.medicoSession.sesion()) this.cerrarSesion();
      this.pendiente = res;
      if (sucursales.length === 1) {
        this.elegirSucursal(sucursales[0]!.id);
      }
      return { ok: true, sucursales };
    } catch (err) {
      return { ok: false, mensaje: extraerMensajeError(err) };
    }
  }

  elegirSucursal(sucursalId: Id): void {
    if (this.pendiente) {
      const { accessToken, expira, sesion } = this.pendiente;
      this.guardar({
        tipo: 'lab',
        usuarioId: sesion.id,
        nombre: sesion.nombre,
        rol: sesion.rol,
        sucursalId,
        sucursales: sesion.sucursales,
        accessToken,
        expira,
      });
      this.pendiente = null;
      return;
    }

    const actual = this.lab();
    if (!actual || !actual.sucursales.some((s) => s.id === sucursalId)) return;
    this.guardar({ ...actual, sucursalId });
  }

  actualizarSucursal(sucursal: Sucursal): void {
    const actual = this.lab();
    if (!actual) return;
    const sucursales = actual.sucursales.filter(s => s.id !== sucursal.id);
    if (sucursal.usuarioIds.includes(actual.usuarioId)) {
      sucursales.push({ ...sucursal, usuarioIds: [actual.usuarioId] });
    }
    const seleccionada = sucursales.find(s => s.id === actual.sucursalId) ?? sucursales[0];
    if (seleccionada) this.guardar({ ...actual, sucursales, sucursalId: seleccionada.id });
    else this.limpiarSesionLocal();
  }

  async accederMedico(usuario: string, contrasena: string): Promise<ResultadoAcceso> {
    try {
      const response = await firstValueFrom(this.medicoApi.login(usuario, contrasena));
      this.medicoSession.iniciar(response);
      this.limpiarSesionLocal();
      return { ok: true, sucursales: [] };
    } catch (error) {
      return { ok: false, mensaje: mensajeApi(error, 'No se pudo iniciar la sesión médica.') };
    }
  }

  cerrarSesion(): void {
    const medicoToken = this.medicoSession.token();
    if (medicoToken) {
      this.medicoSession.limpiar();
      void firstValueFrom(this.medicoApi.logout(medicoToken)).catch(() => {});
    } else if (this.accessToken()) {
      void firstValueFrom(this.http.post(`${environment.apiUrl}/auth/logout`, {})).catch(() => {});
    }
    this.limpiarSesionLocal();
  }

  limpiarSesionLocal(): void {
    this.pendiente = null;
    this._sesion.set(null);
    borrarSesionGuardada();
  }

  private guardar(s: SesionLab): void {
    this._sesion.set(s);
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  }
}

function leer(): SesionLab | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SesionLab;
    if (parsed?.tipo !== 'lab' || !parsed.accessToken) {
      borrarSesionGuardada();
      return null;
    }
    if (parsed.expira && new Date(parsed.expira) <= new Date()) {
      borrarSesionGuardada();
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function extraerMensajeError(err: unknown): string {
  if (err instanceof HttpErrorResponse) {
    if (err.status === 0) return 'No se pudo conectar con el servidor de MediLink.';
    if (err.status === 429) return 'Demasiados intentos. Espera un minuto e intenta de nuevo.';
    const detail = err.error?.detail || err.error?.title;
    if (typeof detail === 'string' && detail.trim()) return detail;
    if (err.status === 401) return 'Usuario o contraseña incorrectos.';
  }
  return 'No se pudo iniciar sesión. Intenta de nuevo.';
}

function borrarSesionGuardada(): void {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    /* El navegador puede bloquear el almacenamiento. */
  }
}
