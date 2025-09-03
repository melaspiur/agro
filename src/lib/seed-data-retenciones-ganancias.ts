
type RetencionGananciasData = {
    codigo: number;
    descripcion: string;
    inscripto: number; // Stored as a decimal, e.g., 0.02 for 2%
    noInscripto: number;
    montoNoSujeto: number;
};

export const initialRetencionesGanancias: RetencionGananciasData[] = [
    { codigo: 1, descripcion: 'Venta de Cereales', inscripto: 0.02, noInscripto: 0.28, montoNoSujeto: 120000 },
    { codigo: 2, descripcion: 'Intereses', inscripto: 0.06, noInscripto: 0.28, montoNoSujeto: 120000 },
    { codigo: 3, descripcion: 'Honorarios', inscripto: 0.06, noInscripto: 0.28, montoNoSujeto: 120000 },
    { codigo: 4, descripcion: 'Alquileres', inscripto: 0.06, noInscripto: 0.28, montoNoSujeto: 120000 },
    { codigo: 5, descripcion: 'Transporte', inscripto: 0.02, noInscripto: 0.28, montoNoSujeto: 120000 },
    { codigo: 6, descripcion: 'Servicios', inscripto: 0.02, noInscripto: 0.28, montoNoSujeto: 120000 },
    { codigo: 78, descripcion: 'Enajenacion de Bienes Muebles y Bienes de Cambio', inscripto: 0.02, noInscripto: 0.28, montoNoSujeto: 224000 },
];
