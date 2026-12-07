import { Adjunto, EstadoOrden, Estudio, Orden, Paciente, RolUsuario, Sucursal } from '@core/models';

export interface Pagina<T> {
  items: T[];
  pageNumber: number;
  pageSize: number;
  total: number;
}

export interface SesionApi {
  id: string;
  nombre: string;
  tipo: 'lab' | 'medico';
  rol: RolUsuario | 'medico';
  sucursales: Sucursal[];
}

export interface TokenApi {
  accessToken: string;
  tokenType: string;
  expira: string;
  sesion: SesionApi;
}

export interface OrdenApi extends Orden {
  paciente: Paciente;
  estudios: { estudioId: string; adjuntos: Adjunto[]; estudio: Estudio }[];
}

export interface FiltrosOrdenesMedico {
  page: number;
  pageSize: number;
  q?: string;
  estado?: EstadoOrden;
  desde?: string;
  hasta?: string;
}

export interface SolicitudDescarga {
  ordenId: string;
  estudioId: string;
  archivo: Adjunto;
}

export interface OrdenCompartida {
  id: string;
  folio: number;
  fechaEntrega: string;
  estado: EstadoOrden;
  estudios: {
    estudioId: string;
    clave: string;
    nombre: string;
    dicom: boolean;
    adjuntos: Adjunto[];
  }[];
}

export interface ResultadosCompartidos {
  pacienteNombre: string;
  expira: string;
  ordenes: OrdenCompartida[];
}
