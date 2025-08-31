
"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import * as z from "zod";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Company } from "@/lib/company-config";

const companyFormSchema = z.object({
  id: z.string().min(1, 'El ID es requerido.').toLowerCase(),
  name: z.string().min(1, 'El nombre es requerido.'),
  cuit: z.string().regex(/^\d{11}$/, 'El CUIT debe tener 11 dígitos.'),
  config: z.object({
    projectId: z.string().min(1, 'Project ID es requerido.'),
    appId: z.string().min(1, 'App ID es requerido.'),
    storageBucket: z.string().min(1, 'Storage Bucket es requerido.'),
    apiKey: z.string().min(1, 'API Key es requerida.'),
    authDomain: z.string().min(1, 'Auth Domain es requerido.'),
    messagingSenderId: z.string().min(1, 'Messaging Sender ID es requerido.'),
  }),
});

export type CompanyFormData = z.infer<typeof companyFormSchema>;

interface CompanyFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (company: Omit<CompanyFormData, 'isNew'>) => Promise<void>;
  company: CompanyFormData | null;
  existingIds: string[];
}

export function CompanyFormDialog({ open, onOpenChange, onSave, company, existingIds }: CompanyFormDialogProps) {
  
  const formSchemaWithUniqueId = companyFormSchema.refine(
    (data) => {
      if (company && company.id === data.id) return true;
      return !existingIds.includes(data.id);
    },
    {
      message: "Este ID ya existe.",
      path: ["id"],
    }
  );

  const form = useForm<z.infer<typeof formSchemaWithUniqueId>>({
    resolver: zodResolver(formSchemaWithUniqueId),
    defaultValues: company || {
      id: '',
      name: '',
      cuit: '',
      config: { projectId: '', appId: '', storageBucket: '', apiKey: '', authDomain: '', messagingSenderId: '' }
    },
  });

  useEffect(() => {
    if (open) {
      form.reset(company || {
        id: '',
        name: '',
        cuit: '',
        config: { projectId: '', appId: '', storageBucket: '', apiKey: '', authDomain: '', messagingSenderId: '' }
      });
    }
  }, [open, company, form]);

  function onSubmit(values: z.infer<typeof formSchemaWithUniqueId>) {
    onSave(values);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl flex flex-col max-h-[90vh]">
        <DialogHeader>
          <DialogTitle>{company ? "Editar Empresa" : "Crear Nueva Empresa"}</DialogTitle>
          <DialogDescription>
            {company ? "Modifica los detalles de la empresa." : "Completa los detalles de la nueva empresa."}
          </DialogDescription>
        </DialogHeader>
        <div className="flex-grow overflow-y-auto pr-4 -mr-4">
            <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6 pr-4">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <FormField control={form.control} name="name" render={({ field }) => (<FormItem><FormLabel>Nombre</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
                    <FormField control={form.control} name="id" render={({ field }) => (<FormItem><FormLabel>ID (único, minúsculas)</FormLabel><FormControl><Input {...field} disabled={!!company} /></FormControl><FormMessage /></FormItem>)} />
                    <FormField control={form.control} name="cuit" render={({ field }) => (<FormItem><FormLabel>CUIT</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
                </div>
                <p className="font-medium text-sm pt-4">Configuración de Firebase</p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 border p-4 rounded-md">
                    <FormField control={form.control} name="config.projectId" render={({ field }) => (<FormItem><FormLabel>Project ID</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
                    <FormField control={form.control} name="config.appId" render={({ field }) => (<FormItem><FormLabel>App ID</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
                    <FormField control={form.control} name="config.storageBucket" render={({ field }) => (<FormItem><FormLabel>Storage Bucket</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
                    <FormField control={form.control} name="config.apiKey" render={({ field }) => (<FormItem><FormLabel>API Key</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
                    <FormField control={form.control} name="config.authDomain" render={({ field }) => (<FormItem><FormLabel>Auth Domain</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
                    <FormField control={form.control} name="config.messagingSenderId" render={({ field }) => (<FormItem><FormLabel>Messaging Sender ID</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
                </div>
                <button type="submit" id="company-form-submit-button" className="hidden"></button>
            </form>
            </Form>
        </div>
        <DialogFooter className="mt-4 pt-4 border-t">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>
            <Button asChild>
                <label htmlFor="company-form-submit-button" className="cursor-pointer">Guardar</label>
            </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
