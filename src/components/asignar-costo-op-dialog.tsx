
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
import { Form, FormControl, FormMessage, FormItem, FormLabel } from "@/components/ui/form";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CurrencyInput } from "./currency-input";
import { useToast } from "@/hooks/use-toast";
import Loader from "./loader";
import type { OrdenProduccion } from "./orden-produccion-form-dialog";
import { Combobox } from "./ui/combobox";
import { PlusCircle, Trash2 } from "lucide-react";

const asignacionSchema = z.object({
  ordenProduccion: z.object({ 
      id: z.string(), 
      label: z.string(),
      fechaInicio: z.date(),
      fechaCierre: z.date(),
    }).nullable().refine(val => val !== null, "Requerido"),
  cantidad: z.coerce.number().positive("La cantidad debe ser mayor a cero."),
});

const createFormSchema = (totalQuantity: number) => z.object({
    asignaciones: z.array(asignacionSchema).min(1, "Debe agregar al menos una asignación."),
}).refine(data => {
    const totalAsignado = data.asignaciones.reduce((sum, item) => sum + (item.cantidad || 0), 0);
    return Math.abs(totalAsignado - totalQuantity) < 0.01;
}, {
    message: `La suma de las cantidades debe ser igual a la cantidad total de ${totalQuantity.toLocaleString('es-AR')}.`,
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
  totalQuantityToAssign: number;
  unitPrice: number;
  asignacionesPrevias: AsignacionOP[];
}

export function AsignarCostoOPDialog({ open, onOpenChange, onSave, totalQuantityToAssign, unitPrice, asignacionesPrevias }: AsignarCostoOPDialogProps) {
  const { toast } = useToast();
  const { company } = useCompany();
  const [ordenes, setOrdenes] = useState<(OrdenProduccion & { id: string })[]>([]);
  const [loading, setLoading] = useState(true);
  const cantidadInputRefs = useRef<(HTMLInputElement | null)[]>([]);

  const formSchema = createFormSchema(totalQuantityToAssign);

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      asignaciones: [],
    },
    mode: "onChange",
  });

  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: "asignaciones",
    keyName: "key", 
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
              cantidad: (p.porcentaje / 100) * totalQuantityToAssign,
          }
      });
      form.reset({ asignaciones: previas.length > 0 ? previas : [{ ordenProduccion: null, cantidad: totalQuantityToAssign }] });


    } catch (error) {
      toast({ title: "Error", description: "No se pudieron cargar las órdenes de producción.", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [toast, company, form, asignacionesPrevias, totalQuantityToAssign]);

  useEffect(() => {
    if (open) {
      fetchOrdenes();
    }
  }, [open, fetchOrdenes]);
  
  const watchAsignaciones = form.watch("asignaciones");
  const totalCantidadAsignada = watchAsignaciones.reduce((acc, item) => acc + (item.cantidad || 0), 0);

  function onSubmit(data: z.infer<typeof formSchema>) {
    const resultado: AsignacionOP[] = data.asignaciones.map(a => ({
        ordenProduccionId: a.ordenProduccion!.id,
        porcentaje: totalQuantityToAssign > 0 ? (a.cantidad / totalQuantityToAssign) * 100 : 0,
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
            cantidadInputRefs.current[index]?.focus();
            cantidadInputRefs.current[index]?.select();
        }, 0);
    }
  };


  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <DialogTitle>Asignar Insumo a Órdenes de Producción</DialogTitle>
          <DialogDescription>
            Distribuya la cantidad total de {totalQuantityToAssign.toLocaleString('es-AR')} unidades entre las distintas órdenes.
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
                        <TableHead className="w-[150px] text-right">Cantidad</TableHead>
                        <TableHead className="w-[180px] text-right">Costo Total</TableHead>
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
                                    name={`asignaciones.${index}.cantidad`}
                                    render={({ field: controllerField }) => (
                                       <CurrencyInput 
                                            value={controllerField.value}
                                            onChange={controllerField.onChange}
                                            ref={(el) => (cantidadInputRefs.current[index] = el)}
                                       />
                                    )}
                                />
                            </TableCell>
                            <TableCell className="text-right font-mono">
                                {((form.watch(`asignaciones.${index}.cantidad`) || 0) * unitPrice).toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}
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
                    onClick={() => append({ ordenProduccion: null, cantidad: 0 })}
                >
                    <PlusCircle className="mr-2 h-4 w-4" /> Agregar Asignación
                </Button>

                <div className="font-bold text-right mt-4 pr-4">
                    Total Cantidad Asignada: {totalCantidadAsignada.toLocaleString('es-AR')}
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
