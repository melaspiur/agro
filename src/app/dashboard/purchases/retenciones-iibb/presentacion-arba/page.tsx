
"use client";

import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { PeriodoInput } from "@/components/periodo-input";
import { format } from "date-fns";
import { useToast } from "@/hooks/use-toast";
import { useCompany } from "@/context/company-context";
import { getFirebaseInstances } from "@/lib/firebase";
import { collection, getDocs, query, where, Timestamp } from "firebase/firestore";
import { Download } from "lucide-react";

type RetencionPago = {
    pagoId: string;
    importe: number;
    retencionId: string;
};

type ReciboPago = {
    id: string;
    fecha: Timestamp;
    proveedorCuit: string; // Assuming ReciboPago has proveedorCuit
};

const formSchema = z.object({
  periodo: z.string().regex(/^(0[1-9]|1[0-2])\/\d{4}$/, "El formato del período debe ser MM/AAAA"),
});

type FormData = z.infer<typeof formSchema>;

const pad = (str: string, len: number, char = ' ', dir: 'left' | 'right' = 'right'): string => {
  if (dir === 'left') return str.padStart(len, char);
  return str.padEnd(len, char);
};

const downloadFile = (filename: string, content: string) => {
  const element = document.createElement('a');
  const file = new Blob([content], { type: 'text/plain;charset=utf-8' });
  element.href = URL.createObjectURL(file);
  element.download = filename;
  document.body.appendChild(element);
  element.click();
  document.body.removeChild(element);
};

export default function PresentacionArbaPage() {
    const { toast } = useToast();
    const { company } = useCompany();
    const [loading, setLoading] = useState(false);

    const form = useForm<FormData>({
        resolver: zodResolver(formSchema),
        defaultValues: {
            periodo: format(new Date(), "MM/yyyy"),
        },
    });

    const onSubmit = async (data: FormData) => {
        if (!company) return;
        const { db } = getFirebaseInstances(company);
        setLoading(true);

        try {
            const [periodoMes, periodoAno] = data.periodo.split('/');
            const startDate = new Date(parseInt(periodoAno), parseInt(periodoMes) - 1, 1);
            const endDate = new Date(parseInt(periodoAno), parseInt(periodoMes), 0, 23, 59, 59);

            const recibosQuery = query(
                collection(db, "ReciboPago"),
                where("fecha", ">=", Timestamp.fromDate(startDate)),
                where("fecha", "<=", Timestamp.fromDate(endDate))
            );
            const recibosSnap = await getDocs(recibosQuery);
            const recibosMap = new Map(recibosSnap.docs.map(doc => [doc.id, doc.data() as ReciboPago]));

            const retencionesQuery = query(
                collection(db, "RetencionPago"),
                where("retencionId", "==", "iibb")
            );
            const retencionesSnap = await getDocs(retencionesQuery);

            let txtContent = '';
            let count = 0;

            retencionesSnap.forEach(doc => {
                const retencion = doc.data() as RetencionPago;
                const recibo = recibosMap.get(retencion.pagoId);
                
                if (recibo) { // If the receipt is in the selected period
                    const fechaRetencion = format(recibo.fecha.toDate(), 'dd/MM/yyyy');
                    txtContent += '02'; // Tipo de Operación (Retención)
                    txtContent += pad(recibo.proveedorCuit, 11);
                    txtContent += 'O'; // Comprobante Origen (Otros)
                    txtContent += pad('', 1); // Letra (vacío)
                    txtContent += pad('', 4); // Emisión (vacío)
                    txtContent += pad('', 8); // Número (vacío)
                    txtContent += fechaRetencion;
                    txtContent += pad(String(retencion.importe.toFixed(2)).replace('.', ''), 10, '0', 'left');
                    txtContent += '\r\n';
                    count++;
                }
            });

            if (count === 0) {
                toast({ title: "Sin Resultados", description: "No se encontraron retenciones de IIBB para el período seleccionado."});
                return;
            }
            
            const cuitEmpresa = '30708090105'; // Hardcoded for now
            const filename = `Ret_IB_${cuitEmpresa}_${periodoMes}${periodoAno}.txt`;
            downloadFile(filename, txtContent);
            toast({ title: "Éxito", description: `Archivo de presentación generado para ${count} retenciones.`});

        } catch (error) {
            console.error("Error generating ARBA file:", error);
            toast({ title: "Error", description: "No se pudo generar el archivo de presentación.", variant: "destructive" });
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="flex flex-1 flex-col gap-4">
            <h1 className="text-3xl font-bold tracking-tight">Presentación ARBA IIBB</h1>
            <p className="text-muted-foreground">Genere el archivo de texto para la presentación mensual de retenciones de Ingresos Brutos.</p>

            <Card className="max-w-md">
                <Form {...form}>
                    <form onSubmit={form.handleSubmit(onSubmit)}>
                        <CardHeader><CardTitle>Generar Archivo</CardTitle></CardHeader>
                        <CardContent>
                             <FormField
                                control={form.control}
                                name="periodo"
                                render={({ field }) => (
                                    <FormItem>
                                    <FormLabel>Período</FormLabel>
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
                                <Download className="mr-2 h-4 w-4"/>
                                Generar y Descargar
                            </Button>
                        </CardFooter>
                    </form>
                </Form>
            </Card>
        </div>
    );
}

