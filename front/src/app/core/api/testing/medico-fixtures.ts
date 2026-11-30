import { OrdenApi, TokenApi } from '../contracts';

export function tokenMedico(): TokenApi {
  return {
    accessToken: 'test-token.signature',
    tokenType: 'Bearer',
    expira: new Date(Date.now() + 1_800_000).toISOString(),
    sesion: {
      id: 'medico-1',
      nombre: 'Dra. Pruebas',
      tipo: 'medico',
      rol: 'medico',
      sucursales: [],
    },
  };
}

export function ordenMedico(): OrdenApi {
  return {
    id: 'orden-1',
    folio: 1040,
    pacienteId: 'paciente-1',
    medicoId: 'medico-1',
    medicoExterno: null,
    sucursalId: 'sucursal-1',
    estado: 'cerrada',
    fechaRegistro: '2026-11-20T10:00:00Z',
    fechaEntrega: '2026-11-21T18:00:00Z',
    fechaCierre: '2026-11-21T12:00:00Z',
    entrega: { impreso: true, correo: false, whatsapp: false },
    total: 350,
    notas: '',
    paciente: {
      id: 'paciente-1',
      nombre: 'Paciente real de API',
      apellidos: 'Pruebas',
      fechaNacimiento: '1990-01-01',
      sexo: 'F',
      telefono: '',
      correo: '',
    },
    estudios: [
      {
        estudioId: 'estudio-1',
        estudio: {
          id: 'estudio-1',
          clave: 'TC',
          nombre: 'Estudio de API',
          area: 'Imagen',
          precio: 350,
          diasEntrega: 1,
          dicom: true,
        },
        adjuntos: [
          {
            id: 'archivo-1',
            nombre: 'resultado.pdf',
            tipo: 'pdf',
            tamano: 100,
            fecha: '2026-11-21T12:00:00Z',
          },
          {
            id: 'archivo-2',
            nombre: 'imagen.dcm',
            tipo: 'dicom',
            tamano: 500,
            fecha: '2026-11-21T12:00:00Z',
          },
        ],
      },
    ],
  };
}
