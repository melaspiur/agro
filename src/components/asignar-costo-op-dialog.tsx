"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useForm, useFieldArray, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "@/lib/firebase";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CurrencyInput } from "@/components/currency-input";
import { useToast } from "@/hooks/use-toast";
import Loader from "./loader";
import type { OrdenProduccion } from "./orden-produccion-form-dialog";
import { Combobox, ComboboxOption } from "./ui/combobox";
import { PlusCircle, Trash2 } from "lucide-react";

const asignacionSchema = z.object({
  ordenProduccion: z.object({ id: z.string(), label: z.string() }),
  monto: z.coerce.number().positive("El monto debe ser mayor a cero."),
});

const createFormSchema = (montoTotal: number) => z.object({
    asignaciones: z.array(asignacionSchema).min(1, "Debe agregar al menos una asignación."),
}).refine(data => {
    const totalAsignado = data.asignaciones.reduce((sum, item) => sum + (item.monto || 0), 0);
    return Math.abs(totalAsignado - montoTotal) < 0.01;
}, {
    message: `La suma de los montos imputados debe ser igual al total de ${montoTotal.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}.`,
    path: ["asignaciones"],
});

export type AsignacionOP = {
    ordenProduccionId: string;
    porcentaje: number;
};

interface AsignarCostoOPDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (asignaciones: AsignacionOP[]) => void;
  montoTotalAImputar: number;
  asignacionesPrevias: AsignacionOP[];
}

export function AsignarCostoOPDialog({ open, onOpenChange, onSave, montoTotalAImputar, asignacionesPrevias }: AsignarCostoOPDialogProps) {
  const { toast } = useToast();
  const [ordenes, setOrdenes] = useState<ComboboxOption[]>([]);
  const [loading, setLoading] = useState(true);

  const formSchema = createFormSchema(montoTotalAImputar);

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      asignaciones: [],
    },
    mode: "onChange",
  });

  const { fields, append, remove, update } = useFieldArray({
    control: form.control,
    name: "asignaciones",
  });

  const fetchOrdenes = useCallback(async () => {
    setLoading(true);
    try {
      const q = query(collection(db, "ordenesProduccion"), where("estado", "in", ["Planificada", "En Curso"]));
      const querySnapshot = await getDocs(q);
      const ordenesList = querySnapshot.docs
        .map(doc => ({ id: doc.id, ...doc.data() } as OrdenProduccion))
        .sort((a,b)=>a.numero - b.numero)
        .map(op => ({ value: op.id!, label: `${op.numero} - ${op.descripcion}` }));
      setOrdenes(ordenesList);
      
      const previas = asignacionesPrevias.map(p => {
          const orden = ordenesList.find(o => o.value === p.ordenProduccionId);
          return {
              ordenProduccion: { id: p.ordenProduccionId, label: orden?.label || 'Orden no encontrada' },
              monto: (p.porcentaje / 100) * montoTotalAImputar,
          }
      });
      form.setValue('asignaciones', previas);

    } catch (error) {
      toast({ title: "Error", description: "No se pudieron cargar las órdenes de producción.", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [toast, form, asignacionesPrevias, montoTotalAImputar]);

  useEffect(() => {
    if (open) {
      fetchOrdenes();
    }
  }, [open, fetchOrdenes]);
  
  const watchAsignaciones = form.watch("asignaciones");
  const totalMontoAsignado = watchAsignaciones.reduce((acc, item) => acc + (item.monto || 0), 0);

  function onSubmit(data: z.infer<typeof formSchema>) {
    const resultado: AsignacionOP[] = data.asignaciones.map(a => ({
        ordenProduccionId: a.ordenProduccion.id,
        porcentaje: montoTotalAImputar > 0 ? (a.monto / montoTotalAImputar) * 100 : 0,
    }));
    onSave(resultado);
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Asignar Costo a Órdenes de Producción</DialogTitle>
          <DialogDescription>
            Agregue las órdenes y distribuya el costo total de {montoTotalAImputar.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}.
          </DialogDescription>
        </DialogHeader>
        {loading ? <Loader /> : (
            <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 py-4">
                <div className="max-h-[400px] overflow-y-auto">
                    <Table>
                    <TableHeader>
                        <TableRow>
                        <TableHead>Orden de Producción</TableHead>
                        <TableHead className="w-[180px] text-right">Monto</TableHead>
                        <TableHead className="w-[50px]"><span className="sr-only">Borrar</span></TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {fields.map((field, index) => (
                        <TableRow key={field.id}>
                            <TableCell>
                                <FormField
                                    control={form.control}
                                    name={`asignaciones.${index}.ordenProduccion`}
                                    render={({ field }) => (
                                        <Combobox
                                            options={ordenes}
                                            value={field.value.id}
                                            onChange={(val) => field.onChange({ id: val, label: ordenes.find(o => o.value === val)?.label || '' })}
                                            placeholder="Seleccione una OP..."
                                            notfoundtext="No encontrada"
                                        />
                                    )}
                                />
                            </TableCell>
                            <TableCell>
                                <FormField
                                    control={form.control}
                                    name={`asignaciones.${index}.monto`}
                                    render={({ field }) => (
                                       <CurrencyInput {...field} />
                                    )}
                                />
                            </TableCell>
                             <TableCell>
                                <Button type="button" variant="ghost" size="icon" onClick={() => remove(index)}>
                                    <Trash2 className="h-4 w-4 text-destructive" />
                                </Button>
                            </TableCell>
                        </TableRow>
                        ))}
                    </TableBody>
                    </Table>
                </div>
                
                 <Button 
                    type="button" 
                    variant="outline" 
                    size="sm" 
                    className="mt-4" 
                    onClick={() => append({ ordenProduccion: {id: '', label: ''}, monto: 0 })}
                >
                    <PlusCircle className="mr-2 h-4 w-4" /> Agregar Asignación
                </Button>

                <div className="font-bold text-right mt-4 pr-4">
                    Total Asignado: {totalMontoAsignado.toLocaleString('es-AR', {style: 'currency', currency: 'ARS'})}
                    {form.formState.errors.asignaciones?.root && (
                        <p className="text-sm font-normal text-destructive mt-1">{form.formState.errors.asignaciones.root?.message}</p>
                    )}
                </div>

                <DialogFooter>
                <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>
                <Button type="submit">Aceptar</Button>
                </DialogFooter>
            </form>
            </Form>
        )}
      </DialogContent>
    </Dialog>
  );
}
