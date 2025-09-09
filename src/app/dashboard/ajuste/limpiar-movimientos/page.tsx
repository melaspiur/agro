
"use client";

import React, { useState, useEffect, useCallback } from "react";
import { collection, getDocs, writeBatch, doc, query, where, documentId } from "firebase/firestore";
import { getFirebaseInstances } from "@/lib/firebase";
import { useCompany } from "@/context/company-context";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import Loader from "@/components/loader";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AlertTriangle, ServerCrash, Trash2 } from "lucide-react";
import { format } from "date-fns";

type MovimientoHuerfano = {
    id: string;
    numero: string;
    fecha: Date;
    clienteNombre: string;
};

export default function LimpiarMovimientosPage() {
  const { toast } = useToast();
  const { company } = useCompany();
  const [loading, setLoading] = useState(true);
  const [isDeleting, setIsDeleting] = useState(false);
  const [movimientos, setMovimientos] = useState<MovimientoHuerfano[]>([]);

  const fetchMovimientosHuerfanos = useCallback(async () => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    setLoading(true);
    try {
        const qConsumos = query(collection(db, "ComprobanteVenta"), where("tipoComprobanteCodigo", "==", 99));
        const consumosSnap = await getDocs(qConsumos);
        
        if (consumosSnap.empty) {
            setMovimientos([]);
            setLoading(false);
            return;
        }

        const consumoIds = consumosSnap.docs.map(doc => doc.id);
        
        const qMovimientos = query(collection(db, "MovimientoCostoOP"), where("comprobanteId", "in", consumoIds));
        const movimientosSnap = await getDocs(qMovimientos);
        
        const idsDeConsumosVinculados = new Set(movimientosSnap.docs.map(doc => doc.data().comprobanteId));

        const huerfanos = consumosSnap.docs
            .filter(doc => !idsDeConsumosVinculados.has(doc.id))
            .map(doc => {
                const data = doc.data();
                return {
                    id: doc.id,
                    numero: data.numero,
                    fecha: (data.fecha as Timestamp).toDate(),
                    clienteNombre: data.clienteNombre,
                }
            });
        
        setMovimientos(huerfanos);
    } catch (error) {
        console.error("Error fetching orphan movements:", error);
        toast({ title: "Error", description: "No se pudieron buscar los movimientos huérfanos.", variant: "destructive" });
    } finally {
        setLoading(false);
    }
  }, [company, toast]);

  useEffect(() => {
    fetchMovimientosHuerfanos();
  }, [fetchMovimientosHuerfanos]);
  
  const handleDelete = async () => {
    if (!company || movimientos.length === 0) return;
    const { db } = getFirebaseInstances(company);
    setIsDeleting(true);
    try {
        const batch = writeBatch(db);
        movimientos.forEach(mov => {
            const docRef = doc(db, "ComprobanteVenta", mov.id);
            batch.delete(docRef);
        });
        await batch.commit();
        toast({ title: "Éxito", description: `${movimientos.length} movimiento(s) huérfano(s) eliminado(s).` });
        fetchMovimientosHuerfanos();
    } catch (error) {
        console.error("Error deleting orphan movements:", error);
        toast({ title: "Error", description: "No se pudo completar la limpieza.", variant: "destructive"});
    } finally {
        setIsDeleting(false);
    }
  }

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Limpiar Movimientos Huérfanos</h1>
          <p className="text-muted-foreground">
            Elimina registros de consumo de producción que no están vinculados a ninguna asignación de costo.
          </p>
        </div>
      </div>

       <Alert variant="destructive">
            <AlertTriangle className="h-4 w-4" />
            <AlertTitle>Acción Permanente</AlertTitle>
            <AlertDescription>
                Esta herramienta elimina permanentemente los comprobantes de la base de datos. Úsela con precaución.
            </AlertDescription>
        </Alert>

        <Card>
            <CardHeader>
                <CardTitle>Comprobantes de Consumo Huérfanos Encontrados</CardTitle>
                <CardDescription>
                    Estos comprobantes existen pero no tienen un movimiento de costo de OP asociado. Es seguro eliminarlos.
                </CardDescription>
            </CardHeader>
            <CardContent>
                <div className="rounded-lg border shadow-sm">
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Fecha</TableHead>
                                <TableHead>Número</TableHead>
                                <TableHead>Descripción (Nombre OP)</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {loading ? (
                                <TableRow><TableCell colSpan={3}><Loader/></TableCell></TableRow>
                            ) : movimientos.length > 0 ? (
                                movimientos.map(mov => (
                                    <TableRow key={mov.id}>
                                        <TableCell>{format(mov.fecha, 'dd/MM/yyyy')}</TableCell>
                                        <TableCell className="font-mono">{mov.numero}</TableCell>
                                        <TableCell>{mov.clienteNombre}</TableCell>
                                    </TableRow>
                                ))
                            ) : (
                                <TableRow>
                                    <TableCell colSpan={3} className="text-center h-48">
                                        <div className="flex flex-col items-center gap-4">
                                            <ServerCrash className="w-16 h-16 text-muted-foreground" />
                                            <h3 className="text-lg font-semibold">No se encontraron movimientos huérfanos</h3>
                                            <p className="text-muted-foreground">¡Todo parece estar en orden!</p>
                                        </div>
                                    </TableCell>
                                </TableRow>
                            )}
                        </TableBody>
                    </Table>
                </div>
            </CardContent>
            <CardFooter>
                <Button onClick={handleDelete} disabled={movimientos.length === 0 || isDeleting} loading={isDeleting} variant="destructive">
                    <Trash2 className="mr-2 h-4 w-4" />
                    Eliminar {movimientos.length} Movimiento(s) Huérfano(s)
                </Button>
            </CardFooter>
        </Card>
    </div>
  );
}
