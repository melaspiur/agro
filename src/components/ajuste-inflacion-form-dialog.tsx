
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
import { PeriodoInput } from "./periodo-input";

const indiceAjusteSchema = z.object({
  periodo: z.string().regex(/^(0[1-9]|1[0-2])\/\d{4}$/, "El formato debe ser MM/AAAA"),
  indice: z.coerce.number().min(0, "El índice no puede ser negativo."),
});

export type IndiceAjuste = z.infer<typeof indiceAjusteSchema> & { id?: string };

interface AjusteInflacionFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (indice: Omit<IndiceAjuste, 'id'>) => Promise<void>;
  indice: IndiceAjuste | null;
  existingPeriods: string[];
}

export function AjusteInflacionFormDialog({ open, onOpenChange, onSave, indice, existingPeriods }: AjusteInflacionFormDialogProps) {
  
  const formSchemaWithUniquePeriod = indiceAjusteSchema.refine(
    (data) => {
      if (indice && indice.periodo === data.periodo) {
        return true;
      }
      return !existingPeriods.includes(data.periodo);
    },
    {
      message: "Este período ya tiene un índice cargado.",
      path: ["periodo"],
    }
  );
  
  const form = useForm<z.infer<typeof formSchemaWithUniquePeriod>>({
    resolver: zodResolver(formSchemaWithUniquePeriod),
    defaultValues: indice || {
      periodo: "",
      indice: 0,
    },
  });

  useEffect(() => {
    if (open) {
      form.reset(indice || {
        periodo: "",
        indice: 0,
      });
    }
  }, [open, indice, form]);

  function onSubmit(values: z.infer<typeof formSchemaWithUniquePeriod>) {
    onSave(values);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>{indice ? "Editar Índice" : "Crear Nuevo Índice"}</DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 py-4">
            <FormField
              control={form.control}
              name="periodo"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Período</FormLabel>
                  <FormControl>
                    <PeriodoInput value={field.value} onChange={field.onChange} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="indice"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Índice (Coeficiente)</FormLabel>
                  <FormControl>
                    <CurrencyInput value={field.value ?? 0} onChange={field.onChange} />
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
