"use client";

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useCompany } from '@/context/company-context';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { useForm, useFieldArray } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from '@/components/ui/card';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Trash2, ArrowLeft } from 'lucide-react';
import { getFirebaseInstances } from '@/lib/firebase';
import { doc, setDoc, writeBatch, collection } from 'firebase/firestore';


const CONFIG_PASSWORD = "Carmen1963";

const companySchema = z.object({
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

const setupFormSchema = z.object({
  companies: z.array(companySchema),
});

export default function SetupPage() {
  const { companies, loading, setCompanies, company } = useCompany();
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [password, setPassword] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const { toast } = useToast();
  const router = useRouter();

  const form = useForm<z.infer<typeof setupFormSchema>>({
    resolver: zodResolver(setupFormSchema),
    defaultValues: { companies: [] },
  });

  useEffect(() => {
    if (!loading) {
      form.reset({
        companies: companies.map(c => ({
          ...c,
          config: c.config || { projectId: '', appId: '', storageBucket: '', apiKey: '', authDomain: '', messagingSenderId: '' }
        })),
      });
    }
  }, [loading, companies, form]);


  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: "companies",
  });

  const handleAuth = () => {
    if (password === CONFIG_PASSWORD) {
      setIsAuthenticated(true);
    } else {
      toast({ title: 'Error', description: 'Contraseña incorrecta.', variant: 'destructive' });
    }
  };

  const onSubmit = async (data: z.infer<typeof setupFormSchema>) => {
    setIsSaving(true);
    if (!company) {
        toast({ title: 'Error', description: 'No hay una empresa principal seleccionada para guardar la configuración.', variant: 'destructive' });
        setIsSaving(false);
        return;
    }

    try {
        const { db } = getFirebaseInstances(company);
        const batch = writeBatch(db);

        // First, update localStorage to reflect changes immediately on the client
        setCompanies(data.companies);

        // Then, save the entire configuration to the Firestore of the primary company
        const configCollectionRef = collection(db, "companies_config");
        
        // This is a simple approach: clear and set. For more complex scenarios, you might merge.
        // For simplicity, we'll just set each document by its ID.
        data.companies.forEach(comp => {
            const docRef = doc(configCollectionRef, comp.id);
            batch.set(docRef, comp);
        });

        // Here you might want to delete companies from Firestore that are no longer in the list.
        // This part is omitted for simplicity but would be necessary in a full implementation.

        await batch.commit();
        
        toast({ title: 'Éxito', description: 'Configuración de empresas guardada.' });
        router.push('/');

    } catch (error) {
        console.error("Error saving companies:", error);
        toast({ title: 'Error', description: 'No se pudo guardar la configuración en Firestore.', variant: 'destructive'});
    } finally {
        setIsSaving(false);
    }
  };

  if (!isAuthenticated) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Card className="w-full max-w-sm">
          <CardHeader>
            <CardTitle>Acceso a Configuración</CardTitle>
            <CardDescription>Ingrese la contraseña para modificar las empresas.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="password">Contraseña</Label>
              <Input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAuth()}
              />
            </div>
          </CardContent>
          <CardFooter className="flex justify-between">
            <Button variant="outline" onClick={() => router.push('/')}>Volver</Button>
            <Button onClick={handleAuth}>Ingresar</Button>
          </CardFooter>
        </Card>
      </div>
    );
  }

  return (
    <div className="container mx-auto p-4 md:p-8">
        <div className="flex items-center gap-4 mb-8">
            <Button variant="outline" size="icon" onClick={() => router.push('/')}>
                <ArrowLeft className="h-4 w-4" />
            </Button>
            <h1 className="text-3xl font-bold tracking-tight">Configurar Empresas</h1>
        </div>
        <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-8">
                {fields.map((field, index) => {
                    return (
                    <Card key={field.id} className="relative">
                        <CardHeader>
                            <CardTitle>Empresa {index + 1}</CardTitle>
                             <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="absolute top-4 right-4 text-destructive hover:text-destructive"
                                onClick={() => remove(index)}
                             >
                                <Trash2 className="h-4 w-4" />
                            </Button>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                <FormField control={form.control} name={`companies.${index}.name`} render={({ field }) => (<FormItem><FormLabel>Nombre</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
                                <FormField control={form.control} name={`companies.${index}.id`} render={({ field }) => (<FormItem><FormLabel>ID (único, en minúsculas)</FormLabel><FormControl><Input {...field} disabled={index===0} /></FormControl><FormMessage /></FormItem>)} />
                                <FormField control={form.control} name={`companies.${index}.cuit`} render={({ field }) => (<FormItem><FormLabel>CUIT</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
                            </div>
                            <p className="font-medium text-sm pt-4">Configuración de Firebase</p>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 border p-4 rounded-md">
                                <FormField control={form.control} name={`companies.${index}.config.projectId`} render={({ field }) => (<FormItem><FormLabel>Project ID</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
                                <FormField control={form.control} name={`companies.${index}.config.appId`} render={({ field }) => (<FormItem><FormLabel>App ID</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
                                <FormField control={form.control} name={`companies.${index}.config.storageBucket`} render={({ field }) => (<FormItem><FormLabel>Storage Bucket</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
                                <FormField control={form.control} name={`companies.${index}.config.apiKey`} render={({ field }) => (<FormItem><FormLabel>API Key</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
                                <FormField control={form.control} name={`companies.${index}.config.authDomain`} render={({ field }) => (<FormItem><FormLabel>Auth Domain</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
                                <FormField control={form.control} name={`companies.${index}.config.messagingSenderId`} render={({ field }) => (<FormItem><FormLabel>Messaging Sender ID</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
                            </div>
                        </CardContent>
                    </Card>
                )})}

                 <Button type="button" variant="outline" onClick={() => append({ id: `empresa-${Date.now()}`, name: '', cuit: '', config: { projectId: '', appId: '', storageBucket: '', apiKey: '', authDomain: '', messagingSenderId: '' } })}>
                    Agregar Nueva Empresa
                </Button>

                <div className="flex justify-end gap-2">
                    <Button type="button" variant="ghost" onClick={() => router.push('/')}>Cancelar</Button>
                    <Button type="submit" loading={isSaving}>Guardar Configuración</Button>
                </div>
            </form>
        </Form>
    </div>
  );
}
