
"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { useForm, useFieldArray, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { collection, getDocs, query, where, Timestamp } from "firebase/firestore";
import { getFirebaseInstances } from "@/lib/firebase";
import { useCompany } from "@/context/company-context";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Form, FormControl, FormMessage, FormItem } from "@/components/ui/form";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CurrencyInput } from "./currency-input";
import { useToast } from "@/hooks/use-toast";
import Loader from "./loader";
import type { OrdenProduccion } from "./orden-produccion-form-dialog";
import { Combobox, ComboboxOption } from "./ui/combobox";
import { PlusCircle, Trash2 } from "lucide-react";

const asignacionSchema = z.object({
  ordenProduccion: z.object({ 
      id: z.string(), 
      label: z.string(),
      fechaInicio: z.date(),
      fechaCierre: z.date(),
    }).nullable().refine(val => val !== null, "Requerido"),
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
    fechaInicio: Date;
    fechaCierre: Date;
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
  const { company } = useCompany();
  const [ordenes, setOrdenes] = useState<(OrdenProduccion & { id: string })[]>([]);
  const [loading, setLoading] = useState(true);
  const montoInputRefs = useRef<(HTMLInputElement | null)[]>([]);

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
    keyName: "key", // Use a different name for the key to avoid conflicts
  });
  
  const fetchOrdenes = useCallback(async () => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    setLoading(true);
    try {
      const q = query(collection(db, "ordenesProduccion"), where("estado", "==", "En Curso"));
      const querySnapshot = await getDocs(q);
      const ordenesList = querySnapshot.docs
        .map(doc => ({ 
            id: doc.id, 
            ...doc.data(),
            fechaInicio: (doc.data().fechaInicio as Timestamp).toDate(),
            fechaCierre: (doc.data().fechaCierre as Timestamp).toDate(),
        } as (OrdenProduccion & { id: string })))
        .sort((a,b)=>a.numero - b.numero)

      setOrdenes(ordenesList);
      
       const previas = asignacionesPrevias.map(p => {
          const orden = ordenesList.find(o => o.id === p.ordenProduccionId);
          return {
              ordenProduccion: orden ? { 
                  id: orden.id, 
                  label: `${orden.numero} - ${orden.descripcion}`,
                  fechaInicio: orden.fechaInicio,
                  fechaCierre: orden.fechaCierre,
                } : null,
              monto: (p.porcentaje / 100) * montoTotalAImputar,
          }
      });
      form.reset({ asignaciones: previas.length > 0 ? previas : [{ ordenProduccion: null, monto: montoTotalAImputar }] });


    } catch (error) {
      toast({ title: "Error", description: "No se pudieron cargar las órdenes de producción.", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [toast, company, form, asignacionesPrevias, montoTotalAImputar]);

  useEffect(() => {
    if (open) {
      fetchOrdenes();
    }
  }, [open, fetchOrdenes]);
  
  const watchAsignaciones = form.watch("asignaciones");
  const totalMontoAsignado = watchAsignaciones.reduce((acc, item) => acc + (item.monto || 0), 0);

  function onSubmit(data: z.infer<typeof formSchema>) {
    const resultado: AsignacionOP[] = data.asignaciones.map(a => ({
        ordenProduccionId: a.ordenProduccion!.id,
        porcentaje: montoTotalAImputar > 0 ? (a.monto / montoTotalAImputar) * 100 : 0,
        fechaInicio: a.ordenProduccion!.fechaInicio,
        fechaCierre: a.ordenProduccion!.fechaCierre,
    }));
    onSave(resultado);
    onOpenChange(false);
  }

  const handleOrdenChange = (index: number, value: string) => {
    const selectedOrden = ordenes.find(o => o.id === value);
    if (selectedOrden) {
        form.setValue(`asignaciones.${index}.ordenProduccion`, { 
            id: selectedOrden.id, 
            label: `${selectedOrden.numero} - ${selectedOrden.descripcion}`,
            fechaInicio: selectedOrden.fechaInicio,
            fechaCierre: selectedOrden.fechaCierre,
        }, { shouldValidate: true });
        
        setTimeout(() => {
            montoInputRefs.current[index]?.focus();
            montoInputRefs.current[index]?.select();
        }, 0);
    }
  };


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
                        <TableHead className="w-[180px] text-right">Monto a Imputar</TableHead>
                        <TableHead className="w-[50px]"><span className="sr-only">Borrar</span></TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {fields.map((field, index) => (
                        <TableRow key={`${field.key}`}>
                            <TableCell>
                                <Controller
                                    control={form.control}
                                    name={`asignaciones.${index}.ordenProduccion`}
                                    render={({ field: controllerField }) => (
                                        <Combobox
                                            options={ordenes.map(o => ({ value: o.id, label: `${o.numero} - ${o.descripcion}` }))}
                                            value={controllerField.value?.id}
                                            onChange={(value) => handleOrdenChange(index, value)}
                                            placeholder="Seleccione una OP..."
                                            notfoundtext="No encontrada"
                                        />
                                    )}
                                />
                            </TableCell>
                            <TableCell>
                                <Controller
                                    control={form.control}
                                    name={`asignaciones.${index}.monto`}
                                    render={({ field: controllerField }) => (
                                       <CurrencyInput 
                                            value={controllerField.value}
                                            onChange={controllerField.onChange}
                                            ref={(el) => (montoInputRefs.current[index] = el)}
                                       />
                                    )}
                                />
                            </TableCell>
                             <TableCell>
                                <Button type="button" variant="ghost" size="icon" onClick={() => remove(index)} disabled={fields.length <= 1}>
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
                    onClick={() => append({ ordenProduccion: null, monto: 0 })}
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
