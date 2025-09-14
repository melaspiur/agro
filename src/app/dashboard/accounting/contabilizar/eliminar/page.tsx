
"use client";

import React, { useState } from 'react';
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { format } from "date-fns";

import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { PeriodoInput } from '@/components/periodo-input';
import { useToast } from '@/hooks/use-toast';
import { revertirContabilizacionSeccion } from '@/services/accounting-service';
import { useCompany } from '@/context/company-context';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { AlertTriangle, Trash2 } from 'lucide-react';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";

const revertirSchema = z.object({
  seccion: z.string().min(1, "Debe seleccionar una sección."),
  periodo: z.string().regex(/^(0[1-9]|1[0-2])\/\d{4}$/, "El formato debe ser MM/AAAA"),
});

type FormData = z.infer<typeof revertirSchema>;

const secciones = [
  { value: "compras", label: "Compras" },
  { value: "ventas", label: "Ventas" },
  { value: "pagos", label: "Pagos" },
  { value: "cobranzas", label: "Cobranzas" },
  { value: "transacciones", label: "Transacciones" },
  { value: "op", label: "Órdenes de Producción" },
];

export default function EliminarContabilizacionPage() {
    const { toast } = useToast();
    const { company } = useCompany();
    const [loading, setLoading] = useState(false);
    const [isConfirmOpen, setIsConfirmOpen] = useState(false);
    const [dataToSubmit, setDataToSubmit] = useState<FormData | null>(null);

    const form = useForm<FormData>({
        resolver: zodResolver(revertirSchema),
        defaultValues: {
            seccion: "",
            periodo: format(new Date(), "MM/yyyy"),
        },
    });

    const handleRevertir = async () => {
        if (!dataToSubmit || !company) return;
        
        setLoading(true);
        setIsConfirmOpen(false);

        try {
            const result = await revertirContabilizacionSeccion(dataToSubmit.seccion, dataToSubmit.periodo, company.id);
             toast({
                title: "Proceso Completado",
                description: result.message,
            });
        } catch (error: any) {
            console.error("Error al revertir:", error);
            toast({
                title: "Error en la Reversión",
                description: error.message || "Ocurrió un error inesperado.",
                variant: "destructive",
                duration: 9000,
            });
        } finally {
            setLoading(false);
            setDataToSubmit(null);
        }
    };
    
    const onConfirmSubmit = (data: FormData) => {
        setDataToSubmit(data);
        setIsConfirmOpen(true);
    };
    
    return (
        <>
        <div className="flex flex-1 flex-col gap-4">
            <h1 className="text-3xl font-bold tracking-tight">Eliminar Contabilizaciones</h1>
            <p className="text-muted-foreground">
                Revierta los asientos automáticos de una sección y período específicos.
            </p>

             <Alert variant="destructive">
                <AlertTriangle className="h-4 w-4" />
                <AlertTitle>¡Acción Irreversible!</AlertTitle>
                <AlertDescription>
                   Esta herramienta eliminará permanentemente los asientos contables y desmarcará los comprobantes originales. Úsela con extrema precaución.
                </AlertDescription>
            </Alert>


            <Card className="max-w-xl">
                <Form {...form}>
                    <form onSubmit={form.handleSubmit(onConfirmSubmit)}>
                        <CardHeader>
                            <CardTitle>Revertir Asientos</CardTitle>
                            <CardDescription>
                                Se eliminarán todos los asientos automáticos de la sección y período seleccionados.
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-6 items-end">
                             <FormField
                                control={form.control}
                                name="seccion"
                                render={({ field }) => (
                                    <FormItem>
                                    <FormLabel>Sección a Revertir</FormLabel>
                                    <Select onValueChange={field.onChange} defaultValue={field.value}>
                                        <FormControl>
                                        <SelectTrigger>
                                            <SelectValue placeholder="Seleccione una sección" />
                                        </SelectTrigger>
                                        </FormControl>
                                        <SelectContent>
                                        {secciones.map(s => (
                                            <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
                                        ))}
                                        </SelectContent>
                                    </Select>
                                    <FormMessage />
                                    </FormItem>
                                )}
                            />
                             <FormField
                                control={form.control}
                                name="periodo"
                                render={({ field }) => (
                                    <FormItem>
                                    <FormLabel>Revertir del Período</FormLabel>
                                    <FormControl>
                                        <PeriodoInput value={field.value} onChange={field.onChange} />
                                    </FormControl>
                                    <FormMessage />
                                    </FormItem>
                                )}
                            />
                        </CardContent>
                        <CardFooter>
                            <Button type="submit" loading={loading} variant="destructive">
                                <Trash2 className="mr-2 h-4 w-4"/>
                                Revertir Contabilización
                            </Button>
                        </CardFooter>
                    </form>
                </Form>
            </Card>
        </div>
        <AlertDialog open={isConfirmOpen} onOpenChange={setIsConfirmOpen}>
            <AlertDialogContent>
                <AlertDialogHeader>
                <AlertDialogTitle>¿Está absolutamente seguro?</AlertDialogTitle>
                <AlertDialogDescription>
                    Esta acción es irreversible. Se eliminarán los asientos de la sección <strong>{secciones.find(s=>s.value === dataToSubmit?.seccion)?.label}</strong> para el período <strong>{dataToSubmit?.periodo}</strong>. Los comprobantes originales volverán a estar disponibles para modificar y contabilizar.
                </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                <AlertDialogAction onClick={handleRevertir} className="bg-destructive hover:bg-destructive/90">
                    Sí, entiendo y quiero revertir
                </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
        </>
    );
}
