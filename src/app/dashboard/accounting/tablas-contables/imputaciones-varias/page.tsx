
"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { doc, getDoc, setDoc, collection, getDocs } from "firebase/firestore";
import { useCompany } from "@/context/company-context";
import { getFirebaseInstances } from "@/lib/firebase";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { useToast } from "@/hooks/use-toast";
import Loader from "@/components/loader";
import { Combobox } from "@/components/ui/combobox";
import { Account } from "@/components/account-form-dialog";

const CONFIG_DOC_ID = "imputacionesConfig";

const formSchema = z.object({
  cuentaContableProveedores: z.string().optional(),
  cuentaContableClientes: z.string().optional(),
  cuentaIvaVentas: z.string().optional(),
  cuentaIvaCompras: z.string().optional(),
});

type FormData = z.infer<typeof formSchema>;

export default function ImputacionesVariasPage() {
  const { company } = useCompany();
  const [loading, setLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const { toast } = useToast();

  const form = useForm<FormData>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      cuentaContableProveedores: "",
      cuentaContableClientes: "",
      cuentaIvaVentas: "",
      cuentaIvaCompras: "",
    }
  });

  const fetchConfig = useCallback(async () => {
    if (!company) return;
    setLoading(true);
    try {
      const { db } = getFirebaseInstances(company);
      const [configDocSnap, accountsSnap] = await Promise.all([
        getDoc(doc(db, "configuracion", CONFIG_DOC_ID)),
        getDocs(collection(db, "accounts")),
      ]);
      
      const accountsList = accountsSnap.docs
        .map(doc => ({ id: doc.id, ...doc.data() } as Account))
        .sort((a, b) => a.codigo.localeCompare(b.codigo));
      setAccounts(accountsList);

      if (configDocSnap.exists()) {
        const data = configDocSnap.data();
        form.reset({
            cuentaContableProveedores: data.cuentaContableProveedores || "",
            cuentaContableClientes: data.cuentaContableClientes || "",
            cuentaIvaVentas: data.cuentaIvaVentas || "",
            cuentaIvaCompras: data.cuentaIvaCompras || "",
        });
      }
    } catch (error) {
      console.error("Error fetching config data: ", error);
      toast({
        title: "Error de Carga",
        description: "No se pudo cargar la configuración de imputaciones.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  }, [company, toast, form]);

  useEffect(() => {
    fetchConfig();
  }, [fetchConfig]);

  const onSubmit = async (data: FormData) => {
    if (!company) return;
    setIsSaving(true);
    try {
      const { db } = getFirebaseInstances(company);
      const configDocRef = doc(db, "configuracion", CONFIG_DOC_ID);
      await setDoc(configDocRef, data, { merge: true });

      toast({
        title: "Éxito",
        description: "La configuración de imputaciones ha sido actualizada.",
      });
    } catch (error) {
      console.error("Error saving config data: ", error);
      toast({
        title: "Error al Guardar",
        description: "No se pudieron guardar los cambios.",
        variant: "destructive",
      });
    } finally {
      setIsSaving(false);
    }
  };

  if (loading) {
    return <Loader />;
  }

  const accountOptions = accounts.map(acc => ({ value: acc.codigo, label: `${acc.codigo} - ${acc.nombre}` }));
  const ivaVentasOptions = accounts.filter(a => a.codigo.startsWith('2')).map(acc => ({ value: acc.codigo, label: `${acc.codigo} - ${acc.nombre}` }));
  const ivaComprasOptions = accounts.filter(a => a.codigo.startsWith('1')).map(acc => ({ value: acc.codigo, label: `${acc.codigo} - ${acc.nombre}` }));

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Imputaciones Varias</h1>
          <p className="text-muted-foreground">
            Configura las cuentas contables generales para clientes, proveedores e impuestos.
          </p>
        </div>
      </div>
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)}>
        <Card className="max-w-4xl">
            <CardHeader>
            <CardTitle>Cuentas Contables Generales</CardTitle>
            <CardDescription>
                Estas cuentas se usarán por defecto si un tercero no tiene una cuenta específica o para impuestos generales.
            </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <FormField
                    control={form.control}
                    name="cuentaContableProveedores"
                    render={({ field }) => (
                        <FormItem>
                        <FormLabel>Cuenta General Proveedores</FormLabel>
                        <Combobox
                            options={accountOptions}
                            value={field.value}
                            onChange={field.onChange}
                            placeholder="Seleccionar cuenta..."
                            notfoundtext="No encontrada."
                        />
                        <FormMessage />
                        </FormItem>
                    )}
                />
                <FormField
                    control={form.control}
                    name="cuentaContableClientes"
                    render={({ field }) => (
                        <FormItem>
                        <FormLabel>Cuenta General Clientes</FormLabel>
                        <Combobox
                            options={accountOptions}
                            value={field.value}
                            onChange={field.onChange}
                            placeholder="Seleccionar cuenta..."
                            notfoundtext="No encontrada."
                        />
                        <FormMessage />
                        </FormItem>
                    )}
                />
                <FormField
                    control={form.control}
                    name="cuentaIvaVentas"
                    render={({ field }) => (
                        <FormItem>
                        <FormLabel>Cuenta IVA Ventas (Débito Fiscal)</FormLabel>
                        <Combobox
                            options={ivaVentasOptions}
                            value={field.value}
                            onChange={field.onChange}
                            placeholder="Seleccionar cuenta de pasivo..."
                            notfoundtext="No encontrada."
                        />
                        <FormMessage />
                        </FormItem>
                    )}
                />
                <FormField
                    control={form.control}
                    name="cuentaIvaCompras"
                    render={({ field }) => (
                        <FormItem>
                        <FormLabel>Cuenta IVA Compras (Crédito Fiscal)</FormLabel>
                        <Combobox
                            options={ivaComprasOptions}
                            value={field.value}
                            onChange={field.onChange}
                            placeholder="Seleccionar cuenta de activo..."
                            notfoundtext="No encontrada."
                        />
                        <FormMessage />
                        </FormItem>
                    )}
                />
            </CardContent>
            <CardFooter>
            <Button type="submit" loading={isSaving}>
                Guardar Cambios
            </Button>
            </CardFooter>
        </Card>
      </form>
    </Form>
    </div>
  );
}
