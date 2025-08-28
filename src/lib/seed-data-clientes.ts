type ClienteData = {
  cuit: string;
  nombre: string;
  domicilio: string;
  localidad: string;
  provincia: string;
  mail: string;
  telefono: string;
  retencionIIBB: number;
  retencionGanancias: string;
};

export const initialClientes: ClienteData[] = [
  { cuit: '33530143959', nombre: 'Coop. Agr. Gan. Ltda. Adolfo Alsina', domicilio: 'San Martín 1000', localidad: 'Carhue', provincia: 'Buenos Aires', mail: '', telefono: '', retencionIIBB: 0, retencionGanancias: 'Bienes' },
  { cuit: '30708641460', nombre: 'MILLAGRO SA', domicilio: 'RN 33 KM 202', localidad: 'GUAMINI', provincia: 'Buenos Aires', mail: '', telefono: '', retencionIIBB: 0, retencionGanancias: 'Bienes' },
  { cuit: '33526349569', nombre: 'COOP. AGR. GAN. LTDA. PUAN', domicilio: 'ESPAÑA 221', localidad: 'PUAN', provincia: 'Buenos Aires', mail: '', telefono: '', retencionIIBB: 0, retencionGanancias: 'Bienes' },
  { cuit: '30531315312', nombre: 'MOLINO HARINERO CARHUE', domicilio: 'GUIDO 1982', localidad: 'CABA', provincia: 'Caba', mail: '', telefono: '', retencionIIBB: 0, retencionGanancias: 'Bienes' },
  { cuit: '30710231199', nombre: 'GREGORIO ABERASTURI SRL', domicilio: 'Moreno 1141', localidad: 'Carhue', provincia: 'Buenos Aires', mail: '', telefono: '', retencionIIBB: 0, retencionGanancias: 'Bienes' },
  { cuit: '30537283595', nombre: 'BERTOLAMI CEREALES SA', domicilio: '12 de octubre 1003', localidad: 'Coronel Suarez', provincia: 'Buenos Aires', mail: '', telefono: '', retencionIIBB: 0, retencionGanancias: 'Bienes' },
  { cuit: '33640187269', nombre: 'MARTIN Y ALONSO SRL', domicilio: 'Fundadores 423', localidad: 'Huanguelen', provincia: 'Buenos Aires', mail: '', telefono: '', retencionIIBB: 0, retencionGanancias: 'Bienes' },
  { cuit: '30710915969', nombre: 'GRUPO TRESNAL S.R.L.', domicilio: 'Ruta 200 Km 90', localidad: 'Navarro', provincia: 'Buenos Aires', mail: '', telefono: '', retencionIIBB: 0, retencionGanancias: 'Bienes' },
  { cuit: '30532953835', nombre: 'COOP. AGROP. GRAL. SAN MARTIN CORONEL SUAREZ', domicilio: 'Mitre 1487', localidad: 'Coronel Suarez', provincia: 'Buenos Aires', mail: '', telefono: '', retencionIIBB: 0, retencionGanancias: 'Bienes' },
  { cuit: '30525288826', nombre: 'LA ALIANZA COOP. AGR. GANAD.', domicilio: 'San martin', localidad: 'PIGUE', provincia: 'Buenos Aires', mail: '', telefono: '', retencionIIBB: 0, retencionGanancias: 'Bienes' },
  { cuit: '30717433242', nombre: 'SAN NICOLAS AGROINDUSTRIAL SA', domicilio: 'Acc. Ruta 60', localidad: 'Carhue', provincia: 'Buenos Aires', mail: '', telefono: '', retencionIIBB: 0, retencionGanancias: 'Bienes' }
];
