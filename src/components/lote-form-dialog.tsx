
"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import * as z from "zod";
import { useEffect, useState, useCallback } from "react";
import { collection, getDocs } from "firebase/firestore";
import { Campo } from "@/components/campo-form-dialog";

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
import { Combobox } from "./ui/combobox";
import { useCompany } from "@/context/company-context";
import { getFirebaseInstances } from "@/lib/firebase";

const loteSchema = z.object({
  codigo: z.coerce
    .number()
    .int({ message: "El código debe ser un número entero." })
    .min(1, { message: "El código debe ser como mínimo 1." })
    .max(999, { message: "El código no puede ser mayor a 999." }),
  descripcion: z.string()
    .min(1, { message: "La descripción es requerida." })
    .max(50, { message: "La descripción no puede tener más de 50 caracteres." }),
  campoId: z.string().min(1, { message: "Debe seleccionar un campo." }),
});

export type Lote = z.infer<typeof loteSchema> & { id?: string; campoNombre?: string; };

interface LoteFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (lote: Omit<Lote, 'id'>) => Promise<void>;
  lote: Lote | null;
  existingCodes: number[];
}

export function LoteFormDialog({ open, onOpenChange, onSave, lote, existingCodes }: LoteFormDialogProps) {
  const { toast } = useToast();
  const { company } = useCompany();
  const [campos, setCampos] = useState<Campo[]>([]);
  const [loadingCampos, setLoadingCampos] = useState(true);

  const fetchCampos = useCallback(async () => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    setLoadingCampos(true);
    try {
      const camposCollection = collection(db, "campos");
      const camposSnapshot = await getDocs(camposCollection);
      setCampos(camposSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Campo)).sort((a,b)=>a.codigo - b.codigo));
    } catch (error) {
      toast({ title: "Error", description: "No se pudieron cargar los campos.", variant: "destructive" });
    } finally {
      setLoadingCampos(false);
    }
  }, [company, toast]);

  useEffect(() => {
    if (open) {
      fetchCampos();
    }
  }, [open, fetchCampos]);
  
  const formSchemaWithUniqueCode = loteSchema.refine(
    (data) => {
      if (lote && lote.codigo === data.codigo) return true;
      return !existingCodes.includes(data.codigo);
    },
    {
      message: "Este código ya existe.",
      path: ["codigo"],
    }
  );

  const form = useForm<z.infer<typeof formSchemaWithUniqueCode>>({
    resolver: zodResolver(formSchemaWithUniqueCode),
    defaultValues: lote || {
      codigo: undefined,
      descripcion: "",
      campoId: "",
    },
  });

  useEffect(() => {
    if (open) {
      form.reset(lote || {
        codigo: '' as any,
        descripcion: "",
        campoId: "",
      });
    }
  }, [open, lote, form]);

  function onSubmit(values: z.infer<typeof formSchemaWithUniqueCode>) {
    onSave(values);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>{lote ? "Editar Lote" : "Crear Nuevo Lote"}</DialogTitle>
          <DialogDescription>
            {lote ? "Modifica los detalles del lote." : "Completa los detalles del nuevo lote."}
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
                    <Input type="number" placeholder="101" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="descripcion"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Descripción</FormLabel>
                  <FormControl>
                    <Input placeholder="Ej: La Cuchilla" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
             <FormField
              control={form.control}
              name="campoId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Campo</FormLabel>
                   <Combobox
                      options={campos.map(c => ({ value: c.id!, label: `${c.codigo} - ${c.nombre}` }))}
                      value={field.value}
                      onChange={field.onChange}
                      placeholder={loadingCampos ? "Cargando..." : "Selecciona un campo"}
                      notfoundtext="No se encontraron campos."
                      disabled={loadingCampos}
                    />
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

    