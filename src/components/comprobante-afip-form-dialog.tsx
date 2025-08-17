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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";


const comprobanteAfipSchema = z.object({
  codigo: z.coerce
    .number()
    .int({ message: "El código debe ser un número entero." })
    .min(1, { message: "El código debe ser como mínimo 1." })
    .max(999, { message: "El código no puede ser mayor a 999." }),
  nombre: z.string()
    .min(1, { message: "El nombre es requerido." })
    .max(60, { message: "El nombre no puede tener más de 60 caracteres." }),
  signo: z.coerce.number().refine(val => val === 1 || val === -1, {
    message: "El signo debe ser +1 o -1."
  }),
});

export type ComprobanteAfip = z.infer<typeof comprobanteAfipSchema> & { id?: string };

interface ComprobanteAfipFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (comprobante: Omit<ComprobanteAfip, 'id'>) => Promise<void>;
  comprobante: ComprobanteAfip | null;
  existingCodes: number[];
}

export function ComprobanteAfipFormDialog({ open, onOpenChange, onSave, comprobante, existingCodes }: ComprobanteAfipFormDialogProps) {
  
  const formSchemaWithUniqueCode = comprobanteAfipSchema.refine(
    (data) => {
      // If we are editing, the code can be the same as the current comprobante's code
      if (comprobante && comprobante.codigo === data.codigo) {
        return true;
      }
      // Otherwise, it must not be in the list of existing codes
      return !existingCodes.includes(data.codigo);
    },
    {
      message: "Este código ya existe.",
      path: ["codigo"], 
    }
  );

  const form = useForm<z.infer<typeof formSchemaWithUniqueCode>>({
    resolver: zodResolver(formSchemaWithUniqueCode),
    defaultValues: comprobante || {
      codigo: undefined,
      nombre: "",
      signo: 1,
    },
  });

  useEffect(() => {
    if (open) {
      form.reset(comprobante || {
        codigo: '' as any,
        nombre: "",
        signo: 1,
      });
    }
  }, [open, comprobante, form]);

  function onSubmit(values: z.infer<typeof formSchemaWithUniqueCode>) {
    onSave(values);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>{comprobante ? "Editar Comprobante AFIP" : "Crear Nuevo Comprobante AFIP"}</DialogTitle>
          <DialogDescription>
            {comprobante ? "Modifica los detalles del comprobante." : "Completa los detalles del nuevo comprobante."}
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
                    <Input placeholder="Ej: Factura A" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="signo"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Signo</FormLabel>
                   <Select onValueChange={(value) => field.onChange(Number(value))} defaultValue={String(field.value)}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder="Selecciona un signo" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value="1">+1</SelectItem>
                      <SelectItem value="-1">-1</SelectItem>
                    </SelectContent>
                  </Select>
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

    