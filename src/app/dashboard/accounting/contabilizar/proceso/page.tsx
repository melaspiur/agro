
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
import { contabilizarSeccion } from '@/services/accounting-service';
import { useCompany } from '@/context/company-context';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { AlertCircle } from 'lucide-react';

const contabilizarSchema = z.object({
  seccion: z.string().min(1, "Debe seleccionar una sección."),
  periodo: z.string().regex(/^(0[1-9]|1[0-2])\/\d{4}$/, "El formato debe ser MM/AAAA"),
});

type FormData = z.infer<typeof contabilizarSchema>;

const secciones = [
  { value: "todas", label: "Todas" },
  { value: "compras", label: "Compras" },
  { value: "ventas", label: "Ventas" },
  { value: "pagos", label: "Pagos" },
  { value: "cobranzas", label: "Cobranzas" },
  { value: "transacciones", label: "Transacciones" },
  { value: "op", label: "Órdenes de Producción" },
];

export default function ContabilizarProcesoPage() {
    const { toast } = useToast();
    const { company } = useCompany();
    const [loading, setLoading] = useState(false);
    const [lastResult, setLastResult] = useState<{ message: string, count: number } | null>(null);

    const form = useForm<FormData>({
        resolver: zodResolver(contabilizarSchema),
        defaultValues: {
            seccion: "",
            periodo: format(new Date(), "MM/yyyy"),
        },
    });

    const onSubmit = async (data: FormData) => {
        if (!company) {
            toast({ title: "Error", description: "No se ha seleccionado una empresa.", variant: "destructive" });
            return;
        }
        setLoading(true);
        setLastResult(null);
        try {
            const result = await contabilizarSeccion(data.seccion, data.periodo, company.id);
            setLastResult(result);
            toast({
                title: result.count > 0 ? "Proceso Completado" : "Nada para Procesar",
                description: result.message,
            });
        } catch (error: any) {
            console.error("Error al contabilizar:", error);
            toast({
                title: "Error en la Contabilización",
                description: error.message || "Ocurrió un error inesperado.",
                variant: "destructive",
                duration: 9000,
            });
        } finally {
            setLoading(false);
        }
    };
    
    return (
        <div className="flex flex-1 flex-col gap-4">
            <h1 className="text-3xl font-bold tracking-tight">Proceso de Contabilización</h1>
            <p className="text-muted-foreground">
                Genere asientos contables automáticos para los movimientos de cada sección hasta un período determinado.
            </p>

             <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>Proceso Irreversible</AlertTitle>
                <AlertDescription>
                   Una vez que un comprobante es contabilizado, no podrá ser modificado ni eliminado.
                </AlertDescription>
            </Alert>


            <Card className="max-w-xl">
                <Form {...form}>
                    <form onSubmit={form.handleSubmit(onSubmit)}>
                        <CardHeader>
                            <CardTitle>Procesar Asientos</CardTitle>
                            <CardDescription>
                                Se procesarán todos los movimientos no contabilizados de la sección seleccionada, hasta el último día del período indicado (inclusive).
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-6 items-end">
                             <FormField
                                control={form.control}
                                name="seccion"
                                render={({ field }) => (
                                    <FormItem>
                                    <FormLabel>Sección a Contabilizar</FormLabel>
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
                                    <FormLabel>Contabilizar hasta el Período</FormLabel>
                                    <FormControl>
                                        <PeriodoInput value={field.value} onChange={field.onChange} />
                                    </FormControl>
                                    <FormMessage />
                                    </FormItem>
                                )}
                            />
                        </CardContent>
                        <CardFooter>
                            <Button type="submit" loading={loading}>
                                Contabilizar
                            </Button>
                        </CardFooter>
                    </form>
                </Form>
            </Card>
             {lastResult && (
                <Card className="max-w-xl">
                    <CardHeader>
                        <CardTitle>Resultado de la Última Operación</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <p>{lastResult.message}</p>
                    </CardContent>
                </Card>
            )}
        </div>
    );
}
