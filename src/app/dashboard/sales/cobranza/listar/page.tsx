
"use client";

import React, { useState, useEffect, useCallback } from "react";
import { collection, getDocs, query, where, Timestamp, doc, getDoc, documentId } from "firebase/firestore";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { format } from "date-fns";

import { useCompany } from "@/context/company-context";
import { getFirebaseInstances } from "@/lib/firebase";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PeriodoInput } from "@/components/periodo-input";
import Loader from "@/components/loader";
import { ReciboCobranzaDialog } from "@/components/recibo-cobranza-dialog";
import type { Cliente } from "@/components/cliente-form-dialog";
import { fetchDocsInBatches } from "@/lib/utils";

type ReciboCobranza = {
    id: string;
    numero: number;
    fecha: Timestamp;
    clienteId: string;
    clienteNombre?: string; 
    total: number;
};

const formSchema = z.object({
  periodo: z.string().regex(/^(0[1-9]|1[0-2])\/\d{4}$/, "El formato del período debe ser MM/AAAA"),
});

type FormData = z.infer<typeof formSchema>;

export default function ListarCobranzasPage() {
    const { toast } = useToast();
    const { company } = useCompany();
    const [loading, setLoading] = useState(false);
    const [recibos, setRecibos] = useState<ReciboCobranza[]>([]);
    const [showResults, setShowResults] = useState(false);
    const [selectedRecibo, setSelectedRecibo] = useState<ReciboCobranza | null>(null);
    const [isDialogOpen, setIsDialogOpen] = useState(false);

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
        setShowResults(true);
        setRecibos([]);
        try {
            const recibosSnap = await getDocs(query(collection(db, "ReciboCobranza")));
            
            const recibosFiltradosPorPeriodo = recibosSnap.docs.filter(doc => {
                const fechaRecibo = (doc.data().fecha as Timestamp).toDate();
                return format(fechaRecibo, 'MM/yyyy') === data.periodo;
            });

            if (recibosFiltradosPorPeriodo.length === 0) {
                toast({ title: "Sin Resultados", description: `No se encontraron cobranzas para el período ${data.periodo}.` });
                setLoading(false);
                return;
            }
            
            const recibosData = recibosFiltradosPorPeriodo.map(doc => ({ id: doc.id, ...doc.data() } as ReciboCobranza));
            
            const clienteIds = [...new Set(recibosData.map(r => r.clienteId))];
            const clientesDocs = await fetchDocsInBatches(clienteIds, "clientes", documentId(), db);
            const clientesMap = new Map(clientesDocs.map(doc => [doc.id, (doc.data() as Cliente).nombre]));

            const recibosConNombre = recibosData.map(recibo => ({
                ...recibo,
                clienteNombre: clientesMap.get(recibo.clienteId) || 'Desconocido',
            })).sort((a, b) => a.numero - b.numero);

            setRecibos(recibosConNombre);

        } catch (error) {
            console.error("Error fetching payments:", error);
            toast({ title: "Error", description: "No se pudieron cargar las cobranzas.", variant: "destructive" });
        } finally {
            setLoading(false);
        }
    };
    
    const handleRowDoubleClick = (recibo: ReciboCobranza) => {
        setSelectedRecibo(recibo);
        setIsDialogOpen(true);
    };

    return (
        <>
        <div className="flex flex-1 flex-col gap-4">
            <h1 className="text-3xl font-bold tracking-tight">Listado de Recibos de Cobranza</h1>
            <Card>
                <Form {...form}>
                    <form onSubmit={form.handleSubmit(onSubmit)}>
                        <CardHeader><CardTitle>Filtrar por Período</CardTitle></CardHeader>
                        <CardContent>
                             <FormField
                                control={form.control}
                                name="periodo"
                                render={({ field }) => (
                                    <FormItem className="max-w-xs">
                                        <FormLabel>Período de Emisión</FormLabel>
                                        <FormControl>
                                            <PeriodoInput value={field.value} onChange={field.onChange} />
                                        </FormControl>
                                        <FormMessage />
                                    </FormItem>
                                )}
                            />
                        </CardContent>
                        <CardFooter>
                            <Button type="submit" loading={loading}>Buscar Recibos</Button>
                        </CardFooter>
                    </form>
                </Form>
            </Card>

            {showResults && (
                 <Card>
                    <CardHeader><CardTitle>Resultados de la Búsqueda</CardTitle></CardHeader>
                    <CardContent>
                        <div className="rounded-lg border shadow-sm">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Fecha</TableHead>
                                        <TableHead>Número</TableHead>
                                        <TableHead>Cliente</TableHead>
                                        <TableHead className="text-right">Total</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {loading ? (
                                        <TableRow><TableCell colSpan={4}><Loader/></TableCell></TableRow>
                                    ) : recibos.length > 0 ? (
                                        recibos.map(recibo => (
                                            <TableRow key={recibo.id} onDoubleClick={() => handleRowDoubleClick(recibo)} className="cursor-pointer">
                                                <TableCell>{format(recibo.fecha.toDate(), 'dd/MM/yyyy')}</TableCell>
                                                <TableCell className="font-mono">{String(recibo.numero).padStart(8, '0')}</TableCell>
                                                <TableCell>{recibo.clienteNombre}</TableCell>
                                                <TableCell className="text-right font-mono font-bold">{recibo.total.toLocaleString('es-AR', {style: 'currency', currency: 'ARS'})}</TableCell>
                                            </TableRow>
                                        ))
                                    ) : (
                                        <TableRow><TableCell colSpan={4} className="h-24 text-center">No se encontraron recibos para este período.</TableCell></TableRow>
                                    )}
                                </TableBody>
                            </Table>
                        </div>
                    </CardContent>
                 </Card>
            )}
        </div>
         {selectedRecibo && (
             <ReciboCobranzaDialog
                open={isDialogOpen}
                onOpenChange={setIsDialogOpen}
                recibo={selectedRecibo}
             />
         )}
        </>
    );
}
