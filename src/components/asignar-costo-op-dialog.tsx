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
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { CurrencyInput } from "@/components/currency-input";
import { useToast } from "@/hooks/use-toast";
import Loader from "./loader";
import type { OrdenProduccion } from "./orden-produccion-form-dialog";

const asignacionSchema = z.object({
    id: z.string(),
    numero: z.number(),
    descripcion: z.string(),
    superficie: z.number(),
    seleccionada: z.boolean(),
    monto: z.coerce.number().min(0, "El monto no puede ser negativo."),
    porcentaje: z.coerce.number(),
});

const createFormSchema = (montoTotal: number) => z.object({
    asignaciones: z.array(asignacionSchema),
}).refine(data => {
    const totalAsignado = data.asignaciones.reduce((sum, item) => sum + (item.monto || 0), 0);
    // Permitir una pequeña diferencia por redondeos
    return Math.abs(totalAsignado - montoTotal) < 0.01;
}, {
    message: `La suma de los montos debe ser igual al total de ${montoTotal.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}.`,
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
  const [ordenes, setOrdenes] = useState<OrdenProduccion[]>([]);
  const [loading, setLoading] = useState(true);

  const formSchema = createFormSchema(montoTotalAImputar);

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      asignaciones: [],
    },
    mode: "onChange",
  });

  const { fields, replace, update } = useFieldArray({
    control: form.control,
    name: "asignaciones",
  });

  const fetchOrdenes = useCallback(async () => {
    setLoading(true);
    try {
      const q = query(collection(db, "ordenesProduccion"), where("estado", "in", ["Planificada", "En Curso"]));
      const querySnapshot = await getDocs(q);
      const ordenesList = querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as OrdenProduccion)).sort((a,b)=>a.numero - b.numero);
      setOrdenes(ordenesList);

      const asignacionesIniciales = ordenesList.map(op => {
          const previa = asignacionesPrevias.find(p => p.ordenProduccionId === op.id);
          const monto = previa ? (previa.porcentaje / 100) * montoTotalAImputar : 0;
          return {
              id: op.id!,
              numero: op.numero,
              descripcion: op.descripcion,
              superficie: op.superficie,
              seleccionada: !!previa,
              monto: monto,
              porcentaje: previa ? previa.porcentaje : 0
          }
      });
      replace(asignacionesIniciales);

    } catch (error) {
      toast({ title: "Error", description: "No se pudieron cargar las órdenes de producción.", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [toast, replace, asignacionesPrevias, montoTotalAImputar]);

  useEffect(() => {
    if (open) {
      fetchOrdenes();
    }
  }, [open, fetchOrdenes]);

  const watchAsignaciones = form.watch("asignaciones");
  
  const handleCheckboxChange = (index: number, checked: boolean) => {
    const currentAsignaciones = form.getValues('asignaciones');
    const target = currentAsignaciones[index];
    
    // Almacenar los montos editados manualmente antes de cualquier recálculo
    const montosManuales = new Map<string, number>();
    currentAsignaciones.forEach(a => {
        if(a.seleccionada && a.monto > 0) {
            montosManuales.set(a.id, a.monto);
        }
    });

    target.seleccionada = checked;

    if (!checked) {
        target.monto = 0; // Si deselecciono, el monto se va a cero
    }

    const seleccionadas = currentAsignaciones.filter(a => a.seleccionada);
    
    // Sumar solo los montos que no fueron editados manualmente o que se acaban de seleccionar
    const montoYaAsignadoManualmente = Array.from(montosManuales.values()).reduce((sum, monto) => sum + monto, 0);

    const montoTotalRestante = montoTotalAImputar - montoYaAsignadoManualmente;

    const superficieAfectadaPorAutoDistribucion = seleccionadas
        .filter(a => !montosManuales.has(a.id) || a.id === target.id) // Solo las no editadas o la actual
        .reduce((sum, item) => sum + item.superficie, 0);

    // Aplicar distribución automática solo a las filas que NO fueron editadas manualmente
    currentAsignaciones.forEach((a, i) => {
        if (a.seleccionada && !montosManuales.has(a.id)) {
            const montoProporcional = superficieAfectadaPorAutoDistribucion > 0 
                ? (a.superficie / superficieAfectadaPorAutoDistribucion) * montoTotalRestante
                : 0;
            a.monto = montoProporcional;
        } else if (!a.seleccionada) {
            a.monto = 0;
        }
        
        const newPercentage = montoTotalAImputar > 0 ? ((a.monto || 0) / montoTotalAImputar) * 100 : 0;
        a.porcentaje = newPercentage;
        update(i, a);
    });

    form.trigger("asignaciones");
  };
  
  const handleMontoChange = (index: number, newMonto: number) => {
      const currentItem = watchAsignaciones[index];
      if (currentItem) {
        const newPorcentaje = montoTotalAImputar > 0 ? (newMonto / montoTotalAImputar) * 100 : 0;
        update(index, { ...currentItem, monto: newMonto, porcentaje: newPorcentaje });
        form.trigger("asignaciones");
      }
  };
  
  const totalMontoAsignado = watchAsignaciones.reduce((acc, item) => acc + (parseFloat(String(item.monto)) || 0), 0);
  const totalPorcentajeAsignado = watchAsignaciones.reduce((acc, item) => acc + (parseFloat(String(item.porcentaje)) || 0), 0);

  function onSubmit(data: z.infer<typeof formSchema>) {
    const resultado: AsignacionOP[] = data.asignaciones
        .filter(a => a.seleccionada && a.monto > 0)
        .map(a => ({
            ordenProduccionId: a.id,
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
            Seleccione las órdenes e indique el monto a imputar en cada una. El total debe ser igual a {montoTotalAImputar.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}.
          </DialogDescription>
        </DialogHeader>
        {loading ? <Loader /> : (
            <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 py-4">
                <div className="max-h-[400px] overflow-y-auto">
                    <Table>
                    <TableHeader>
                        <TableRow>
                        <TableHead className="w-[50px]">Sel.</TableHead>
                        <TableHead>N° Orden</TableHead>
                        <TableHead>Descripción</TableHead>
                        <TableHead className="w-[150px] text-right">Monto a Imputar</TableHead>
                        <TableHead className="w-[120px] text-right">Porcentaje (%)</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {fields.map((field, index) => (
                        <TableRow key={`${field.id}-${index}`}>
                            <TableCell>
                            <Checkbox
                                checked={watchAsignaciones[index]?.seleccionada || false}
                                onCheckedChange={(checked) => handleCheckboxChange(index, !!checked)}
                            />
                            </TableCell>
                            <TableCell>{field.numero}</TableCell>
                            <TableCell>{field.descripcion}</TableCell>
                            <TableCell>
                            <Controller
                                name={`asignaciones.${index}.monto`}
                                control={form.control}
                                render={({ field: controllerField }) => (
                                <CurrencyInput
                                    value={controllerField.value}
                                    onChange={(val) => handleMontoChange(index, val)}
                                    disabled={!watchAsignaciones[index]?.seleccionada}
                                />
                                )}
                            />
                            </TableCell>
                            <TableCell className="text-right font-mono">
                                {(watchAsignaciones[index]?.porcentaje || 0).toFixed(2)}%
                            </TableCell>
                        </TableRow>
                        ))}
                    </TableBody>
                    </Table>
                </div>

                <div className="font-bold text-right mt-4 pr-4">
                    Total Asignado: {totalMontoAsignado.toLocaleString('es-AR', {style: 'currency', currency: 'ARS'})}
                    <br/>
                    <span className="text-sm font-normal">
                      (Total %: {totalPorcentajeAsignado.toFixed(2)}%)
                    </span>
                    {form.formState.errors.asignaciones && (
                        <p className="text-sm font-medium text-destructive mt-1">{form.formState.errors.asignaciones.root?.message}</p>
                    )}
                </div>

                <DialogFooter>
                <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>
                <Button type="submit">Guardar Asignación</Button>
                </DialogFooter>
            </form>
            </Form>
        )}
      </DialogContent>
    </Dialog>
  );
}
