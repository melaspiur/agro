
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

const tipoProduccionSchema = z.object({
  codigo: z.coerce
    .number()
    .int({ message: "El código debe ser un número entero." })
    .min(1, { message: "El código debe ser como mínimo 1." })
    .max(999, { message: "El código no puede ser mayor a 999." }),
  nombre: z.string()
    .min(1, { message: "El nombre es requerido." })
    .max(50, { message: "El nombre no puede tener más de 50 caracteres." }),
});

export type TipoProduccion = z.infer<typeof tipoProduccionSchema> & { id?: string };

interface TipoProduccionFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (tipo: Omit<TipoProduccion, 'id'>) => Promise<void>;
  tipo: TipoProduccion | null;
  existingCodes: number[];
}

export function TipoProduccionFormDialog({ open, onOpenChange, onSave, tipo, existingCodes }: TipoProduccionFormDialogProps) {
  
  const formSchemaWithUniqueCode = tipoProduccionSchema.refine(
    (data) => {
      if (tipo && tipo.codigo === data.codigo) return true;
      return !existingCodes.includes(data.codigo);
    },
    {
      message: "Este código ya existe.",
      path: ["codigo"],
    }
  );

  const form = useForm<z.infer<typeof formSchemaWithUniqueCode>>({
    resolver: zodResolver(formSchemaWithUniqueCode),
    defaultValues: tipo || {
      codigo: undefined,
      nombre: "",
    },
  });

  useEffect(() => {
    if (open) {
      form.reset(tipo || {
        codigo: '' as any,
        nombre: "",
      });
    }
  }, [open, tipo, form]);

  function onSubmit(values: z.infer<typeof formSchemaWithUniqueCode>) {
    onSave(values);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>{tipo ? "Editar Tipo de Producción" : "Crear Nuevo Tipo de Producción"}</DialogTitle>
          <DialogDescription>
            {tipo ? "Modifica los detalles del tipo." : "Completa los detalles del nuevo tipo."}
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
              name="nombre"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Nombre</FormLabel>
                  <FormControl>
                    <Input placeholder="Ej: Trigo" {...field} />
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

    