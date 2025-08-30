"use client";

import { useState, useEffect, useCallback } from "react";
import { useForm, useFieldArray } from "react-hook-form";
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
});

const formSchema = z.object({
    asignaciones: z.array(asignacionSchema),
}).refine(data => {
    const totalAsignado = data.asignaciones.reduce((sum, item) => sum + (item.monto || 0), 0);
    // Permitir una pequeña diferencia por redondeos
    return Math.abs(totalAsignado - 100) < 0.01;
}, {
    message: "La suma de los porcentajes debe ser exactamente 100%.",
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

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      asignaciones: [],
    },
  });

  const { fields, replace } = useFieldArray({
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

      // Initialize form with fetched orders
      const asignacionesIniciales = ordenesList.map(op => {
          const previa = asignacionesPrevias.find(p => p.ordenProduccionId === op.id);
          return {
              id: op.id!,
              numero: op.numero,
              descripcion: op.descripcion,
              superficie: op.superficie,
              seleccionada: !!previa,
              monto: previa ? previa.porcentaje : 0
          }
      });
      replace(asignacionesIniciales);

    } catch (error) {
      toast({ title: "Error", description: "No se pudieron cargar las órdenes de producción.", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [toast, replace, asignacionesPrevias]);

  useEffect(() => {
    if (open) {
      fetchOrdenes();
    }
  }, [open, fetchOrdenes]);

  const watchAsignaciones = form.watch("asignaciones");

  const handleCheckboxChange = (index: number, checked: boolean) => {
    const newAsignaciones = [...watchAsignaciones];
    newAsignaciones[index].seleccionada = checked;

    const seleccionadas = newAsignaciones.filter(a => a.seleccionada);
    const porcentajeIgual = seleccionadas.length > 0 ? 100 / seleccionadas.length : 0;
    
    newAsignaciones.forEach(a => {
        a.monto = a.seleccionada ? porcentajeIgual : 0;
    });

    replace(newAsignaciones);
  };
  
  const totalAsignado = watchAsignaciones.reduce((acc, item) => acc + (parseFloat(String(item.monto)) || 0), 0);

  function onSubmit(data: z.infer<typeof formSchema>) {
    const resultado: AsignacionOP[] = data.asignaciones
        .filter(a => a.seleccionada && a.monto > 0)
        .map(a => ({
            ordenProduccionId: a.id,
            porcentaje: a.monto,
        }));
    onSave(resultado);
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Asignar Costo a Órdenes de Producción</DialogTitle>
          <DialogDescription>
            Seleccione las órdenes e indique el porcentaje del costo total de ${montoTotalAImputar.toLocaleString('es-AR')} a imputar en cada una.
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
                        <TableHead>Superficie (ha)</TableHead>
                        <TableHead className="w-[120px] text-right">Porcentaje (%)</TableHead>
                        <TableHead className="w-[150px] text-right">Monto a Imputar</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {fields.map((field, index) => (
                        <TableRow key={field.id}>
                            <TableCell>
                            <Checkbox
                                checked={watchAsignaciones[index]?.seleccionada || false}
                                onCheckedChange={(checked) => handleCheckboxChange(index, !!checked)}
                            />
                            </TableCell>
                            <TableCell>{field.numero}</TableCell>
                            <TableCell>{field.descripcion}</TableCell>
                            <TableCell>{field.superficie}</TableCell>
                            <TableCell>
                            <FormField
                                control={form.control}
                                name={`asignaciones.${index}.monto`}
                                render={({ field: formField }) => (
                                <Input
                                    type="number"
                                    className="text-right"
                                    disabled={!watchAsignaciones[index]?.seleccionada}
                                    {...formField}
                                />
                                )}
                            />
                            </TableCell>
                            <TableCell className="text-right font-mono">
                                {((watchAsignaciones[index]?.monto || 0) * montoTotalAImputar / 100).toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}
                            </TableCell>
                        </TableRow>
                        ))}
                    </TableBody>
                    </Table>
                </div>

                <div className="font-bold text-right mt-4 pr-4">
                    Porcentaje Total Asignado: {totalAsignado.toFixed(2)}%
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
