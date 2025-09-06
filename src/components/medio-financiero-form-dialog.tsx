
"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import * as z from "zod";
import { useEffect, useState, useCallback } from "react";
import { collection, getDocs } from "firebase/firestore";
import { Account } from "@/components/account-form-dialog";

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
import { useCompany } from "@/context/company-context";
import { getFirebaseInstances } from "@/lib/firebase";

const tiposDeMedio = ["Efectivo", "Mon.Extrang.", "Banco", "Tarjeta", "Cheque Terc."] as const;

const medioFinancieroSchema = z.object({
  codigo: z.coerce
    .number()
    .int({ message: "El código debe ser un número entero." })
    .min(1, { message: "El código debe ser como mínimo 1." })
    .max(99, { message: "El código no puede ser mayor a 99." }),
  nombre: z.string()
    .min(1, { message: "El nombre es requerido." })
    .max(50, { message: "El nombre no puede tener más de 50 caracteres." }),
  tipo: z.enum(tiposDeMedio, {
    required_error: "Debe seleccionar un tipo.",
  }),
  cuentaContable: z.string()
    .length(8, { message: "Debes seleccionar una cuenta contable." })
    .min(1, { message: "Debes seleccionar una cuenta contable." }),
});

export type MedioFinanciero = z.infer<typeof medioFinancieroSchema> & { id?: string };

interface MedioFinancieroFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (medio: Omit<MedioFinanciero, 'id'>) => Promise<void>;
  medio: MedioFinanciero | null;
}

export function MedioFinancieroFormDialog({ open, onOpenChange, onSave, medio }: MedioFinancieroFormDialogProps) {
  const { toast } = useToast();
  const { company } = useCompany();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loadingAccounts, setLoadingAccounts] = useState(true);

  const fetchAccounts = useCallback(async () => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    setLoadingAccounts(true);
    try {
      const accountsCollection = collection(db, "accounts");
      const accountsSnapshot = await getDocs(accountsCollection);
      const accountsList = accountsSnapshot.docs
        .map(doc => ({ id: doc.id, ...doc.data() } as Account))
        .sort((a, b) => a.codigo.localeCompare(b.codigo));
      setAccounts(accountsList);
    } catch (error) {
      console.error("Error fetching accounts for form: ", error);
      toast({
        title: "Error",
        description: "No se pudieron cargar las cuentas contables.",
        variant: "destructive",
      });
    } finally {
      setLoadingAccounts(false);
    }
  }, [company, toast]);

  useEffect(() => {
    if (open) {
      fetchAccounts();
    }
  }, [open, fetchAccounts]);
  
  const form = useForm<z.infer<typeof medioFinancieroSchema>>({
    resolver: zodResolver(medioFinancieroSchema),
    defaultValues: medio || {
      codigo: undefined,
      nombre: "",
      cuentaContable: "",
      tipo: undefined,
    },
  });

  useEffect(() => {
    if (open) {
      form.reset(medio || {
        codigo: '' as any,
        nombre: "",
        cuentaContable: "",
        tipo: undefined,
      });
    }
  }, [open, medio, form]);

  function onSubmit(values: z.infer<typeof medioFinancieroSchema>) {
    onSave(values);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>{medio ? "Editar Medio Financiero" : "Crear Nuevo Medio Financiero"}</DialogTitle>
          <DialogDescription>
            {medio ? "Modifica los detalles del medio financiero." : "Completa los detalles del nuevo medio financiero."}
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
                    <Input placeholder="Ej: Tarjeta de Crédito Visa" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="tipo"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Tipo</FormLabel>
                   <Select onValueChange={field.onChange} defaultValue={field.value}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder="Selecciona un tipo" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {tiposDeMedio.map(tipo => (
                        <SelectItem key={tipo} value={tipo}>{tipo}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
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
