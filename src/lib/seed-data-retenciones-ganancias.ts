
type RetencionGananciasData = {
    codigo: number;
    descripcion: string;
    inscripto: number; // Stored as a whole number, e.g., 2 for 2%
    noInscripto: number;
    montoNoSujeto: number;
};

export const initialRetencionesGanancias: RetencionGananciasData[] = [
    { codigo: 1, descripcion: 'Venta de Cereales', inscripto: 2, noInscripto: 28, montoNoSujeto: 120000 },
    { codigo: 2, descripcion: 'Intereses', inscripto: 6, noInscripto: 28, montoNoSujeto: 120000 },
    { codigo: 3, descripcion: 'Honorarios', inscripto: 6, noInscripto: 28, montoNoSujeto: 120000 },
    { codigo: 4, descripcion: 'Alquileres', inscripto: 6, noInscripto: 28, montoNoSujeto: 120000 },
    { codigo: 5, descripcion: 'Transporte', inscripto: 2, noInscripto: 28, montoNoSujeto: 120000 },
    { codigo: 6, descripcion: 'Servicios', inscripto: 2, noInscripto: 28, montoNoSujeto: 120000 },
    { codigo: 78, descripcion: 'Enajenacion de Bienes Muebles y Bienes de Cambio', inscripto: 2, noInscripto: 28, montoNoSujeto: 224000 },
];
