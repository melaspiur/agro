
"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import * as z from "zod";
import { useEffect } from "react";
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
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { CalendarIcon } from "lucide-react";
import { format } from "date-fns";
import { cn } from "@/lib/utils";
import { CurrencyInput } from "./currency-input";

const movimientoCostoOPSchema = z.object({
  fecha: z.date({ required_error: "La fecha es requerida" }),
  concepto: z.string().min(1, "El concepto es requerido.").max(50, "Máximo 50 caracteres."),
  cantidad: z.coerce.number().optional(),
  costoUnitario: z.coerce.number().min(0, "El costo no puede ser negativo."),
  // Campos no editables pero necesarios en el tipo
  ordenProduccionId: z.string(),
  articuloId: z.string().nullable(),
  articuloNombre: z.string(),
  comprobanteId: z.string().nullable(),
  cuentaCodigo: z.string().optional(),
});

export type MovimientoCostoOP = z.infer<typeof movimientoCostoOPSchema> & { id?: string };

interface MovimientoCostoOPFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (movimiento: Omit<MovimientoCostoOP, 'id'>) => Promise<void>;
  movimiento: MovimientoCostoOP | null;
}

export function MovimientoCostoOPFormDialog({ open, onOpenChange, onSave, movimiento }: MovimientoCostoOPFormDialogProps) {
  
  const form = useForm<z.infer<typeof movimientoCostoOPSchema>>({
    resolver: zodResolver(movimientoCostoOPSchema),
  });

  useEffect(() => {
    if (movimiento) {
      form.reset({
        ...movimiento,
        fecha: movimiento.fecha instanceof Timestamp ? movimiento.fecha.toDate() : movimiento.fecha,
      });
    }
  }, [open, movimiento, form]);
  
  const cantidad = form.watch("cantidad") || 0;
  const costoUnitario = form.watch("costoUnitario") || 0;
  const costoTotal = cantidad * costoUnitario;

  function onSubmit(values: z.infer<typeof movimientoCostoOPSchema>) {
    // We only pass editable fields back
    const dataToSave = {
        ...movimiento, // Pass non-editable fields from original object
        fecha: values.fecha,
        concepto: values.concepto,
        cantidad: values.cantidad,
        costoUnitario: values.costoUnitario,
    }
    onSave(dataToSave as Omit<MovimientoCostoOP, "id">);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Editar Asignación de Costo</DialogTitle>
          <DialogDescription>
            Modifica los detalles del movimiento de costo.
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 py-4">
            <FormField control={form.control} name="fecha" render={({ field }) => (<FormItem className="flex flex-col"><FormLabel>Fecha</FormLabel><Popover><PopoverTrigger asChild><Button variant={"outline"} className={cn("justify-start text-left font-normal", !field.value && "text-muted-foreground")}><CalendarIcon className="mr-2 h-4 w-4" />{field.value ? format(field.value, "dd/MM/yyyy") : <span>Seleccione</span>}</Button></PopoverTrigger><PopoverContent className="w-auto p-0"><Calendar mode="single" selected={field.value} onSelect={field.onChange} initialFocus /></PopoverContent></Popover><FormMessage /></FormItem>)} />
            <FormField control={form.control} name="concepto" render={({ field }) => (<FormItem><FormLabel>Concepto</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
            <FormField control={form.control} name="articuloNombre" render={({ field }) => (<FormItem><FormLabel>Artículo</FormLabel><FormControl><Input {...field} disabled /></FormControl></FormItem>)} />
            <FormField control={form.control} name="cantidad" render={({ field }) => (<FormItem><FormLabel>Cantidad</FormLabel><FormControl><CurrencyInput value={field.value ?? 0} onChange={field.onChange} /></FormControl><FormMessage /></FormItem>)} />
            <FormField control={form.control} name="costoUnitario" render={({ field }) => (<FormItem><FormLabel>Costo Unitario</FormLabel><FormControl><CurrencyInput value={field.value ?? 0} onChange={field.onChange} /></FormControl><FormMessage /></FormItem>)} />
            
             <div className="flex w-full items-center justify-between rounded-lg border bg-muted p-3">
                <span className="text-lg font-bold">COSTO TOTAL:</span>
                <span className="text-lg font-bold font-mono">{costoTotal.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</span>
            </div>

            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>
              <Button type="submit">Guardar Cambios</Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

    