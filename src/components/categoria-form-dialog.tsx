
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

const categoriaSchema = z.object({
  codigo: z.coerce
    .number()
    .int({ message: "El código debe ser un número entero." })
    .min(1, { message: "El código debe ser como mínimo 1." })
    .max(99, { message: "El código no puede ser mayor a 99." }),
  nombre: z.string()
    .min(1, { message: "El nombre es requerido." })
    .max(50, { message: "El nombre no puede tener más de 50 caracteres." }),
});

export type Categoria = z.infer<typeof categoriaSchema> & { id?: string };

interface CategoriaFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (categoria: Omit<Categoria, 'id'>) => Promise<void>;
  categoria: Categoria | null;
  existingCodes: number[];
}

export function CategoriaFormDialog({ open, onOpenChange, onSave, categoria, existingCodes }: CategoriaFormDialogProps) {
  
  const formSchemaWithUniqueCode = categoriaSchema.refine(
    (data) => {
      if (categoria && categoria.codigo === data.codigo) return true;
      return !existingCodes.includes(data.codigo);
    },
    {
      message: "Este código ya existe.",
      path: ["codigo"],
    }
  );

  const form = useForm<z.infer<typeof formSchemaWithUniqueCode>>({
    resolver: zodResolver(formSchemaWithUniqueCode),
    defaultValues: categoria || {
      codigo: undefined,
      nombre: "",
    },
  });

  useEffect(() => {
    if (open) {
      form.reset(categoria || {
        codigo: '' as any,
        nombre: "",
      });
    }
  }, [open, categoria, form]);

  function onSubmit(values: z.infer<typeof formSchemaWithUniqueCode>) {
    onSave(values);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>{categoria ? "Editar Categoría" : "Crear Nueva Categoría"}</DialogTitle>
          <DialogDescription>
            {categoria ? "Modifica los detalles de la categoría." : "Completa los detalles de la nueva categoría."}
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
                    <Input placeholder="Ej: Herbicidas" {...field} />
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
