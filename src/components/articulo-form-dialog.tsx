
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

const articuloSchema = z.object({
  codigo: z.string()
    .length(5, { message: "El código debe tener exactamente 5 dígitos." })
    .regex(/^\d{5}$/, { message: "El código debe contener solo números." }),
  nombre: z.string()
    .min(1, { message: "El nombre es requerido." })
    .max(50, { message: "El nombre no puede tener más de 50 caracteres." }),
  cuentaContable: z.string()
    .length(8, { message: "Debes seleccionar una cuenta contable." })
    .min(1, { message: "Debes seleccionar una cuenta contable." }),
});

export type Articulo = z.infer<typeof articuloSchema> & { id?: string };

interface ArticuloFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (articulo: Omit<Articulo, 'id'>) => Promise<void>;
  articulo: Articulo | null;
}

export function ArticuloFormDialog({ open, onOpenChange, onSave, articulo }: ArticuloFormDialogProps) {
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
  
  const form = useForm<z.infer<typeof articuloSchema>>({
    resolver: zodResolver(articuloSchema),
    defaultValues: articulo || {
      codigo: "",
      nombre: "",
      cuentaContable: "",
    },
  });

  useEffect(() => {
    if (open) {
      form.reset(articulo || {
        codigo: "",
        nombre: "",
        cuentaContable: "",
      });
    }
  }, [open, articulo, form]);

  function onSubmit(values: z.infer<typeof articuloSchema>) {
    onSave(values);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>{articulo ? "Editar Artículo" : "Crear Nuevo Artículo"}</DialogTitle>
          <DialogDescription>
            {articulo ? "Modifica los detalles del artículo." : "Completa los detalles del nuevo artículo."}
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
                    <Input placeholder="12345" {...field} />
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

    