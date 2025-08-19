"use client";

import React, { useState, useCallback } from "react";
import { useForm } from "react-hook-form";
import * as z from "zod";
import { collection, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import Loader from "@/components/loader";
import { ScrollArea } from "@/components/ui/scroll-area";
import type { Proveedor } from "@/components/proveedor-form-dialog";
import type { Cliente } from "@/components/cliente-form-dialog";

type BalanceData = {
    id: string;
    cuit: string;
    nombre: string;
    saldo: number;
}

const formSchema = z.object({
  tipo: z.enum(["compras", "ventas"], {
    required_error: "Debes seleccionar un tipo de informe.",
  }),
});

type FormData = z.infer<typeof formSchema>;

export default function SaldosCuentaCorrientePage() {
    const { toast } = useToast();
    const [reportData, setReportData] = useState<BalanceData[]>([]);
    const [loading, setLoading] = useState(false);
    const [showReport, setShowReport] = useState(false);

    const form = useForm<FormData>({
        defaultValues: {
            tipo: "compras",
        },
    });

    const onSubmit = useCallback(async (data: FormData) => {
        setLoading(true);
        setShowReport(true);
        setReportData([]);
        
        try {
            if (data.tipo === 'compras') {
                const provSnap = await getDocs(collection(db, "proveedores"));
                const proveedores = provSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Proveedor));
                
                const compSnap = await getDocs(collection(db, "ComprobanteCompra"));
                const pagosSnap = await getDocs(collection(db, "ReciboPago"));

                const debitosPorProveedor = new Map<string, number>();
                compSnap.forEach(doc => {
                    const data = doc.data();
                    debitosPorProveedor.set(data.proveedorId, (debitosPorProveedor.get(data.proveedorId) || 0) + data.totalComprobante);
                });

                const creditosPorProveedor = new Map<string, number>();
                pagosSnap.forEach(doc => {
                    const data = doc.data();
                    creditosPorProveedor.set(data.proveedorId, (creditosPorProveedor.get(data.proveedorId) || 0) + data.total);
                });

                const balances = proveedores.map(p => ({
                    id: p.id!,
                    cuit: p.cuit,
                    nombre: p.nombre,
                    saldo: (debitosPorProveedor.get(p.id!) || 0) - (creditosPorProveedor.get(p.id!) || 0)
                }))
                .filter(item => item.saldo !== 0)
                .sort((a,b) => a.nombre.localeCompare(b.nombre));

                setReportData(balances);
            } else { // Ventas
                const cliSnap = await getDocs(collection(db, "clientes"));
                const clientes = cliSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Cliente));

                const compSnap = await getDocs(collection(db, "ComprobanteVenta"));
                const cobrosSnap = await getDocs(collection(db, "ReciboCobranza"));
                
                const debitosPorCliente = new Map<string, number>();
                compSnap.forEach(doc => {
                    const data = doc.data();
                    debitosPorCliente.set(data.clienteId, (debitosPorCliente.get(data.clienteId) || 0) + data.totalComprobante);
                });

                const creditosPorCliente = new Map<string, number>();
                cobrosSnap.forEach(doc => {
                    const data = doc.data();
                    creditosPorCliente.set(data.clienteId, (creditosPorCliente.get(data.clienteId) || 0) + data.total);
                });
                
                const balances = clientes.map(c => ({
                    id: c.id!,
                    cuit: c.cuit,
                    nombre: c.nombre,
                    saldo: (debitosPorCliente.get(c.id!) || 0) - (creditosPorCliente.get(c.id!) || 0)
                }))
                .filter(item => item.saldo !== 0)
                .sort((a,b) => a.nombre.localeCompare(b.nombre));

                setReportData(balances);
            }
        } catch (error) {
            console.error("Error fetching balance data: ", error);
            toast({ title: "Error", description: "No se pudo generar el informe de saldos.", variant: "destructive" });
        } finally {
            setLoading(false);
        }
    }, [toast]);
    
    const formatCurrency = (value: number) => {
        return value.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' });
    }
    
    const totalSaldo = reportData.reduce((sum, item) => sum + item.saldo, 0);

  return (
    <div className="flex flex-1 flex-col gap-4">
      <h1 className="text-3xl font-bold tracking-tight">Saldos de Cuenta Corriente</h1>
      
      <Card>
        <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)}>
                <CardHeader>
                    <CardTitle>Generar Informe</CardTitle>
                </CardHeader>
                <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-6 items-end">
                    <FormField
                        control={form.control}
                        name="tipo"
                        render={({ field }) => (
                            <FormItem className="space-y-3">
                            <FormLabel>Tipo de Saldo</FormLabel>
                            <FormControl>
                                <RadioGroup
                                onValueChange={field.onChange}
                                defaultValue={field.value}
                                className="flex space-x-4"
                                >
                                <FormItem className="flex items-center space-x-2 space-y-0">
                                    <FormControl>
                                    <RadioGroupItem value="compras" />
                                    </FormControl>
                                    <FormLabel className="font-normal">Proveedores (Compras)</FormLabel>
                                </FormItem>
                                <FormItem className="flex items-center space-x-2 space-y-0">
                                    <FormControl>
                                    <RadioGroupItem value="ventas" />
                                    </FormControl>
                                    <FormLabel className="font-normal">Clientes (Ventas)</FormLabel>
                                </FormItem>
                                </RadioGroup>
                            </FormControl>
                            <FormMessage />
                            </FormItem>
                        )}
                    />
                </CardContent>
                <CardFooter>
                    <Button type="submit" loading={loading}>Generar Informe</Button>
                </CardFooter>
            </form>
        </Form>
      </Card>
      
      {showReport && (
        <Card>
            <CardHeader>
                <CardTitle>
                    Saldos de {form.watch('tipo') === 'compras' ? 'Proveedores' : 'Clientes'}
                </CardTitle>
            </CardHeader>
            <CardContent>
                {loading ? <Loader /> : (
                <ScrollArea className="h-[500px] w-full">
                    <Table>
                        <TableHeader className="sticky top-0 bg-background">
                            <TableRow>
                                <TableHead>CUIT</TableHead>
                                <TableHead>Nombre / Razón Social</TableHead>
                                <TableHead className="text-right">Saldo</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {reportData.length > 0 ? reportData.map((item) => (
                                <TableRow key={item.id}>
                                    <TableCell>{item.cuit}</TableCell>
                                    <TableCell>{item.nombre}</TableCell>
                                    <TableCell className="text-right font-mono font-bold">{formatCurrency(item.saldo)}</TableCell>
                                </TableRow>
                            )) : (
                                <TableRow>
                                    <TableCell colSpan={3} className="h-24 text-center">
                                        No se encontraron datos para el informe.
                                    </TableCell>
                                </TableRow>
                            )}
                        </TableBody>
                    </Table>
                </ScrollArea>
                )}
            </CardContent>
             <CardFooter className="flex justify-end font-bold text-lg pt-6">
                Total General: {formatCurrency(totalSaldo)}
            </CardFooter>
        </Card>
      )}

    </div>
  );
}
