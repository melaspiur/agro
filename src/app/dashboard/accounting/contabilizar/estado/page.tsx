"use client";

import React, { useState, useEffect, useCallback } from "react";
import { collection, getDocs, query, where, orderBy, limit } from "firebase/firestore";
import { useCompany } from "@/context/company-context";
import { getFirebaseInstances } from "@/lib/firebase";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import Loader from "@/components/loader";
import { Activity } from "lucide-react";

type EstadoContabilizacion = {
    seccion: string;
    ultimoPeriodo: string;
};

const tipoSeccionMap: Record<string, string> = {
    Venta: "Ventas",
    Compra: "Compras",
    Pagos: "Pagos",
    Cobranzas: "Cobranzas",
    Transacciones: "Transacciones",
    OP: "Órdenes de Producción",
};

export default function EstadoContabilizacionPage() {
    const { toast } = useToast();
    const { company } = useCompany();
    const [estados, setEstados] = useState<EstadoContabilizacion[]>([]);
    const [loading, setLoading] = useState(true);

    const fetchEstados = useCallback(async () => {
        if (!company) return;
        const { db } = getFirebaseInstances(company);
        setLoading(true);

        try {
            const q = query(
                collection(db, "ComprobanteContable"),
                where("tipo", "!=", "Manual")
            );
            const snap = await getDocs(q);

            const periodosPorSeccion: Record<string, string[]> = {};

            snap.docs.forEach(doc => {
                const data = doc.data();
                if (!periodosPorSeccion[data.tipo]) {
                    periodosPorSeccion[data.tipo] = [];
                }
                periodosPorSeccion[data.tipo].push(data.periodo);
            });

            const estadosList = Object.entries(periodosPorSeccion)
                .map(([tipo, periodos]) => {
                    const ultimoPeriodo = periodos.sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))[0];
                    return {
                        seccion: tipoSeccionMap[tipo] || tipo,
                        ultimoPeriodo: ultimoPeriodo,
                    };
                })
                .sort((a, b) => a.seccion.localeCompare(b.seccion));
            
            setEstados(estadosList);

        } catch (error) {
            console.error("Error fetching accounting status:", error);
            toast({ title: "Error", description: "No se pudo obtener el estado de contabilización.", variant: "destructive" });
        } finally {
            setLoading(false);
        }
    }, [company, toast]);

    useEffect(() => {
        if (company) {
            fetchEstados();
        }
    }, [company, fetchEstados]);

    return (
        <div className="flex flex-1 flex-col gap-4">
            <h1 className="text-3xl font-bold tracking-tight">Estado de Contabilización</h1>
            <p className="text-muted-foreground">
                Último período contabilizado para cada sección del sistema.
            </p>

            <Card>
                <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                        <Activity />
                        Últimos Períodos Procesados
                    </CardTitle>
                    <CardDescription>
                        Esta tabla muestra el mes y año más reciente para el cual se han generado asientos automáticos.
                    </CardDescription>
                </CardHeader>
                <CardContent>
                     <div className="rounded-lg border shadow-sm">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Sección</TableHead>
                                    <TableHead>Último Período Contabilizado</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {loading ? (
                                    <TableRow><TableCell colSpan={2} className="h-24 text-center"><Loader /></TableCell></TableRow>
                                ) : estados.length > 0 ? (
                                    estados.map(estado => (
                                        <TableRow key={estado.seccion}>
                                            <TableCell className="font-medium">{estado.seccion}</TableCell>
                                            <TableCell className="font-mono">{estado.ultimoPeriodo}</TableCell>
                                        </TableRow>
                                    ))
                                ) : (
                                    <TableRow><TableCell colSpan={2} className="h-24 text-center">No se han contabilizado movimientos automáticos aún.</TableCell></TableRow>
                                )}
                            </TableBody>
                        </Table>
                     </div>
                </CardContent>
            </Card>
        </div>
    );
}
