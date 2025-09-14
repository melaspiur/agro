
"use client";

import React, { useState } from 'react';
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { format } from "date-fns";

import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { PeriodoInput } from '@/components/periodo-input';
import { useToast } from '@/hooks/use-toast';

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

export default function ContabilizarPage() {
    const { toast } = useToast();
    const [loading, setLoading] = useState(false);

    const form = useForm<FormData>({
        resolver: zodResolver(contabilizarSchema),
        defaultValues: {
            seccion: "",
            periodo: format(new Date(), "MM/yyyy"),
        },
    });

    const onSubmit = async (data: FormData) => {
        setLoading(true);
        // TODO: Implement actual accounting logic here
        console.log("Contabilizando:", data);
        await new Promise(resolve => setTimeout(resolve, 1500));
        toast({
            title: "Función en Desarrollo",
            description: `La contabilización para la sección "${data.seccion}" aún no está implementada.`,
        });
        setLoading(false);
    };
    
    return (
        <div className="flex flex-1 flex-col gap-4">
            <h1 className="text-3xl font-bold tracking-tight">Contabilizar Secciones</h1>
            <p className="text-muted-foreground">
                Genere asientos contables automáticos para los movimientos de cada sección hasta un período determinado.
            </p>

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
        </div>
    );
}
