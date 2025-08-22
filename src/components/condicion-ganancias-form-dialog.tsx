
"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import * as z from "zod";
import { useEffect, useState, useCallback } from "react";
import { collection, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import type { Account } from "@/components/account-form-dialog";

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
import { useToast } from "@/hooks/use-toast";
import { CurrencyInput } from "./currency-input";

const condicionSchemaBase = z.object({
  codigo: z.coerce
    .number()
    .int({ message: "El código debe ser un número entero." })
    .min(1, { message: "El código debe ser como mínimo 1." })
    .max(999, { message: "El código no puede ser mayor a 999." }),
  nombre: z.string()
    .min(1, { message: "El nombre es requerido." })
    .max(50, { message: "El nombre no puede tener más de 50 caracteres." }),
  porcentaje: z.coerce.number().min(0, "El porcentaje no puede ser negativo.").max(100, "El porcentaje no puede ser mayor a 100."),
  cuentaContable: z.string()
    .length(8, { message: "Debes seleccionar una cuenta contable." })
    .min(1, { message: "Debes seleccionar una cuenta contable." }),
});

export type CondicionGanancias = z.infer<typeof condicionSchemaBase> & { id?: string };

interface CondicionGananciasFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (data: Omit<CondicionGanancias, 'id'>) => Promise<void>;
  condicion: CondicionGanancias | null;
  existingCodes: number[];
}

export function CondicionGananciasFormDialog({ open, onOpenChange, onSave, condicion, existingCodes }: CondicionGananciasFormDialogProps) {
  const { toast } = useToast();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loadingAccounts, setLoadingAccounts] = useState(true);

  const fetchAccounts = useCallback(async () => {
    setLoadingAccounts(true);
    try {
      const accountsCollection = collection(db, "accounts");
      const accountsSnapshot = await getDocs(accountsCollection);
      const accountsList = accountsSnapshot.docs
        .map(doc => ({ id: doc.id, ...doc.data() } as Account))
        .sort((a, b) => a.codigo.localeCompare(b.codigo));
      setAccounts(accountsList);
    } catch (error) {
      toast({
        title: "Error",
        description: "No se pudieron cargar las cuentas contables.",
        variant: "destructive",
      });
    } finally {
      setLoadingAccounts(false);
    }
  }, [toast]);

  useEffect(() => {
    if (open) {
      fetchAccounts();
    }
  }, [open, fetchAccounts]);

  const formSchema = condicionSchemaBase.refine(
    (data) => {
      if (condicion && condicion.codigo === data.codigo) {
        return true;
      }
      return !existingCodes.includes(data.codigo);
    },
    {
      message: "Este código ya está registrado.",
      path: ["codigo"],
    }
  );
  
  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: condicion || {
      codigo: undefined,
      nombre: "",
      porcentaje: 0,
      cuentaContable: "",
    },
  });

  useEffect(() => {
    if (open) {
      form.reset(condicion || {
        codigo: '' as any,
        nombre: "",
        porcentaje: 0,
        cuentaContable: "",
      });
    }
  }, [open, condicion, form]);

  function onSubmit(values: z.infer<typeof formSchema>) {
    onSave(values);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>{condicion ? "Editar Condición" : "Crear Nueva Condición"}</DialogTitle>
          <DialogDescription>
            {condicion ? "Modifica los detalles de la condición de ganancias." : "Completa los detalles de la nueva condición."}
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
                    <Input placeholder="Ej: Inscripto - Bienes" {...field} />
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
                  <FormLabel>Porcentaje</FormLabel>
                  <FormControl>
                    <CurrencyInput value={field.value} onChange={field.onChange} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="cuentaContable"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Cuenta Contable</FormLabel>
                   <Select onValueChange={field.onChange} defaultValue={field.value} disabled={loadingAccounts}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder={loadingAccounts ? "Cargando cuentas..." : "Selecciona una cuenta"} />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {accounts.map(account => (
                        <SelectItem key={account.id} value={account.codigo}>
                          {account.codigo} - {account.nombre}
                        </SelectItem>
                      ))}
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
