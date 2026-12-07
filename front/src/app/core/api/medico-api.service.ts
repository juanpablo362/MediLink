import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map, timeout } from 'rxjs';

import { MedicoSessionService } from '@core/auth/medico-session.service';
import { OrdenVista } from './ordenes-vista.service';
import { apiUrl } from './api-url';
import { FiltrosOrdenesMedico, OrdenApi, Pagina, TokenApi } from './contracts';

@Injectable({ providedIn: 'root' })
export class MedicoApiService {
  private readonly http = inject(HttpClient);
  private readonly session = inject(MedicoSessionService);

  login(usuario: string, contrasena: string): Observable<TokenApi> {
    return this.http
      .post<TokenApi>(apiUrl('auth/login'), { usuario: usuario.trim(), contrasena, tipo: 'medico' })
      .pipe(timeout(20_000));
  }

  logout(token: string): Observable<void> {
    return this.http
      .post<void>(apiUrl('auth/logout'), null, {
        headers: new HttpHeaders({ Authorization: `Bearer ${token}` }),
      })
      .pipe(timeout(10_000));
  }

  listarOrdenes(filters: FiltrosOrdenesMedico): Observable<Pagina<OrdenVista>> {
    let params = new HttpParams().set('page', filters.page).set('pageSize', filters.pageSize);
    const q = filters.q?.trim();
    if (q) params = params.set('q', /^ML-\d+$/i.test(q) ? String(Number(q.slice(3))) : q);
    if (filters.estado) params = params.set('estado', filters.estado);
    if (filters.desde) params = params.set('desde', filters.desde);
    if (filters.hasta) params = params.set('hasta', filters.hasta);
    return this.http.get<Pagina<OrdenApi>>(apiUrl('ordenes'), { params }).pipe(
      timeout(20_000),
      map((page) => ({ ...page, items: page.items.map((order) => this.vista(order)) })),
    );
  }

  obtenerOrden(id: string): Observable<OrdenVista> {
    return this.http.get<OrdenApi>(apiUrl(`ordenes/${encodeURIComponent(id)}`)).pipe(
      timeout(20_000),
      map((order) => this.vista(order)),
    );
  }

  contenido(ordenId: string, estudioId: string, archivoId: string): Observable<Blob> {
    const path = `ordenes/${encodeURIComponent(ordenId)}/estudios/${encodeURIComponent(estudioId)}/adjuntos/${encodeURIComponent(archivoId)}/contenido`;
    return this.http.get(apiUrl(path), { responseType: 'blob' });
  }

  private vista(order: OrdenApi): OrdenVista {
    const detalle = order.estudios.map((e) => ({ ...e.estudio, adjuntos: e.adjuntos }));
    return {
      ...order,
      medico: undefined,
      medicoNombre: this.session.sesion()?.nombre ?? '',
      sucursal: undefined,
      estudiosDetalle: detalle,
      tieneDicom: detalle.some((e) => e.dicom),
      resultadosCargados: detalle.filter((e) => e.adjuntos.length > 0).length,
      vencida: order.estado === 'abierta' && Date.parse(order.fechaEntrega) < Date.now(),
    };
  }
}
