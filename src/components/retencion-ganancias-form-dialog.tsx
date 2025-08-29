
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
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { CurrencyInput } from "./currency-input";

const retencionGananciasSchema = z.object({
  codigo: z.coerce
    .number()
    .int({ message: "El código debe ser un número entero." })
    .min(1, { message: "El código debe ser como mínimo 1." }),
  descripcion: z.string()
    .min(1, { message: "La descripción es requerida." })
    .max(60, { message: "La descripción no puede tener más de 60 caracteres." }),
  inscripto: z.coerce
    .number()
    .min(0, { message: "La alícuota no puede ser negativa." }),
  noInscripto: z.coerce
    .number()
    .min(0, { message: "La alícuota no puede ser negativa." }),
  montoNoSujeto: z.coerce
    .number()
    .min(0, { message: "El monto no puede ser negativo." }),
});

export type RetencionGanancias = z.infer<typeof retencionGananciasSchema> & { id?: string };

interface RetencionGananciasFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (retencion: Omit<RetencionGanancias, 'id'>) => Promise<void>;
  retencion: RetencionGanancias | null;
  existingCodes: number[];
}

export function RetencionGananciasFormDialog({ open, onOpenChange, onSave, retencion, existingCodes }: RetencionGananciasFormDialogProps) {
  
  const formSchemaWithUniqueCode = retencionGananciasSchema.refine(
    (data) => {
      if (retencion && retencion.codigo === data.codigo) {
        return true;
      }
      return !existingCodes.includes(data.codigo);
    },
    {
      message: "Este código ya existe.",
      path: ["codigo"], 
    }
  );

  const form = useForm<z.infer<typeof formSchemaWithUniqueCode>>({
    resolver: zodResolver(formSchemaWithUniqueCode),
    defaultValues: retencion || {
      codigo: undefined,
      descripcion: "",
      inscripto: 0,
      noInscripto: 0,
      montoNoSujeto: 0,
    },
  });

  useEffect(() => {
    if (open) {
      form.reset(retencion || {
        codigo: '' as any,
        descripcion: "",
        inscripto: 0,
        noInscripto: 0,
        montoNoSujeto: 0,
      });
    }
  }, [open, retencion, form]);

  function onSubmit(values: z.infer<typeof formSchemaWithUniqueCode>) {
    onSave(values);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{retencion ? "Editar Retención" : "Crear Nueva Retención"}</DialogTitle>
          <DialogDescription>
            {retencion ? "Modifica los detalles de la retención." : "Completa los detalles de la nueva retención."}
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 py-4">
            <FormField
              control={form.control}
              name="codigo"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Código</FormLabel>
                  <FormControl>
                    <Input type="number" placeholder="1" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="descripcion"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Descripción</FormLabel>
                  <FormControl>
                    <Input placeholder="Ej: Venta de Cereales" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
             <FormField
              control={form.control}
              name="inscripto"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Inscripto (%)</FormLabel>
                  <FormControl>
                    <CurrencyInput value={field.value} onChange={field.onChange} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
             <FormField
              control={form.control}
              name="noInscripto"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>No Inscripto (%)</FormLabel>
                  <FormControl>
                    <CurrencyInput value={field.value} onChange={field.onChange} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
             <FormField
              control={form.control}
              name="montoNoSujeto"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Monto No Sujeto a Retención</FormLabel>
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
