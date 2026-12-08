import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, WritableSignal, computed, effect, inject, signal, untracked } from '@angular/core';
import { firstValueFrom, Observable, Subject, takeUntil, tap } from 'rxjs';

import { environment } from '@env/environment';
import { SessionService } from '@core/auth/session.service';
import { OfflineOrdersService, OrdenOffline, ResultadoOrden } from '@core/offline/offline-orders.service';
import {
  Actividad,
  Adjunto,
  EnlaceSeguro,
  Estudio,
  Id,
  Institucion,
  Medico,
  NuevaOrden,
  Orden,
  Paciente,
  Sucursal,
  TipoArchivo,
  Usuario,
} from '@core/models';

export interface Page<T> {
  items: T[];
  pageNumber: number;
  pageSize: number;
  total: number;
}

export interface ResumenLaboratorio {
  enProceso: number;
  atrasadas: number;
  entreganHoy: number;
  listasSemana: number;
}

type ConId = { id: Id };
type EstadoCarga = 'idle' | 'loading' | 'resolved' | 'error';

@Injectable({ providedIn: 'root' })
export class MockApiService {
  private readonly http = inject(HttpClient);
  private readonly session = inject(SessionService);
  private readonly offline = inject(OfflineOrdersService);
  private readonly base = environment.apiUrl;

  private readonly _ordenes = signal<Orden[]>([]);
  private readonly _pacientes = signal<Paciente[]>([]);
  private readonly _medicos = signal<Medico[]>([]);
  private readonly _estudios = signal<Estudio[]>([]);
  private readonly _sucursales = signal<Sucursal[]>([]);
  private readonly _institucion = signal<Institucion>({
    nombre: '',
    razonSocial: '',
    rfc: '',
    telefono: '',
    correo: '',
    direccion: '',
    vigenciaEnlaceDias: 7,
  });
  private readonly _actividad = signal<Actividad[]>([]);
  private readonly cambioSesion = new Subject<void>();
  private readonly cargaOrdenes = signal<EstadoCarga>('idle');
  private readonly cargaActividad = signal<EstadoCarga>('idle');
  private peticionOrdenes = 0;
  private peticionActividad = 0;
  private readonly _enlacesVigentes = signal<Record<string, EnlaceSeguro>>({});

  readonly ordenes = this._ordenes.asReadonly();
  readonly pacientes = this._pacientes.asReadonly();
  readonly medicos = this._medicos.asReadonly();
  readonly estudios = this._estudios.asReadonly();
  readonly sucursales = this._sucursales.asReadonly();
  readonly institucion = this._institucion.asReadonly();
  readonly actividad = this._actividad.asReadonly();
  readonly cargas = {
    ordenes: {
      status: this.cargaOrdenes.asReadonly(),
      reload: () => void this.refrescarOrdenes(this.session.lab()?.sucursalId),
    },
    actividad: {
      status: this.cargaActividad.asReadonly(),
      reload: () => {
        const sucursalId = this.session.lab()?.sucursalId;
        if (sucursalId) void this.refrescarActividad(sucursalId);
      },
    },
  };

  readonly pacientesPorId = computed(() => new Map(this._pacientes().map((p) => [p.id, p])));
  readonly medicosPorId = computed(() => new Map(this._medicos().map((m) => [m.id, m])));
  readonly estudiosPorId = computed(() => new Map(this._estudios().map((e) => [e.id, e])));
  readonly sucursalesPorId = computed(() => new Map(this._sucursales().map((s) => [s.id, s])));

  constructor() {
    this.offline.sincronizadas$.subscribe((orden) => {
      this.upsert(this._ordenes, orden);
      void this.refrescarActividad(orden.sucursalId);
    });
    effect(() => {
      const s = this.session.sesion();
      this.cambioSesion.next();
      if (!s) {
        this._ordenes.set([]);
        this._actividad.set([]);
        return;
      }
      if (s.tipo === 'lab') {
        this._sucursales.set(s.sucursales);
        untracked(() => void this.cargarLaboratorio(s.sucursalId));
      } else {
        untracked(() => void this.cargarMedico());
      }
    });
  }

  async cargarLaboratorio(sucursalId: Id): Promise<void> {
    await Promise.all([
      this.refrescarOrdenes(sucursalId),
      this.refrescarActividad(sucursalId),
      this.refrescarPacientes(),
      this.refrescarMedicos(),
      this.refrescarEstudios(),
      this.refrescarInstitucion(),
    ]);
  }

  async cargarMedico(): Promise<void> {
    await this.refrescarOrdenes();
  }

  async refrescarOrdenes(sucursalId?: Id): Promise<void> {
    const peticion = ++this.peticionOrdenes;
    const sesion = this.session.sesion();
    const ordenesAlIniciar = new Set(this._ordenes());
    let params = new HttpParams().set('page', 1).set('pageSize', 100);
    if (sucursalId) params = params.set('sucursalId', sucursalId);
    this.cargaOrdenes.set('loading');
    const page = await this.cargarEnSesion(this.http.get<Page<Orden>>(`${this.base}/ordenes`, { params }));
    if (peticion !== this.peticionOrdenes || sesion !== this.session.sesion()) return;
    this.cargaOrdenes.set(page ? 'resolved' : 'error');
    if (page) {
      // Si la cola se sincronizó durante el GET, conservar los registros que llegaron tras iniciarlo.
      const ordenes = new Map(page.items.map((orden) => [orden.id, orden]));
      for (const orden of this._ordenes()) {
        if ((!sucursalId || orden.sucursalId === sucursalId) && !ordenesAlIniciar.has(orden)) ordenes.set(orden.id, orden);
      }
      this._ordenes.set([...ordenes.values()]);
    }
  }

  async refrescarActividad(sucursalId: Id): Promise<void> {
    const sesion = this.session.lab();
    if (sesion?.sucursalId !== sucursalId) return;
    const peticion = ++this.peticionActividad;
    const params = new HttpParams().set('sucursalId', sucursalId);
    this.cargaActividad.set('loading');
    const list = await this.cargarEnSesion(this.http.get<Actividad[]>(`${this.base}/actividad`, { params }));
    if (peticion !== this.peticionActividad || sesion !== this.session.lab()) return;
    this.cargaActividad.set(list ? 'resolved' : 'error');
    if (list) this._actividad.set(list);
  }

  private cargarEnSesion<T>(solicitud: Observable<T>): Promise<T | null> {
    return firstValueFrom(solicitud.pipe(takeUntil(this.cambioSesion)), { defaultValue: null }).catch(() => null);
  }

  async refrescarPacientes(q = ''): Promise<void> {
    const sesion = this.session.lab();
    const items = await this.listarPaginas<Paciente>('pacientes', q).catch(() => null);
    if (sesion !== this.session.lab()) return;
    if (items) {
      this._pacientes.set(items);
      if (!q.trim()) await this.guardarCatalogo('pacientes', items);
      return;
    }
    if (!q.trim()) {
      const cache = await this.leerCatalogo<Paciente>('pacientes');
      if (cache && sesion === this.session.lab()) this._pacientes.set(cache);
    }
  }

  async refrescarMedicos(q = ''): Promise<void> {
    const sesion = this.session.lab();
    const items = await this.listarPaginas<Medico>('medicos', q).catch(() => null);
    if (sesion !== this.session.lab()) return;
    if (items) {
      this._medicos.set(items);
      if (!q.trim()) await this.guardarCatalogo('medicos', items);
      return;
    }
    if (!q.trim()) {
      const cache = await this.leerCatalogo<Medico>('medicos');
      if (cache && sesion === this.session.lab()) this._medicos.set(cache);
    }
  }

  async refrescarEstudios(q = ''): Promise<void> {
    const sesion = this.session.lab();
    const items = await this.listarPaginas<Estudio>('estudios', q).catch(() => null);
    if (sesion !== this.session.lab()) return;
    if (items) {
      this._estudios.set(items);
      if (!q.trim()) await this.guardarCatalogo('estudios', items);
      return;
    }
    if (!q.trim()) {
      const cache = await this.leerCatalogo<Estudio>('estudios');
      if (cache && sesion === this.session.lab()) this._estudios.set(cache);
    }
  }

  async refrescarInstitucion(): Promise<void> {
    const inst = await this.obtenerInstitucion().catch(() => null);
    if (inst) this._institucion.set(inst);
  }

  obtenerInstitucion(): Promise<Institucion> {
    return firstValueFrom(this.http.get<Institucion>(`${this.base}/institucion`));
  }

  listarUsuarios(): Promise<Usuario[]> {
    return this.listarPaginas<Usuario>('usuarios');
  }

  listarSucursales(): Promise<Sucursal[]> {
    return this.listarPaginas<Sucursal>('sucursales');
  }

  totalesSucursales(): Promise<{ sucursalId: Id; abiertas: number; cerradas: number }[]> {
    return firstValueFrom(this.http.get<{ sucursalId: Id; abiertas: number; cerradas: number }[]>(
      `${this.base}/sucursales/totales`,
    ));
  }

  private async listarPaginas<T>(ruta: string, q = ''): Promise<T[]> {
    const items: T[] = [];
    for (let page = 1; ; page++) {
      let params = new HttpParams().set('page', page).set('pageSize', 100);
      if (q.trim()) params = params.set('q', q.trim());
      const respuesta = await firstValueFrom(this.http.get<Page<T>>(`${this.base}/${ruta}`, {
        params,
      }));
      items.push(...respuesta.items);
      if (!respuesta.items.length || items.length >= respuesta.total) return items;
    }
  }

  private async guardarCatalogo<T extends Paciente | Medico | Estudio>(tipo: 'pacientes' | 'medicos' | 'estudios', items: T[]): Promise<void> {
    const sesion = this.session.lab();
    if (!sesion) return;
    await this.offline.guardarCatalogo(sesion.usuarioId, sesion.sucursalId, tipo, items).catch(() => {});
  }

  private async leerCatalogo<T extends Paciente | Medico | Estudio>(tipo: 'pacientes' | 'medicos' | 'estudios'): Promise<T[] | null> {
    const sesion = this.session.lab();
    return sesion ? this.offline.leerCatalogo<T>(sesion.usuarioId, sesion.sucursalId, tipo).catch(() => null) : null;
  }

  // ---------- Órdenes ----------

  historialOrdenes(sucursalId: Id, pagina: number, limite: number, consulta: string,
      estado: string, ordenar: string, asc: boolean): Observable<Page<Orden>> {
    let params = new HttpParams().set('sucursalId', sucursalId).set('page', pagina)
      .set('pageSize', limite).set('ordenar', ordenar).set('asc', asc);
    if (estado !== 'todas') params = params.set('estado', estado);
    if (consulta) params = params.set('q', consulta);
    return this.http.get<Page<Orden>>(`${this.base}/ordenes`, { params });
  }

  cargarOrden(id: Id, sucursalId: Id): Observable<Orden> {
    return this.http.get<Orden>(`${this.base}/ordenes/${encodeURIComponent(id)}`).pipe(
      tap((orden) => {
        if (orden.sucursalId === sucursalId && this.session.lab()?.sucursalId === sucursalId) {
          this.upsert(this._ordenes, orden);
        }
      }),
    );
  }

  resumenLaboratorio(sucursalId: Id): Observable<ResumenLaboratorio> {
    return this.http.get<ResumenLaboratorio>(`${this.base}/panel`, { params: { sucursalId } });
  }

  previsualizarPdf(ordenId: Id, estudioId: Id, adjuntoId: Id): Observable<Blob> {
    return this.http.get(`${this.base}/ordenes/${ordenId}/estudios/${estudioId}/adjuntos/${adjuntoId}/vista-previa`, {
      responseType: 'blob',
    });
  }

  async crearOrden(datos: NuevaOrden, sucursalId: Id, editada?: OrdenOffline): Promise<ResultadoOrden> {
    const sesion = this.session.lab();
    const paciente = this.pacientesPorId().get(datos.pacienteId);
    const estudios = datos.estudioIds.map((id) => this.estudiosPorId().get(id)).filter((x): x is Estudio => !!x);
    if (!sesion || sesion.sucursalId !== sucursalId || !paciente || estudios.length !== datos.estudioIds.length) {
      throw new Error('Faltan datos cargados para guardar la orden. Conéctate y vuelve a intentarlo.');
    }
    const claveCliente = editada?.claveCliente ?? crypto.randomUUID();
    const medico = datos.medicoId ? this.medicosPorId().get(datos.medicoId) : undefined;
    const registro: OrdenOffline = {
      id: editada?.id ?? claveCliente,
      claveCliente,
      usuarioId: editada?.usuarioId ?? sesion.usuarioId,
      sucursalId,
      creado: editada?.creado ?? new Date().toISOString(),
      pacienteNombre: `${paciente.nombre} ${paciente.apellidos}`.trim(),
      medicoNombre: medico?.nombre ?? datos.medicoExterno ?? 'Sin médico',
      estudios: estudios.map(({ id, nombre }) => ({ id, nombre })),
      total: estudios.reduce((total, estudio) => total + estudio.precio, 0),
      datos,
      estado: 'pendiente',
    };
    const resultado = await this.offline.registrar(registro, !!editada);
    const sesionActual = this.session.lab();
    if (!editada && resultado.tipo === 'registrada' && sesionActual?.usuarioId === registro.usuarioId &&
        sesionActual.sucursalId === sucursalId) {
      this.upsert(this._ordenes, resultado.orden);
      void this.refrescarActividad(sucursalId);
    }
    return resultado;
  }

  async adjuntar(ordenId: Id, estudioId: Id, archivos: File[]): Promise<void> {
    try {
      for (const archivo of archivos) {
        const formData = new FormData();
        formData.append('archivo', archivo);
        const adjunto = await firstValueFrom(
          this.http.post<Adjunto>(`${this.base}/ordenes/${ordenId}/estudios/${estudioId}/adjuntos`, formData),
        );
        this.actualizarOrden(ordenId, (o) => ({
          ...o,
          estudios: o.estudios.map((e) =>
            e.estudioId === estudioId ? { ...e, adjuntos: [...e.adjuntos, adjunto] } : e,
          ),
        }));
      }
      const sucursalId = this.session.lab()?.sucursalId;
      if (sucursalId) void this.refrescarActividad(sucursalId);
    } catch (err) {
      throw new Error(extraerErrorApi(err, 'No se pudo subir el archivo.'));
    }
  }

  async quitarAdjunto(ordenId: Id, estudioId: Id, adjuntoId: Id): Promise<void> {
    try {
      await firstValueFrom(
        this.http.delete<void>(`${this.base}/ordenes/${ordenId}/estudios/${estudioId}/adjuntos/${adjuntoId}`),
      );
      this.actualizarOrden(ordenId, (o) => ({
        ...o,
        estudios: o.estudios.map((e) =>
          e.estudioId === estudioId ? { ...e, adjuntos: e.adjuntos.filter((a) => a.id !== adjuntoId) } : e,
        ),
      }));
    } catch (err) {
      throw new Error(extraerErrorApi(err, 'No se pudo quitar el archivo.'));
    }
  }

  async cerrarOrden(ordenId: Id): Promise<void> {
    try {
      const actualizada = await firstValueFrom(this.http.post<Orden>(`${this.base}/ordenes/${ordenId}/cerrar`, {}));
      this.reemplazarOrden(actualizada);
      const sucursalId = this.session.lab()?.sucursalId;
      if (sucursalId) void this.refrescarActividad(sucursalId);
    } catch (err) {
      throw new Error(extraerErrorApi(err, 'Todos los estudios necesitan al menos un resultado antes de cerrar la orden.'));
    }
  }

  async reabrirOrden(ordenId: Id): Promise<void> {
    try {
      const actualizada = await firstValueFrom(this.http.post<Orden>(`${this.base}/ordenes/${ordenId}/reabrir`, {}));
      this.reemplazarOrden(actualizada);
      const sucursalId = this.session.lab()?.sucursalId;
      if (sucursalId) void this.refrescarActividad(sucursalId);
    } catch (err) {
      throw new Error(extraerErrorApi(err, 'No se pudo reabrir la orden.'));
    }
  }

  async eliminarOrden(ordenId: Id): Promise<void> {
    try {
      await firstValueFrom(this.http.delete<void>(`${this.base}/ordenes/${ordenId}`));
      this._ordenes.update((list) => list.filter((o) => o.id !== ordenId));
      this._actividad.update((list) => list.filter((a) => a.ordenId !== ordenId));
    } catch (err) {
      throw new Error(extraerErrorApi(err, 'No se pudo eliminar la orden.'));
    }
  }

  async descargarAdjuntoReal(ordenId: Id, estudioId: Id, adjuntoId: Id, nombreArchivo: string): Promise<void> {
    try {
      const blob = await firstValueFrom(
        this.http.get(`${this.base}/ordenes/${ordenId}/estudios/${estudioId}/adjuntos/${adjuntoId}/contenido`, {
          responseType: 'blob',
        }),
      );
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = nombreArchivo;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      throw new Error(extraerErrorApi(err, 'No se pudo descargar el archivo.'));
    }
  }

  // ---------- Enlaces seguros ----------

  async crearInvitacionPaciente(pacienteId: Id): Promise<{ codigo: string; expira: string }> {
    try {
      return await firstValueFrom(
        this.http.post<{ codigo: string; expira: string }>(`${this.base}/cuentas-paciente/${encodeURIComponent(pacienteId)}/invitaciones`, {}),
      );
    } catch (err) {
      throw new Error(extraerErrorApi(err, 'No se pudo generar el código de activación.'));
    }
  }

  async crearEnlace(pacienteId: Id, ordenId?: Id): Promise<EnlaceSeguro> {
    const sucursalId = this.session.lab()?.sucursalId;
    if (!sucursalId) throw new Error('Selecciona una sucursal activa.');
    try {
      const enlace = await firstValueFrom(
        this.http.post<EnlaceSeguro>(`${this.base}/enlaces`, {
          pacienteId,
          sucursalId,
          ...(ordenId ? { ordenId } : {}),
        }),
      );
      this._enlacesVigentes.update((prev) => ({ ...prev, [enlace.token]: enlace }));
      if (ordenId) void this.refrescarActividad(sucursalId);
      return enlace;
    } catch (err) {
      throw new Error(extraerErrorApi(err, 'No se pudo generar el enlace seguro.'));
    }
  }

  enlaceVigente(token: string): EnlaceSeguro | undefined {
    const enlace = this._enlacesVigentes()[token];
    return enlace && new Date(enlace.expira) >= new Date() ? enlace : undefined;
  }

  async enviarCorreo(enlace: EnlaceSeguro): Promise<void> {
    if (!enlace.id) throw new Error('Genera un enlace nuevo antes de enviar el correo.');
    try {
      await firstValueFrom(this.http.post<void>(
        `${this.base}/enlaces/${encodeURIComponent(enlace.id)}/correo`,
        { token: enlace.token },
      ));
    } catch (err) {
      if (err instanceof HttpErrorResponse) {
        if (err.status === 404) throw new Error('El enlace ya no está disponible. Genera uno nuevo.');
        if (err.status === 429) throw new Error('Hay demasiados envíos. Espera un minuto antes de reintentar.');
        if (typeof err.error?.title === 'string') throw new Error(err.error.title);
      }
      throw new Error(extraerErrorApi(err, 'No se pudo confirmar el envío del correo.'));
    }
  }

  // ---------- Catálogos ----------

  async guardarPaciente(p: Omit<Paciente, 'id'> & Partial<ConId>): Promise<Paciente> {
    const payload = {
      nombre: p.nombre,
      apellidos: p.apellidos,
      fechaNacimiento: p.fechaNacimiento,
      sexo: p.sexo,
      telefono: p.telefono,
      correo: p.correo?.trim() || null,
    };
    try {
      const guardado = p.id
        ? await firstValueFrom(this.http.put<Paciente>(`${this.base}/pacientes/${p.id}`, payload))
        : await firstValueFrom(this.http.post<Paciente>(`${this.base}/pacientes`, payload));
      this.upsert(this._pacientes, guardado);
      return guardado;
    } catch (err) {
      throw new Error(extraerErrorApi(err, 'No se pudo guardar el paciente.'));
    }
  }

  async guardarMedico(m: Omit<Medico, 'id'> & Partial<ConId> & { contrasena?: string; activo?: boolean }): Promise<Medico> {
    const payload = {
      nombre: m.nombre,
      especialidad: m.especialidad,
      cedula: m.cedula,
      telefono: m.telefono,
      correo: m.correo,
      usuario: m.usuario,
      contrasena: m.contrasena?.trim() || null,
      activo: m.activo ?? true,
    };
    try {
      const guardado = m.id
        ? await firstValueFrom(this.http.put<Medico>(`${this.base}/medicos/${m.id}`, payload))
        : await firstValueFrom(this.http.post<Medico>(`${this.base}/medicos`, payload));
      this.upsert(this._medicos, guardado);
      return guardado;
    } catch (err) {
      throw new Error(extraerErrorApi(err, 'No se pudo guardar el médico.'));
    }
  }

  async guardarEstudio(e: Omit<Estudio, 'id'> & Partial<ConId>): Promise<Estudio> {
    const payload = {
      clave: e.clave,
      nombre: e.nombre,
      area: e.area,
      precio: e.precio,
      diasEntrega: e.diasEntrega,
      dicom: e.dicom,
      indicaciones: e.indicaciones?.trim() || null,
    };
    try {
      const guardado = e.id
        ? await firstValueFrom(this.http.put<Estudio>(`${this.base}/estudios/${e.id}`, payload))
        : await firstValueFrom(this.http.post<Estudio>(`${this.base}/estudios`, payload));
      this.upsert(this._estudios, guardado);
      return guardado;
    } catch (err) {
      throw new Error(extraerErrorApi(err, 'No se pudo guardar el estudio.'));
    }
  }

  async guardarUsuario(u: Omit<Usuario, 'id'> & Partial<ConId> & { contrasena?: string }): Promise<Usuario> {
    const payload = {
      nombre: u.nombre,
      correo: u.correo,
      usuario: u.usuario,
      rol: u.rol,
      activo: u.activo,
      contrasena: u.contrasena || null,
    };
    try {
      const guardado = u.id
        ? await firstValueFrom(this.http.put<Usuario>(`${this.base}/usuarios/${u.id}`, payload))
        : await firstValueFrom(this.http.post<Usuario>(`${this.base}/usuarios`, payload));
      return guardado;
    } catch (err) {
      throw new Error(extraerErrorApi(err, 'No se pudo guardar el usuario.'));
    }
  }

  async guardarSucursal(s: Omit<Sucursal, 'id'> & Partial<ConId>): Promise<Sucursal> {
    const payload = {
      nombre: s.nombre,
      direccion: s.direccion,
      telefono: s.telefono,
      usuarioIds: s.usuarioIds,
    };
    try {
      const guardado = s.id
        ? await firstValueFrom(this.http.put<Sucursal>(`${this.base}/sucursales/${s.id}`, payload))
        : await firstValueFrom(this.http.post<Sucursal>(`${this.base}/sucursales`, payload));
      this.upsert(this._sucursales, guardado);
      return guardado;
    } catch (err) {
      throw new Error(extraerErrorApi(err, 'No se pudo guardar la sucursal.'));
    }
  }

  async guardarInstitucion(datos: Institucion): Promise<Institucion> {
    try {
      const actualizada = await firstValueFrom(this.http.put<Institucion>(`${this.base}/institucion`, datos));
      this._institucion.set(actualizada);
      return actualizada;
    } catch (err) {
      throw new Error(extraerErrorApi(err, 'No se pudo actualizar la institución.'));
    }
  }

  // ---------- Internos ----------

  private upsert<T extends ConId>(store: WritableSignal<T[]>, guardado: T): void {
    store.update((list) =>
      list.some((x) => x.id === guardado.id) ? list.map((x) => (x.id === guardado.id ? guardado : x)) : [...list, guardado],
    );
  }

  private actualizarOrden(ordenId: Id, fn: (o: Orden) => Orden): void {
    this._ordenes.update((list) => list.map((o) => (o.id === ordenId ? fn(o) : o)));
  }

  private reemplazarOrden(actualizada: Orden): void {
    this._ordenes.update((list) => list.map((o) => (o.id === actualizada.id ? actualizada : o)));
  }
}

export function tipoDeArchivo(nombre: string): TipoArchivo {
  return /\.(dcm|dicom)$/i.test(nombre) ? 'dicom' : 'pdf';
}

function extraerErrorApi(err: unknown, fallback: string): string {
  if (err instanceof HttpErrorResponse) {
    if (err.status === 403) return 'No tienes permisos para realizar esta acción.';
    if (err.status === 409) return err.error?.detail || err.error?.title || 'Conflicto con el estado actual o registro duplicado.';
    if (err.status === 413) return 'El archivo supera el límite permitido de 500 MB.';
    if (err.error?.detail) return err.error.detail;
    if (err.error?.errors) {
      const primero = Object.values(err.error.errors).flat()[0];
      if (typeof primero === 'string') return primero;
    }
  }
  return fallback;
}
