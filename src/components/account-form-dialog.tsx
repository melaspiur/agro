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
  FormDescription,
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
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";

const accountSchema = z.object({
  codigo: z.string()
    .length(8, { message: "El código debe tener exactamente 8 dígitos." })
    .regex(/^\d{8}$/, { message: "El código debe contener solo números." }),
  nombre: z.string()
    .min(1, { message: "El nombre es requerido." })
    .max(40, { message: "El nombre no puede tener más de 40 caracteres." }),
  movimiento: z.boolean().default(false),
  monetario: z.boolean().default(false),
  categoria: z.coerce.number().min(1).max(5),
});

export type Account = z.infer<typeof accountSchema> & { id?: string };

interface AccountFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (account: Account) => void;
  account: Account | null;
}

export function AccountFormDialog({ open, onOpenChange, onSave, account }: AccountFormDialogProps) {
  const { toast } = useToast();
  
  const form = useForm<z.infer<typeof accountSchema>>({
    resolver: zodResolver(accountSchema),
    defaultValues: account || {
      codigo: "",
      nombre: "",
      movimiento: false,
      monetario: false,
      categoria: 1,
    },
  });

  useEffect(() => {
    if (open) {
      form.reset(account || {
        codigo: "",
        nombre: "",
        movimiento: false,
        monetario: false,
        categoria: 1,
      });
    }
  }, [open, account, form]);

  function onSubmit(values: z.infer<typeof accountSchema>) {
    onSave(values);
    onOpenChange(false);
    toast({
        title: "Éxito",
        description: `La cuenta "${values.nombre}" ha sido guardada.`,
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>{account ? "Editar Cuenta Contable" : "Crear Nueva Cuenta Contable"}</DialogTitle>
          <DialogDescription>
            {account ? "Modifica los detalles de la cuenta." : "Completa los detalles de la nueva cuenta."}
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
                    <Input placeholder="10101010" {...field} />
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
                    <Input placeholder="Caja Principal" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="categoria"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Categoría</FormLabel>
                   <Select onValueChange={field.onChange} defaultValue={String(field.value)}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder="Selecciona una categoría" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value="1">1</SelectItem>
                      <SelectItem value="2">2</SelectItem>
                      <SelectItem value="3">3</SelectItem>
                      <SelectItem value="4">4</SelectItem>
                      <SelectItem value="5">5</SelectItem>
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />
            <div className="flex gap-8">
                <FormField
                control={form.control}
                name="movimiento"
                render={({ field }) => (
                    <FormItem className="flex flex-row items-center space-x-3 space-y-0 rounded-md border p-3">
                    <FormControl>
                        <Checkbox
                        checked={field.value}
                        onCheckedChange={field.onChange}
                        />
                    </FormControl>
                    <div className="space-y-1 leading-none">
                        <FormLabel>
                        Movimiento
                        </FormLabel>
                         <FormDescription className="text-xs">
                           Admite asientos contables.
                        </FormDescription>
                    </div>
                    </FormItem>
                )}
                />
                 <FormField
                control={form.control}
                name="monetario"
                render={({ field }) => (
                    <FormItem className="flex flex-row items-center space-x-3 space-y-0 rounded-md border p-3">
                    <FormControl>
                        <Checkbox
                        checked={field.value}
                        onCheckedChange={field.onChange}
                        />
                    </FormControl>
                    <div className="space-y-1 leading-none">
                        <FormLabel>
                        Monetario
                        </FormLabel>
                        <FormDescription className="text-xs">
                           Expresa valor en moneda.
                        </FormDescription>
                    </div>
                    </FormItem>
                )}
                />
            </div>
            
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
