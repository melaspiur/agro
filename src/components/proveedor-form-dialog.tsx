
"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import * as z from "zod";
import { useEffect, useState, useCallback } from "react";
import { collection, getDocs } from "firebase/firestore";
import { getFirebaseInstances } from "@/lib/firebase";

import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { RetencionGanancias } from "./retencion-ganancias-form-dialog";
import { useToast } from "@/hooks/use-toast";
import { useCompany } from "@/context/company-context";


// Función de validación de CUIT
const validateCuit = (cuit: string): boolean => {
  if (typeof cuit !== 'string' || cuit.length !== 11 || !/^\d+$/.test(cuit)) {
    return false;
  }

  const cuitArray = cuit.split('').map(Number);
  const DNI = cuitArray.slice(2, 10);
  const verificador = cuitArray[10];

  const coeficientes = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  let suma = 0;
  for (let i = 0; i < 10; i++) {
    suma += cuitArray[i] * coeficientes[i];
  }

  const resto = suma % 11;
  const digitoVerificadorCalculado = resto === 0 ? 0 : (resto === 1 ? 9 : 11 - resto);

  return verificador === digitoVerificadorCalculado;
};


const proveedorSchemaBase = z.object({
  cuit: z.string()
    .length(11, { message: "El CUIT debe tener 11 dígitos." })
    .regex(/^\d{11}$/, { message: "El CUIT debe contener solo números." })
    .refine(validateCuit, { message: "El CUIT ingresado no es válido." }),
  nombre: z.string()
    .min(1, { message: "El nombre es requerido." })
    .max(60, { message: "El nombre no puede tener más de 60 caracteres." }),
  domicilio: z.string()
    .min(1, { message: "El domicilio es requerido." })
    .max(60, { message: "El domicilio no puede tener más de 60 caracteres." }),
  localidad: z.string().min(1, { message: "La localidad es requerida." }),
  provincia: z.string().min(1, { message: "Debe seleccionar una provincia." }),
  mail: z.string().email({ message: "El formato del mail no es válido." }).or(z.literal('')).optional(),
  telefono: z.string().optional(),
  condicionGanancias: z.string().optional(),
  retencionIIBB: z.coerce.number().optional(),
  retencionGanancias: z.coerce.number({required_error: "Debe seleccionar un régimen de retención."}),
});

export type Proveedor = z.infer<typeof proveedorSchemaBase> & { id?: string };

interface ProveedorFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (proveedor: Omit<Proveedor, 'id'>) => Promise<void>;
  proveedor: Proveedor | null;
  existingCuits: string[];
}

const provincias = [
    "Buenos Aires",
    "Caba",
    "La Pampa",
    "Santa Fe",
    "Cordoba",
    "Mendoza",
    "Entre Rios"
];

const condicionesGanancias = [
    "Inscripto",
    "No Inscripto",
    "Monotributo",
    "Exento",
    "No Alcanzado",
    "Profesionales y Oficios",
    "Director de Sociedades Anónimas",
];


export function ProveedorFormDialog({ open, onOpenChange, onSave, proveedor, existingCuits }: ProveedorFormDialogProps) {
  const { toast } = useToast();
  const { company } = useCompany();
  const [retencionesGanancias, setRetencionesGanancias] = useState<RetencionGanancias[]>([]);
  const [loadingRetenciones, setLoadingRetenciones] = useState(true);

  const fetchRetencionesGanancias = useCallback(async () => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);

    setLoadingRetenciones(true);
    try {
      const querySnapshot = await getDocs(collection(db, "retencionesGanancias"));
      setRetencionesGanancias(querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as RetencionGanancias)).sort((a,b) => a.codigo - b.codigo));
    } catch(error) {
       toast({ title: "Error", description: "No se pudieron cargar los regímenes de retención de ganancias.", variant: "destructive" });
    } finally {
        setLoadingRetenciones(false);
    }
  }, [company, toast]);

  useEffect(() => {
    if (open) {
      fetchRetencionesGanancias();
    }
  }, [open, fetchRetencionesGanancias]);


  const formSchema = proveedorSchemaBase.refine(
    (data) => {
      // If we are editing, the CUIT can be the same as the current proveedor's CUIT
      if (proveedor && proveedor.cuit === data.cuit) {
        return true;
      }
      // For a new proveedor or when changing the CUIT, it must not exist.
      return !existingCuits.includes(data.cuit);
    },
    {
      message: "Este CUIT ya está registrado.",
      path: ["cuit"],
    }
  );

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: proveedor || {
      cuit: "",
      nombre: "",
      domicilio: "",
      localidad: "",
      provincia: "",
      mail: "",
      telefono: "",
      condicionGanancias: "",
      retencionIIBB: undefined,
      retencionGanancias: undefined,
    },
  });

  useEffect(() => {
    if (open) {
      form.reset(proveedor || {
        cuit: "",
        nombre: "",
        domicilio: "",
        localidad: "",
        provincia: "",
        mail: "",
        telefono: "",
        condicionGanancias: "",
        retencionIIBB: undefined,
        retencionGanancias: undefined,
      });
    }
  }, [open, proveedor, form]);

  function onSubmit(values: z.infer<typeof formSchema>) {
    const dataToSave = {
        ...values,
        condicionGanancias: values.condicionGanancias ?? "",
        retencionIIBB: values.retencionIIBB ?? 0,
        retencionGanancias: values.retencionGanancias,
    };
    onSave(dataToSave);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md flex flex-col max-h-[90vh]">
        <DialogHeader>
          <DialogTitle>{proveedor ? "Editar Proveedor" : "Crear Nuevo Proveedor"}</DialogTitle>
          <DialogDescription>
            {proveedor ? "Modifica los detalles del proveedor." : "Completa los detalles para crear un nuevo proveedor."}
          </DialogDescription>
        </DialogHeader>
        <div className="flex-grow overflow-y-auto pr-4 -mr-4">
            <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 pr-4">
                <FormField
                control={form.control}
                name="cuit"
                render={({ field }) => (
                    <FormItem>
                    <FormLabel>CUIT</FormLabel>
                    <FormControl>
                        <Input placeholder="Ej: 30708090105" {...field} />
                    </FormControl>
                    <FormMessage />
                    </FormItem>
                )}
                />
                <FormField
                control={form.control}
                name="nombre"
                render={({ field }) => (
                    <FormItem>
                    <FormLabel>Nombre o Razón Social</FormLabel>
                    <FormControl>
                        <Input placeholder="Nombre del proveedor" {...field} />
                    </FormControl>
                    <FormMessage />
                    </FormItem>
                )}
                />
                <FormField
                control={form.control}
                name="domicilio"
                render={({ field }) => (
                    <FormItem>
                    <FormLabel>Domicilio</FormLabel>
                    <FormControl>
                        <Input placeholder="Calle y número" {...field} />
                    </FormControl>
                    <FormMessage />
                    </FormItem>
                )}
                />
                <FormField
                control={form.control}
                name="localidad"
                render={({ field }) => (
                    <FormItem>
                    <FormLabel>Localidad</FormLabel>
                    <FormControl>
                        <Input placeholder="Ciudad o localidad" {...field} />
                    </FormControl>
                    <FormMessage />
                    </FormItem>
                )}
                />
                <FormField
                  control={form.control}
                  name="provincia"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Provincia</FormLabel>
                      <Select onValueChange={field.onChange} defaultValue={field.value}>
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder="Seleccione una provincia" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {provincias.map(p => (
                            <SelectItem key={p} value={p}>{p}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="condicionGanancias"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Condición Ganancias</FormLabel>
                      <Select onValueChange={field.onChange} defaultValue={field.value}>
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder="Seleccione una condición"/>
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {condicionesGanancias.map(c => (
                            <SelectItem key={c} value={c}>{c}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="retencionIIBB"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Alícuota Ret. IIBB (%)</FormLabel>
                      <FormControl>
                        <Input type="number" placeholder="Ej: 3.5" {...field} readOnly />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                 <FormField
                  control={form.control}
                  name="retencionGanancias"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Régimen Ret. Ganancias</FormLabel>
                      <Select onValueChange={(v) => field.onChange(Number(v))} value={String(field.value) || undefined} disabled={loadingRetenciones}>
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder={loadingRetenciones ? "Cargando..." : "Seleccione un régimen"} />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {retencionesGanancias.map(c => (
                            <SelectItem key={c.id} value={String(c.codigo)}>{c.descripcion}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                control={form.control}
                name="mail"
                render={({ field }) => (
                    <FormItem>
                    <FormLabel>Email (Opcional)</FormLabel>
                    <FormControl>
                        <Input placeholder="email@ejemplo.com" {...field} />
                    </FormControl>
                    <FormMessage />
                    </FormItem>
                )}
                />
                <FormField
                control={form.control}
                name="telefono"
                render={({ field }) => (
                    <FormItem>
                    <FormLabel>Teléfono (Opcional)</FormLabel>
                    <FormControl>
                        <Input placeholder="Número de teléfono" {...field} />
                    </FormControl>
                    <FormMessage />
                    </FormItem>
                )}
                />
                 {/* This button is inside the scrollable area but will be triggered by the footer button */}
                <button type="submit" id="proveedor-form-submit-button" className="hidden"></button>
            </form>
            </Form>
        </div>
        <DialogFooter className="mt-4 pt-4 border-t">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>
            <Button type="submit" onClick={form.handleSubmit(onSubmit)}>
              Guardar
            </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
