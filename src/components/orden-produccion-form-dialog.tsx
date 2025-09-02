
"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import * as z from "zod";
import { useEffect, useState, useCallback } from "react";
import { collection, getDocs } from "firebase/firestore";
import { getFirebaseInstances } from "@/lib/firebase";
import { Timestamp } from "firebase/firestore";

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
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { CalendarIcon } from "lucide-react";
import { format } from "date-fns";
import { Combobox } from "./ui/combobox";
import type { Campo } from "./campo-form-dialog";
import type { Lote } from "./lote-form-dialog";
import type { TipoProduccion } from "./tipo-produccion-form-dialog";
import { useCompany } from "@/context/company-context";

const ordenProduccionSchema = z.object({
  numero: z.coerce
    .number()
    .int({ message: "El número debe ser un entero." })
    .min(1, { message: "El número debe ser como mínimo 1." }),
  descripcion: z.string().min(1, "La descripción es requerida.").max(50, "Máximo 50 caracteres."),
  loteId: z.string().min(1, { message: "Debe seleccionar un lote." }),
  tipoProduccionId: z.string().min(1, { message: "Debe seleccionar un tipo de producción." }),
  campana: z.string().regex(/^\d{4}\/\d{4}$/, "El formato debe ser AAAA/AAAA (ej: 2024/2025)"),
  superficie: z.coerce.number().min(0.01, "La superficie debe ser mayor a 0."),
  fechaInicio: z.date({ required_error: "La fecha de inicio es requerida." }),
  fechaCierre: z.date({ required_error: "La fecha de cierre es requerida." }),
  estado: z.enum(["Planificada", "En Curso", "Cosechada", "Cerrada"]),
});

export type OrdenProduccion = z.infer<typeof ordenProduccionSchema> & {
    id?: string;
    loteNombre?: string;
    tipoProduccionNombre?: string;
    costoTotalAcumulado?: number;
    produccionTotalObtenida?: number;
};

interface OrdenProduccionFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (orden: Omit<OrdenProduccion, 'id'>) => Promise<void>;
  orden: OrdenProduccion | null;
  existingNumbers: number[];
}

export function OrdenProduccionFormDialog({ open, onOpenChange, onSave, orden, existingNumbers }: OrdenProduccionFormDialogProps) {
  const { toast } = useToast();
  const { company } = useCompany();
  const [lotes, setLotes] = useState<Lote[]>([]);
  const [tipos, setTipos] = useState<TipoProduccion[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchData = useCallback(async () => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    setLoading(true);
    try {
      const [lotesSnap, tiposSnap, camposSnap] = await Promise.all([
        getDocs(collection(db, "lotes")),
        getDocs(collection(db, "tiposProduccion")),
        getDocs(collection(db, "campos"))
      ]);
      
      const camposMap = new Map(camposSnap.docs.map(doc => [doc.id, (doc.data() as Campo).nombre]));
      
      const lotesList = lotesSnap.docs.map(doc => {
          const data = doc.data() as Lote;
          return {
              id: doc.id,
              ...data,
              campoNombre: camposMap.get(data.campoId) || "N/A"
          }
      }).sort((a,b)=>a.codigo - b.codigo);

      setLotes(lotesList);
      setTipos(tiposSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as TipoProduccion)).sort((a,b)=>a.codigo - b.codigo));
    } catch (error) {
      toast({ title: "Error", description: "No se pudieron cargar los datos necesarios.", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [company, toast]);

  useEffect(() => {
    if (open) {
      fetchData();
    }
  }, [open, fetchData]);

  const formSchemaWithUniqueCode = ordenProduccionSchema.refine(
    (data) => {
      if (orden && orden.numero === data.numero) return true;
      return !existingNumbers.includes(data.numero);
    },
    {
      message: "Este número de orden ya existe.",
      path: ["numero"],
    }
  );

  const form = useForm<z.infer<typeof formSchemaWithUniqueCode>>({
    resolver: zodResolver(formSchemaWithUniqueCode),
  });

  useEffect(() => {
    if (open) {
      form.reset(orden ? {
          ...orden,
          fechaInicio: orden.fechaInicio instanceof Timestamp ? orden.fechaInicio.toDate() : orden.fechaInicio,
          fechaCierre: orden.fechaCierre instanceof Timestamp ? orden.fechaCierre.toDate() : orden.fechaCierre,
      } : {
        numero: undefined,
        descripcion: "",
        loteId: "",
        tipoProduccionId: "",
        campana: `${new Date().getFullYear()}/${new Date().getFullYear() + 1}`,
        superficie: undefined,
        fechaInicio: new Date(),
        fechaCierre: new Date(),
        estado: "Planificada",
      });
    }
  }, [open, orden, form]);

  function onSubmit(values: z.infer<typeof formSchemaWithUniqueCode>) {
    onSave(values);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{orden ? "Editar Orden de Producción" : "Crear Nueva Orden de Producción"}</DialogTitle>
          <DialogDescription>
            {orden ? "Modifica los detalles de la orden." : "Completa los detalles de la nueva orden."}
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 py-4">
            <div className="grid grid-cols-2 gap-4">
              <FormField control={form.control} name="numero" render={({ field }) => (<FormItem><FormLabel>Número de Orden</FormLabel><FormControl><Input type="number" placeholder="1" {...field} /></FormControl><FormMessage /></FormItem>)} />
              <FormField control={form.control} name="descripcion" render={({ field }) => (<FormItem><FormLabel>Descripción</FormLabel><FormControl><Input placeholder="Ej: Trigo Lote La Cuchilla" {...field} /></FormControl><FormMessage /></FormItem>)} />
            </div>
            <FormField control={form.control} name="campana" render={({ field }) => (<FormItem><FormLabel>Campaña</FormLabel><FormControl><Input placeholder="2024/2025" {...field} /></FormControl><FormMessage /></FormItem>)} />
            <FormField
              control={form.control}
              name="loteId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Lote</FormLabel>
                   <Combobox
                      options={lotes.map(l => ({ value: l.id!, label: `${l.codigo} - ${l.descripcion} - ${l.campoNombre}` }))}
                      value={field.value}
                      onChange={field.onChange}
                      placeholder={loading ? "Cargando..." : "Selecciona un lote"}
                      notfoundtext="No se encontraron lotes."
                      disabled={loading}
                    />
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField control={form.control} name="tipoProduccionId" render={({ field }) => (<FormItem><FormLabel>Cultivo / Tipo de Producción</FormLabel><Select onValueChange={field.onChange} value={field.value} defaultValue={field.value} disabled={loading}><FormControl><SelectTrigger><SelectValue placeholder={loading ? "Cargando..." : "Selecciona un tipo"} /></SelectTrigger></FormControl><SelectContent>{tipos.map(t => (<SelectItem key={t.id} value={t.id!}>{t.codigo} - {t.nombre}</SelectItem>))}</SelectContent></Select><FormMessage /></FormItem>)} />
             <div className="grid grid-cols-2 gap-4">
                 <FormField control={form.control} name="superficie" render={({ field }) => (<FormItem><FormLabel>Superficie (ha)</FormLabel><FormControl><Input type="number" placeholder="60" {...field} /></FormControl><FormMessage /></FormItem>)} />
                <FormField control={form.control} name="estado" render={({ field }) => (<FormItem><FormLabel>Estado</FormLabel><Select onValueChange={field.onChange} defaultValue={field.value}><FormControl><SelectTrigger><SelectValue placeholder="Selecciona un estado" /></SelectTrigger></FormControl><SelectContent>{["Planificada", "En Curso", "Cosechada", "Cerrada"].map(e => (<SelectItem key={e} value={e}>{e}</SelectItem>))}</SelectContent></Select><FormMessage /></FormItem>)} />
            </div>
             <div className="grid grid-cols-2 gap-4">
                 <FormField control={form.control} name="fechaInicio" render={({ field }) => (<FormItem className="flex flex-col"><FormLabel>Fecha de Inicio</FormLabel><Popover><PopoverTrigger asChild><Button variant={"outline"} className={cn("justify-start text-left font-normal", !field.value && "text-muted-foreground")}><CalendarIcon className="mr-2 h-4 w-4" />{field.value ? format(field.value, "dd/MM/yyyy") : <span>Seleccionar</span>}</Button></PopoverTrigger><PopoverContent className="w-auto p-0"><Calendar mode="single" selected={field.value} onSelect={field.onChange} initialFocus /></PopoverContent></Popover><FormMessage /></FormItem>)} />
                 <FormField control={form.control} name="fechaCierre" render={({ field }) => (<FormItem className="flex flex-col"><FormLabel>Fecha de Cierre</FormLabel><Popover><PopoverTrigger asChild><Button variant={"outline"} className={cn("justify-start text-left font-normal", !field.value && "text-muted-foreground")}><CalendarIcon className="mr-2 h-4 w-4" />{field.value ? format(field.value, "dd/MM/yyyy") : <span>Seleccionar</span>}</Button></PopoverTrigger><PopoverContent className="w-auto p-0"><Calendar mode="single" selected={field.value} onSelect={field.onChange} initialFocus /></PopoverContent></Popover><FormMessage /></FormItem>)} />
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>
              <Button type="submit">Guardar</Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
