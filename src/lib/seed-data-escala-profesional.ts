
type EscalaProfesionalData = {
    importeDesde: number;
    importeHasta: number;
    base: number;
    porcentaje: number;
    excedente: number;
};

export const initialEscalaProfesional: EscalaProfesionalData[] = [
    { importeDesde: 0, importeHasta: 100000, base: 0, porcentaje: 5, excedente: 0 },
    { importeDesde: 100000.01, importeHasta: 200000, base: 5000, porcentaje: 9, excedente: 100000 },
    { importeDesde: 200000.01, importeHasta: 300000, base: 14000, porcentaje: 12, excedente: 200000 },
    { importeDesde: 300000.01, importeHasta: 400000, base: 26000, porcentaje: 15, excedente: 300000 },
    { importeDesde: 400000.01, importeHasta: 600000, base: 41000, porcentaje: 19, excedente: 400000 },
    { importeDesde: 600000.01, importeHasta: 800000, base: 79000, porcentaje: 23, excedente: 600000 },
    { importeDesde: 800000.01, importeHasta: 1200000, base: 125000, porcentaje: 27, excedente: 800000 },
    { importeDesde: 1200000.01, importeHasta: 1600000, base: 233000, porcentaje: 31, excedente: 1200000 },
    { importeDesde: 1600000.01, importeHasta: 999999999, base: 357000, porcentaje: 35, excedente: 1600000 },
];
