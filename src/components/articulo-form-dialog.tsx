
"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import * as z from "zod";
import { useEffect, useState, useCallback } from "react";
import { collection, getDocs } from "firebase/firestore";
import { Account } from "@/components/account-form-dialog";
import { Categoria } from "@/components/categoria-form-dialog";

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
import { useToast } from "@/hooks/use-toast";
import { useCompany } from "@/context/company-context";
import { getFirebaseInstances } from "@/lib/firebase";
import { Combobox } from "./ui/combobox";

const articuloSchema = z.object({
  codigo: z.string()
    .length(5, { message: "El código debe tener exactamente 5 dígitos." })
    .regex(/^\d{5}$/, { message: "El código debe contener solo números." }),
  nombre: z.string()
    .min(1, { message: "El nombre es requerido." })
    .max(50, { message: "El nombre no puede tener más de 50 caracteres." }),
  cuentaContableActivo: z.string()
    .length(8, { message: "Debes seleccionar una cuenta contable de Activo." })
    .min(1, { message: "Debes seleccionar una cuenta contable de Activo." }),
  cuentaContableResultado: z.string()
    .length(8, { message: "Debes seleccionar una cuenta contable de Resultado." })
    .min(1, { message: "Debes seleccionar una cuenta contable de Resultado." }),
  categoriaId: z.string().min(1, "Debe seleccionar una categoría."),
});

export type Articulo = z.infer<typeof articuloSchema> & { id?: string; categoriaNombre?: string; };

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
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchData = useCallback(async () => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);

    setLoading(true);
    try {
      const [accountsSnap, categoriasSnap] = await Promise.all([
         getDocs(collection(db, "accounts")),
         getDocs(collection(db, "categorias"))
      ]);
      
      const accountsList = accountsSnap.docs
        .map(doc => ({ id: doc.id, ...doc.data() } as Account))
        .sort((a, b) => a.codigo.localeCompare(b.codigo));
      setAccounts(accountsList);

      const categoriasList = categoriasSnap.docs
        .map(doc => ({ id: doc.id, ...doc.data() } as Categoria))
        .sort((a,b) => a.codigo - b.codigo);
      setCategorias(categoriasList);

    } catch (error) {
      console.error("Error fetching data for form: ", error);
      toast({
        title: "Error",
        description: "No se pudieron cargar las cuentas o categorías.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  }, [company, toast]);

  useEffect(() => {
    if (open) {
      fetchData();
    }
  }, [open, fetchData]);
  
  const form = useForm<z.infer<typeof articuloSchema>>({
    resolver: zodResolver(articuloSchema),
    defaultValues: articulo || {
      codigo: "",
      nombre: "",
      cuentaContableActivo: "",
      cuentaContableResultado: "",
      categoriaId: "",
    },
  });

  useEffect(() => {
    if (open) {
      form.reset(articulo || {
        codigo: "",
        nombre: "",
        cuentaContableActivo: "",
        cuentaContableResultado: "",
        categoriaId: "",
      });
    }
  }, [open, articulo, form]);

  function onSubmit(values: z.infer<typeof articuloSchema>) {
    onSave(values);
  }
  
  const cuentasActivo = accounts.filter(a => ['1', '2', '3'].includes(a.codigo[0]));
  const cuentasResultado = accounts.filter(a => ['4', '5'].includes(a.codigo[0]));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>{articulo ? "Editar Artículo" : "Crear Nuevo Artículo"}</DialogTitle>
          <DialogDescription>
            {articulo ? "Modifica los detalles del artículo." : "Completa los detalles del nuevo artículo."}
          </DialogDescription>
        </DialogHeader>
        <div className="flex-grow overflow-y-auto pr-4 -mr-4">
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 pr-4">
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
              name="cuentaContableActivo"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Cuenta Contable Activo</FormLabel>
                   <Combobox
                      options={cuentasActivo.map(c => ({ value: c.codigo, label: `${c.codigo} - ${c.nombre}` }))}
                      value={field.value}
                      onChange={field.onChange}
                      placeholder={loading ? "Cargando..." : "Selecciona una cuenta de activo"}
                      notfoundtext="No encontrada."
                      disabled={loading}
                    />
                  <FormMessage />
                </FormItem>
              )}
            />
             <FormField
              control={form.control}
              name="cuentaContableResultado"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Cuenta Contable Resultado</FormLabel>
                   <Combobox
                      options={cuentasResultado.map(c => ({ value: c.codigo, label: `${c.codigo} - ${c.nombre}` }))}
                      value={field.value}
                      onChange={field.onChange}
                      placeholder={loading ? "Cargando..." : "Selecciona una cuenta de resultado"}
                      notfoundtext="No encontrada."
                      disabled={loading}
                    />
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="categoriaId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Categoría</FormLabel>
                   <Combobox
                      options={categorias.map(c => ({ value: c.id!, label: `${c.codigo} - ${c.nombre}` }))}
                      value={field.value}
                      onChange={field.onChange}
                      placeholder={loading ? "Cargando..." : "Selecciona una categoría"}
                      notfoundtext="No encontrada."
                      disabled={loading}
                    />
                  <FormMessage />
                </FormItem>
              )}
            />
             <button type="submit" id="articulo-form-submit-button" className="hidden"></button>
          </form>
        </Form>
        </div>
         <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>
               <Button asChild>
                    <label htmlFor="articulo-form-submit-button" className="cursor-pointer">
                        Guardar
                    </label>
                </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
