type MedioFinancieroData = {
  codigo: number;
  nombre: string;
  cuentaContable: string;
};

export const initialMediosFinancieros: MedioFinancieroData[] = [
  { codigo: 1, nombre: 'Efectivo', cuentaContable: '10100201' },
  { codigo: 2, nombre: 'Dolares Estadounidenses u$s -.', cuentaContable: '10100100' },
  { codigo: 3, nombre: 'Banco provincia', cuentaContable: '10100201' },
  { codigo: 4, nombre: 'Banco Nacion', cuentaContable: '10100202' },
  { codigo: 10, nombre: 'Tarjeta Visa', cuentaContable: '10100401' },
  { codigo: 11, nombre: 'Tarjeta Procampo', cuentaContable: '10100401' },
  { codigo: 12, nombre: 'Tarjeta AgroNacion', cuentaContable: '10100402' },
  { codigo: 21, nombre: 'Sicore Retencion Ganancias', cuentaContable: '10201005' },
  { codigo: 91, nombre: 'Cheques de Terceros', cuentaContable: '10100500' },
];
