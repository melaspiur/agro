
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

const percepcionSchemaBase = z.object({
  codigo: z.coerce
    .number()
    .int({ message: "El código debe ser un número entero." })
    .min(1, { message: "El código debe ser como mínimo 1." })
    .max(99, { message: "El código no puede ser mayor a 99." }),
  nombre: z.string()
    .min(1, { message: "El nombre es requerido." })
    .max(50, { message: "El nombre no puede tener más de 50 caracteres." }),
  cuentaContable: z.string()
    .length(8, { message: "Debes seleccionar una cuenta contable." })
    .min(1, { message: "Debes seleccionar una cuenta contable." }),
});

export type Percepcion = z.infer<typeof percepcionSchemaBase> & { id?: string };

interface PercepcionFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (percepcion: Omit<Percepcion, 'id'>) => Promise<void>;
  percepcion: Percepcion | null;
  existingCodes: number[];
}

export function PercepcionFormDialog({ open, onOpenChange, onSave, percepcion, existingCodes }: PercepcionFormDialogProps) {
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
      // Filter for accounts that start with '102010'
      const accountsSnapshot = await getDocs(accountsCollection);
      const accountsList = accountsSnapshot.docs
        .map(doc => ({ id: doc.id, ...doc.data() } as Account))
        .filter(acc => acc.codigo.startsWith('102010'))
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

  const formSchema = percepcionSchemaBase.refine(
    (data) => {
      if (percepcion && percepcion.codigo === data.codigo) {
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
    defaultValues: percepcion || {
      codigo: undefined,
      nombre: "",
      cuentaContable: "",
    },
  });

  useEffect(() => {
    if (open) {
      form.reset(percepcion || {
        codigo: '' as any,
        nombre: "",
        cuentaContable: "",
      });
    }
  }, [open, percepcion, form]);

  function onSubmit(values: z.infer<typeof formSchema>) {
    onSave(values);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>{percepcion ? "Editar Percepción" : "Crear Nueva Percepción"}</DialogTitle>
          <DialogDescription>
            {percepcion ? "Modifica los detalles de la percepción." : "Completa los detalles de la nueva percepción."}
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
                    <Input placeholder="Ej: Percepción IIBB Bs. As." {...field} />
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

    