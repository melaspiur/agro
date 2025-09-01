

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
import type { Company } from "@/lib/company-config";


const companySchemaBase = z.object({
  id: z.string().min(1, "El ID es requerido").regex(/^[a-z0-9-]+$/, "ID solo puede contener letras minúsculas, números y guiones."),
  name: z.string().min(1, "El nombre es requerido"),
  cuit: z.string().length(11, "El CUIT debe tener 11 dígitos"),
  config: z.object({
    projectId: z.string().min(1, "Requerido"),
    appId: z.string().min(1, "Requerido"),
    storageBucket: z.string().min(1, "Requerido"),
    apiKey: z.string().min(1, "Requerido"),
    authDomain: z.string().min(1, "Requerido"),
    messagingSenderId: z.string().min(1, "Requerido"),
  })
});

interface CompanyFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (company: Omit<Company, 'id'> & { id: string }) => Promise<void>;
  company: Company | null;
  existingIds: string[];
}

export function CompanyFormDialog({ open, onOpenChange, onSave, company, existingIds }: CompanyFormDialogProps) {

  const formSchema = companySchemaBase.refine(
    (data) => {
      if (company && company.id === data.id) return true;
      return !existingIds.includes(data.id);
    },
    {
      message: "Este ID ya existe.",
      path: ["id"],
    }
  );
  
  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
  });

  useEffect(() => {
    if (open) {
      form.reset(company || {
        id: "",
        name: "",
        cuit: "",
        config: {
            projectId: "",
            appId: "",
            storageBucket: "",
            apiKey: "",
            authDomain: "",
            messagingSenderId: "",
        }
      });
    }
  }, [open, company, form]);

  function onSubmit(values: z.infer<typeof formSchema>) {
    onSave(values);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{company ? "Editar Empresa" : "Crear Nueva Empresa"}</DialogTitle>
          <DialogDescription>
            {company ? "Modifica los detalles de la empresa." : "Completa los detalles de la nueva empresa."}
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-[70vh] overflow-y-auto p-1">
            <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 py-4" id="company-form">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <FormField control={form.control} name="name" render={({ field }) => (<FormItem><FormLabel>Nombre de la Empresa</FormLabel><FormControl><Input placeholder="Mi Empresa" {...field} /></FormControl><FormMessage /></FormItem>)} />
                    <FormField control={form.control} name="id" render={({ field }) => (<FormItem><FormLabel>ID (único, sin espacios)</FormLabel><FormControl><Input placeholder="miempresa" {...field} disabled={!!company} /></FormControl><FormMessage /></FormItem>)} />
                </div>
                <FormField control={form.control} name="cuit" render={({ field }) => (<FormItem><FormLabel>CUIT</FormLabel><FormControl><Input placeholder="20123456789" {...field} /></FormControl><FormMessage /></FormItem>)} />
                
                <h3 className="text-lg font-semibold pt-4 border-b">Configuración de Firebase</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <FormField control={form.control} name="config.projectId" render={({ field }) => (<FormItem><FormLabel>Project ID</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
                    <FormField control={form.control} name="config.appId" render={({ field }) => (<FormItem><FormLabel>App ID</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
                    <FormField control={form.control} name="config.storageBucket" render={({ field }) => (<FormItem><FormLabel>Storage Bucket</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
                    <FormField control={form.control} name="config.apiKey" render={({ field }) => (<FormItem><FormLabel>API Key</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
                    <FormField control={form.control} name="config.authDomain" render={({ field }) => (<FormItem><FormLabel>Auth Domain</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
                    <FormField control={form.control} name="config.messagingSenderId" render={({ field }) => (<FormItem><FormLabel>Messaging Sender ID</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
                </div>
            </form>
            </Form>
        </div>
         <DialogFooter className="pt-6 border-t">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>
            <Button type="submit" form="company-form">
                Guardar
            </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
