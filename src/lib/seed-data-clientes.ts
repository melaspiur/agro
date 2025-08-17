type ClienteData = {
  cuit: string;
  nombre: string;
  domicilio: string;
  localidad: string;
  provincia: string;
  mail: string;
  telefono: string;
};

// Se deja el array vacío para futuras cargas masivas de datos.
export const initialClientes: ClienteData[] = [];
