
"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import * as z from "zod";
import { useEffect } from "react";

import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { CurrencyInput } from "./currency-input";

const escalaProfesionalSchema = z.object({
  importeDesde: z.coerce.number().min(0, "El monto no puede ser negativo."),
  importeHasta: z.coerce.number().min(0, "El monto no puede ser negativo."),
  base: z.coerce.number().min(0, "El monto no puede ser negativo."),
  porcentaje: z.coerce.number().min(0, "El porcentaje no puede ser negativo."),
  excedente: z.coerce.number().min(0, "El monto no puede ser negativo."),
});

export type EscalaProfesional = z.infer<typeof escalaProfesionalSchema> & { id?: string };

interface EscalaProfesionalFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (escala: Omit<EscalaProfesional, 'id'>) => Promise<void>;
  escala: EscalaProfesional | null;
}

export function EscalaProfesionalFormDialog({ open, onOpenChange, onSave, escala }: EscalaProfesionalFormDialogProps) {
  
  const form = useForm<z.infer<typeof escalaProfesionalSchema>>({
    resolver: zodResolver(escalaProfesionalSchema),
    defaultValues: escala || {
      importeDesde: 0,
      importeHasta: 0,
      base: 0,
      porcentaje: 0,
      excedente: 0,
    },
  });

  useEffect(() => {
    if (open) {
      form.reset(escala || {
        importeDesde: 0,
        importeHasta: 0,
        base: 0,
        porcentaje: 0,
        excedente: 0,
      });
    }
  }, [open, escala, form]);

  function onSubmit(values: z.infer<typeof escalaProfesionalSchema>) {
    onSave(values);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{escala ? "Editar Tramo" : "Crear Nuevo Tramo"}</DialogTitle>
          <DialogDescription>
            {escala ? "Modifica los detalles del tramo de la escala." : "Completa los detalles del nuevo tramo."}
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 py-4">
             <FormField
              control={form.control}
              name="importeDesde"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Importe Desde</FormLabel>
                  <FormControl>
                    <CurrencyInput value={field.value} onChange={field.onChange} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
             <FormField
              control={form.control}
              name="importeHasta"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Importe Hasta</FormLabel>
                  <FormControl>
                    <CurrencyInput value={field.value} onChange={field.onChange} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
             <FormField
              control={form.control}
              name="base"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Base</FormLabel>
                  <FormControl>
                    <CurrencyInput value={field.value} onChange={field.onChange} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
             <FormField
              control={form.control}
              name="porcentaje"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Más Porcentaje (%)</FormLabel>
                  <FormControl>
                    <CurrencyInput value={field.value} onChange={field.onChange} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
             <FormField
              control={form.control}
              name="excedente"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Sobre Excedente de</FormLabel>
                  <FormControl>
                    <CurrencyInput value={field.value} onChange={field.onChange} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            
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
