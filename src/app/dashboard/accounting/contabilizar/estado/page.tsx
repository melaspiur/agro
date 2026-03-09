
"use client";

import React, { useState, useEffect, useCallback } from "react";
import { collection, getDocs, query, where } from "firebase/firestore";
import { useCompany } from "@/context/company-context";
import { getDbInstance } from "@/lib/firebase";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import Loader from "@/components/loader";
import { Activity, Database } from "lucide-react";
import { parse } from "date-fns";

type EstadoContabilizacion = {
    seccion: string;
    ultimoPeriodoContabilizado: string;
    primerPeriodoExistente: string;
    ultimoPeriodoExistente: string;
};

const seccionesAmonitorear = [
    { id: "ComprobanteCompra", label: "Compras" },
    { id: "ComprobanteVenta", label: "Ventas" },
    { id: "ReciboPago", label: "Pagos" },
    { id: "ReciboCobranza", label: "Cobranzas" },
    { id: "ReciboTransaccion", label: "Transacciones" },
    { id: "MovimientoCostoOP", label: "Órdenes de Producción" },
];

export default function EstadoContabilizacionPage() {
    const { toast } = useToast();
    const { company } = useCompany();
    const [estados, setEstados] = useState<EstadoContabilizacion[]>([]);
    const [loading, setLoading] = useState(true);

    const fetchEstados = useCallback(async () => {
        if (!company) return;
        setLoading(true);

        try {
            const db = getDbInstance();
            const nuevosEstados: EstadoContabilizacion[] = [];

            for (const sec of seccionesAmonitorear) {
                const q = query(collection(db, sec.id));
                const snap = await getDocs(q);

                if (snap.empty) {
                    nuevosEstados.push({
                        seccion: sec.label,
                        ultimoPeriodoContabilizado: "N/A",
                        primerPeriodoExistente: "N/A",
                        ultimoPeriodoExistente: "N/A"
                    });
                    continue;
                }

                const periodos: string[] = [];
                const periodosContabilizados: string[] = [];

                snap.docs.forEach(doc => {
                    const data = doc.data();
                    const p = data.periodo || (data.fecha ? formatPeriodo(data.fecha) : null);
                    if (p) {
                        periodos.push(p);
                        if (data.contabilizado) {
                            periodosContabilizados.push(p);
                        }
                    }
                });

                if (periodos.length === 0) {
                    nuevosEstados.push({
                        seccion: sec.label,
                        ultimoPeriodoContabilizado: "N/A",
                        primerPeriodoExistente: "N/A",
                        ultimoPeriodoExistente: "N/A"
                    });
                    continue;
                }

                // Ordenar períodos cronológicamente
                const periodosOrdenados = periodos.sort((a, b) => {
                    const dateA = parse(a, "MM/yyyy", new Date());
                    const dateB = parse(b, "MM/yyyy", new Date());
                    return dateA.getTime() - dateB.getTime();
                });

                const periodosContabilizadosOrdenados = periodosContabilizados.sort((a, b) => {
                    const dateA = parse(a, "MM/yyyy", new Date());
                    const dateB = parse(b, "MM/yyyy", new Date());
                    return dateA.getTime() - dateB.getTime();
                });

                nuevosEstados.push({
                    seccion: sec.label,
                    ultimoPeriodoContabilizado: periodosContabilizadosOrdenados.length > 0 ? periodosContabilizadosOrdenados[periodosContabilizadosOrdenados.length - 1] : "Ninguno",
                    primerPeriodoExistente: periodosOrdenados[0],
                    ultimoPeriodoExistente: periodosOrdenados[periodosOrdenados.length - 1]
                });
            }
            
            setEstados(nuevosEstados);

        } catch (error) {
            console.error("Error fetching accounting status:", error);
            toast({ title: "Error", description: "No se pudo obtener el estado de la base de datos.", variant: "destructive" });
        } finally {
            setLoading(false);
        }
    }, [company, toast]);

    const formatPeriodo = (fecha: any) => {
        try {
            const date = fecha.toDate ? fecha.toDate() : new Date(fecha);
            const m = (date.getMonth() + 1).toString().padStart(2, '0');
            const y = date.getFullYear();
            return `${m}/${y}`;
        } catch {
            return null;
        }
    };

    useEffect(() => {
        if (company) {
            fetchEstados();
        }
    }, [company, fetchEstados]);

    return (
        <div className="flex flex-1 flex-col gap-4">
            <h1 className="text-3xl font-bold tracking-tight">Estado de la Base de Datos</h1>
            <p className="text-muted-foreground">
                Diagnóstico de cobertura de datos y estado de contabilización por sección.
            </p>

            <Card>
                <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                        <Database className="h-5 w-5" />
                        Cobertura de Comprobantes
                    </CardTitle>
                    <CardDescription>
                        Muestra el primer y último período con datos encontrados en cada colección, y el avance de la contabilización.
                    </CardDescription>
                </CardHeader>
                <CardContent>
                     <div className="rounded-lg border shadow-sm">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Sección</TableHead>
                                    <TableHead>Primer Período con Datos</TableHead>
                                    <TableHead>Último Período con Datos</TableHead>
                                    <TableHead>Último Contabilizado</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {loading ? (
                                    <TableRow><TableCell colSpan={4} className="h-24 text-center"><Loader /></TableCell></TableRow>
                                ) : estados.length > 0 ? (
                                    estados.map(estado => (
                                        <TableRow key={estado.seccion}>
                                            <TableCell className="font-medium">{estado.seccion}</TableCell>
                                            <TableCell className="font-mono text-blue-600">{estado.primerPeriodoExistente}</TableCell>
                                            <TableCell className="font-mono text-blue-600">{estado.ultimoPeriodoExistente}</TableCell>
                                            <TableCell className="font-mono text-green-600 font-bold">{estado.ultimoPeriodoContabilizado}</TableCell>
                                        </TableRow>
                                    ))
                                ) : (
                                    <TableRow><TableCell colSpan={4} className="h-24 text-center">No se encontraron movimientos.</TableCell></TableRow>
                                )}
                            </TableBody>
                        </Table>
                     </div>
                </CardContent>
            </Card>
        </div>
    );
}
