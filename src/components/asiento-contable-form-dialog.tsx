
"use client";

import React, { useState, useEffect, useCallback } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useFieldArray, Controller } from "react-hook-form";
import * as z from "zod";
import { collection, getDocs, query, orderBy, where, doc, getDoc } from "firebase/firestore";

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
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CalendarIcon, PlusCircle, Trash2 } from "lucide-react";
import { Calendar } from "./ui/calendar";
import { format, parse } from "date-fns";
import { useToast } from "@/hooks/use-toast";
import { useCompany } from "@/context/company-context";
import { getFirebaseInstances } from "@/lib/firebase";
import { cn } from "@/lib/utils";
import { Account } from "./account-form-dialog";
import { Combobox } from "./ui/combobox";
import { CurrencyInput } from "./currency-input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/table";
import { ScrollArea } from "./ui/scroll-area";
import Loader from "./loader";

// Schemas
const detalleSchema = z.object({
  cuentaCodigo: z.string().min(1, "Debe seleccionar una cuenta."),
  descripcion: z.string().max(100, "Máximo 100 caracteres.").optional(),
  debe: z.coerce.number().min(0),
  haber: z.coerce.number().min(0),
});

const comprobanteSchema = z.object({
  fecha: z.date({ required_error: "La fecha es requerida." }),
  numero: z.coerce.number().int().positive("El número debe ser positivo."),
  descripcion: z.string().min(1, "La descripción es requerida.").max(100),
  detalles: z.array(detalleSchema).min(1, "Debe haber al menos un detalle."),
}).refine(data => {
    const totalDebe = data.detalles.reduce((sum, d) => sum + d.debe, 0);
    const totalHaber = data.detalles.reduce((sum, d) => sum + d.haber, 0);
    return Math.abs(totalDebe - totalHaber) < 0.01;
}, {
    message: "El total del Debe debe ser igual al total del Haber.",
    path: ["detalles"],
});

// Types
export type DetalleAsiento = z.infer<typeof detalleSchema>;
export type ComprobanteContable = {
    id?: string;
    fecha: Date;
    periodo: string;
    numero: number;
    descripcion: string;
    tipo: 'Manual' | 'Venta' | 'Compra' | 'Pagos' | 'Cobranzas' | 'Transacciones' | 'OP' | 'Inicial' | 'Cierre';
    origenId?: string; 
};

interface AsientoContableFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (data: Omit<ComprobanteContable, 'id' | 'fecha'> & { fecha: Date, detalles: DetalleAsiento[] }) => Promise<boolean>;
  asiento: (ComprobanteContable & { detalles?: DetalleAsiento[] }) | null;
  isSaving: boolean;
  readOnly?: boolean;
}

export function AsientoContableFormDialog({ open, onOpenChange, onSave, asiento, isSaving, readOnly = false }: AsientoContableFormDialogProps) {
  const { toast } = useToast();
  const { company } = useCompany();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loading, setLoading] = useState(true);

  const form = useForm<z.infer<typeof comprobanteSchema>>({
    resolver: zodResolver(comprobanteSchema),
    mode: "onChange",
  });
  
  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: "detalles",
  });

  const fetchData = useCallback(async () => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    setLoading(true);
    try {
        const accQuery = query(collection(db, "accounts"), orderBy("codigo"));
        const configDocRef = doc(db, "configuracion", "numeracion");
        
        let initialNumero = 0;

        const [accountsSnap, configSnap, detallesSnap] = await Promise.all([
            getDocs(accQuery),
            getDoc(configDocRef),
            asiento?.id ? getDocs(query(collection(db, "DetalleAsiento"), where("comprobanteContableId", "==", asiento.id))) : null
        ]);
        
        if (configSnap.exists()) {
            initialNumero = (configSnap.data().ultimoAsientoContable || 0) + 1;
        } else {
             initialNumero = 1; // Fallback
        }

        const accountsList = accountsSnap.docs
            .map(doc => ({ id: doc.id, ...doc.data() } as Account))
            .filter(acc => acc.movimiento === true);
        setAccounts(accountsList);
        
        const detallesData = detallesSnap ? detallesSnap.docs.map(doc => doc.data() as DetalleAsiento) : [{ cuentaCodigo: "", debe: 0, haber: 0, descripcion: "" }];
        
        form.reset({
            fecha: asiento?.fecha || new Date(),
            numero: asiento?.numero || initialNumero,
            descripcion: asiento?.descripcion || '',
            detalles: detallesData.length > 0 ? detallesData : [{ cuentaCodigo: "", debe: 0, haber: 0, descripcion: "" }],
        });

    } catch (error) {
        console.error("Error fetching data:", error);
        toast({ title: "Error de Carga", description: "No se pudieron cargar las cuentas contables." });
    } finally {
        setLoading(false);
    }
  }, [company, toast, asiento, form]);
  
  useEffect(() => {
    if(open) fetchData();
  }, [open, fetchData]);

  async function onSubmit(values: z.infer<typeof comprobanteSchema>) {
    const dataToSave = {
        ...values,
        periodo: format(values.fecha, 'MM/yyyy'),
    };
    const success = await onSave(dataToSave);
    if (success) {
        onOpenChange(false);
    }
  }
  
  const watchDetalles = form.watch("detalles");
  const totalDebe = (watchDetalles || []).reduce((sum, d) => sum + d.debe, 0);
  const totalHaber = (watchDetalles || []).reduce((sum, d) => sum + d.haber, 0);
  const diferencia = totalDebe - totalHaber;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>{readOnly ? 'Consultar Asiento' : (asiento ? `Editar Asiento Manual N° ${asiento.numero}` : "Crear Nuevo Asiento Manual")}</DialogTitle>
          <DialogDescription>
            {readOnly ? `Visualizando detalles del asiento N° ${asiento?.numero}.` : 'Complete los detalles del asiento. El total del Debe debe ser igual al Haber.'}
            </DialogDescription>
        </DialogHeader>
        {loading ? <Loader /> : (
            <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 flex-grow flex flex-col min-h-0">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <FormField control={form.control} name="fecha" render={({ field }) => (<FormItem className="flex flex-col"><FormLabel>Fecha</FormLabel><Popover><PopoverTrigger asChild><Button variant={"outline"} className={cn("justify-start text-left font-normal", !field.value && "text-muted-foreground")} disabled={readOnly}><CalendarIcon className="mr-2 h-4 w-4" />{field.value ? format(field.value, "dd/MM/yyyy") : <span>Seleccione</span>}</Button></PopoverTrigger><PopoverContent className="w-auto p-0"><Calendar mode="single" selected={field.value} onSelect={field.onChange} initialFocus /></PopoverContent></Popover><FormMessage /></FormItem>)} />
                    <FormField control={form.control} name="numero" render={({ field }) => (<FormItem><FormLabel>Número</FormLabel><FormControl><Input type="number" {...field} value={field.value ?? ''} disabled /></FormControl><FormMessage /></FormItem>)} />
                    <FormField control={form.control} name="descripcion" render={({ field }) => (<FormItem><FormLabel>Descripción General</FormLabel><FormControl><Input {...field} disabled={readOnly} /></FormControl><FormMessage /></FormItem>)} />
                </div>

                <div className="flex-grow relative">
                <ScrollArea className="absolute inset-0">
                    <Table className="text-sm">
                        <TableHeader>
                            <TableRow>
                                <TableHead className="w-[35%]">Cuenta</TableHead>
                                <TableHead className="w-[30%]">Descripción</TableHead>
                                <TableHead className="w-[15%] text-right">Debe</TableHead>
                                <TableHead className="w-[15%] text-right">Haber</TableHead>
                                {!readOnly && <TableHead className="w-[5%]"><span className="sr-only">Del</span></TableHead>}
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {fields.map((field, index) => (
                                <TableRow key={field.id}>
                                    <TableCell><Controller name={`detalles.${index}.cuentaCodigo`} control={form.control} render={({ field }) => <Combobox options={accounts.map(a => ({ value: a.codigo, label: `${a.codigo} - ${a.nombre}` }))} value={field.value} onChange={field.onChange} notfoundtext="No encontrada." placeholder="Seleccione..." disabled={readOnly} /> } /></TableCell>
                                    <TableCell><Controller name={`detalles.${index}.descripcion`} control={form.control} render={({ field }) => <Input {...field} value={field.value || ''} disabled={readOnly} /> } /></TableCell>
                                    <TableCell><Controller name={`detalles.${index}.debe`} control={form.control} render={({ field }) => <CurrencyInput value={field.value} onChange={field.onChange} disabled={readOnly} /> } /></TableCell>
                                    <TableCell><Controller name={`detalles.${index}.haber`} control={form.control} render={({ field }) => <CurrencyInput value={field.value} onChange={field.onChange} disabled={readOnly} /> } /></TableCell>
                                    {!readOnly && <TableCell><Button type="button" variant="ghost" size="icon" onClick={() => remove(index)}><Trash2 className="h-4 w-4 text-destructive" /></Button></TableCell>}
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </ScrollArea>
                </div>
                 {!readOnly && <Button type="button" variant="outline" size="sm" className="mt-2 flex-shrink-0" onClick={() => append({ cuentaCodigo: "", debe: 0, haber: 0, descripcion: "" })}><PlusCircle className="mr-2 h-4 w-4" /> Agregar Línea</Button>}
                
                <div className="flex justify-between items-center font-bold text-lg border-t pt-4 flex-shrink-0">
                    <div className={cn(diferencia !== 0 && "text-destructive")}>Diferencia: {diferencia.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</div>
                    <div className="flex gap-8">
                        <span>Debe: {totalDebe.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</span>
                        <span>Haber: {totalHaber.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</span>
                    </div>
                </div>
                {form.formState.errors.detalles?.root && <p className="text-sm font-medium text-destructive flex-shrink-0">{form.formState.errors.detalles.root.message}</p>}
                
                <DialogFooter className="flex-shrink-0">
                    <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cerrar</Button>
                    {!readOnly && <Button type="submit" loading={isSaving}>Guardar Asiento</Button>}
                </DialogFooter>
            </form>
            </Form>
        )}
      </DialogContent>
    </Dialog>
  );
}

