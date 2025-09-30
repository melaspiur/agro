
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

const almacenSchema = z.object({
  codigo: z.coerce
    .number()
    .int({ message: "El código debe ser un número entero." })
    .min(1, { message: "El código debe ser como mínimo 1." })
    .max(99, { message: "El código no puede ser mayor a 99." }),
  nombre: z.string()
    .min(1, { message: "El nombre es requerido." })
    .max(50, { message: "El nombre no puede tener más de 50 caracteres." }),
});

export type Almacen = z.infer<typeof almacenSchema> & { id?: string };

interface AlmacenFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (almacen: Omit<Almacen, 'id'>) => Promise<void>;
  almacen: Almacen | null;
}

export function AlmacenFormDialog({ open, onOpenChange, onSave, almacen }: AlmacenFormDialogProps) {
  
  const form = useForm<z.infer<typeof almacenSchema>>({
    resolver: zodResolver(almacenSchema),
    defaultValues: almacen || {
      codigo: 1,
      nombre: "",
    },
  });

  useEffect(() => {
    if (open) {
      form.reset(almacen || {
        codigo: '' as any, // Prevent uncontrolled to controlled error
        nombre: "",
      });
    }
  }, [open, almacen, form]);

  function onSubmit(values: z.infer<typeof almacenSchema>) {
    onSave(values);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>{almacen ? "Editar Almacén" : "Crear Nuevo Almacén"}</DialogTitle>
          <DialogDescription>
            {almacen ? "Modifica los detalles del almacén." : "Completa los detalles del nuevo almacén."}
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
                    <Input placeholder="Ej: Silo Principal" {...field} />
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
