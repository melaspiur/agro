
"use client";

import React, { useState, useEffect, useCallback } from "react";
import { collection, getDocs, query, where, Timestamp, doc, deleteDoc, updateDoc } from "firebase/firestore";
import { getFirebaseInstances } from "@/lib/firebase";
import { useCompany } from "@/context/company-context";
import { format } from "date-fns";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Combobox } from "@/components/ui/combobox";
import { MoreHorizontal, ServerCrash } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import Loader from "@/components/loader";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";

import type { OrdenProduccion } from "@/components/orden-produccion-form-dialog";
import { MovimientoCostoOP, MovimientoCostoOPFormDialog } from "@/components/movimiento-costo-op-form-dialog";

export default function ModificarAsignacionPage() {
    const { toast } = useToast();
    const { company } = useCompany();
    const [loading, setLoading] = useState(true);
    const [ordenes, setOrdenes] = useState<OrdenProduccion[]>([]);
    const [selectedOP, setSelectedOP] = useState<OrdenProduccion | null>(null);
    const [movimientos, setMovimientos] = useState<MovimientoCostoOP[]>([]);
    const [loadingMovimientos, setLoadingMovimientos] = useState(false);
    
    const [isDialogOpen, setIsDialogOpen] = useState(false);
    const [isAlertDialogOpen, setIsAlertDialogOpen] = useState(false);
    const [selectedMovimiento, setSelectedMovimiento] = useState<MovimientoCostoOP | null>(null);
    const [movimientoToDelete, setMovimientoToDelete] = useState<MovimientoCostoOP | null>(null);

    const fetchOPs = useCallback(async () => {
        if (!company) return;
        const { db } = getFirebaseInstances(company);
        try {
            const q = query(collection(db, "ordenesProduccion"), where("estado", "==", "En Curso"));
            const querySnapshot = await getDocs(q);
            setOrdenes(querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as OrdenProduccion)).sort((a,b)=>a.numero - b.numero));
        } catch (error) {
            toast({ title: "Error", description: "No se pudieron cargar las órdenes de producción.", variant: "destructive" });
        } finally {
            setLoading(false);
        }
    }, [company, toast]);
    
    useEffect(() => {
        fetchOPs();
    }, [fetchOPs]);

    const handleOPSelect = useCallback(async (opId: string) => {
        if (!company) return;
        const { db } = getFirebaseInstances(company);

        const op = ordenes.find(o => o.id === opId);
        setSelectedOP(op || null);
        if (!op) {
            setMovimientos([]);
            return;
        }
        setLoadingMovimientos(true);
        try {
            const q = query(collection(db, "MovimientoCostoOP"), where("ordenProduccionId", "==", op.id));
            const snap = await getDocs(q);
            const movs = snap.docs.map(d => ({ id: d.id, ...d.data() } as MovimientoCostoOP));
            setMovimientos(movs.sort((a, b) => a.fecha.toMillis() - b.fecha.toMillis()));
        } catch (error) {
            toast({ title: "Error", description: "No se pudieron cargar los movimientos de esta OP.", variant: "destructive" });
        } finally {
            setLoadingMovimientos(false);
        }
    }, [company, ordenes, toast]);

    const handleEdit = (movimiento: MovimientoCostoOP) => {
        setSelectedMovimiento(movimiento);
        setIsDialogOpen(true);
    };

    const openDeleteConfirm = (movimiento: MovimientoCostoOP) => {
        setMovimientoToDelete(movimiento);
        setIsAlertDialogOpen(true);
    };

    const handleDelete = async () => {
        if (movimientoToDelete && movimientoToDelete.id && company) {
            const { db } = getFirebaseInstances(company);
            try {
                await deleteDoc(doc(db, "MovimientoCostoOP", movimientoToDelete.id));
                toast({ title: "Éxito", description: "El movimiento ha sido eliminado." });
                if (selectedOP) {
                    handleOPSelect(selectedOP.id!);
                }
            } catch (error) {
                toast({ title: "Error", description: "No se pudo eliminar el movimiento.", variant: "destructive" });
            }
        }
        setIsAlertDialogOpen(false);
    };

    const handleSave = async (data: Omit<MovimientoCostoOP, 'id'>) => {
        if (!selectedMovimiento || !selectedMovimiento.id || !company) return;
        const { db } = getFirebaseInstances(company);
        try {
            const movRef = doc(db, "MovimientoCostoOP", selectedMovimiento.id);
            await updateDoc(movRef, { ...data });
            toast({ title: "Éxito", description: "El movimiento ha sido actualizado." });
             if (selectedOP) {
                handleOPSelect(selectedOP.id!);
            }
        } catch (error) {
            toast({ title: "Error", description: "No se pudo guardar el movimiento.", variant: "destructive" });
        } finally {
            setIsDialogOpen(false);
        }
    };

    return (
        <div className="flex flex-1 flex-col gap-4">
            <h1 className="text-3xl font-bold tracking-tight">Modificar Asignaciones de Costos</h1>
             <Card>
                <CardHeader>
                    <CardTitle>Seleccionar Orden de Producción</CardTitle>
                </CardHeader>
                <CardContent>
                     <Combobox
                        options={ordenes.map(op => ({ value: op.id!, label: `${op.numero} - ${op.descripcion}` }))}
                        value={selectedOP?.id}
                        onChange={(id) => handleOPSelect(id)}
                        placeholder="Buscar orden de producción..."
                        notfoundtext="No se encontró la OP."
                        disabled={loading}
                    />
                </CardContent>
              </Card>
               {selectedOP && (
                  <Card>
                      <CardHeader>
                        <CardTitle>Movimientos de la OP N° {selectedOP.numero}</CardTitle>
                      </CardHeader>
                      <CardContent>
                          <div className="rounded-lg border shadow-sm">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Fecha</TableHead>
                                        <TableHead>Concepto</TableHead>
                                        <TableHead>Artículo</TableHead>
                                        <TableHead className="text-right">Cantidad</TableHead>
                                        <TableHead className="text-right">Costo Total</TableHead>
                                        <TableHead><span className="sr-only">Acciones</span></TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {loadingMovimientos ? (
                                        <TableRow><TableCell colSpan={6}><Loader /></TableCell></TableRow>
                                    ) : movimientos.length > 0 ? (
                                        movimientos.map(mov => (
                                            <TableRow key={mov.id}>
                                                <TableCell>{format(mov.fecha.toDate(), 'dd/MM/yyyy')}</TableCell>
                                                <TableCell>{mov.concepto}</TableCell>
                                                <TableCell>{mov.articuloNombre}</TableCell>
                                                <TableCell className="text-right">{(mov.cantidad ?? 0).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</TableCell>
                                                <TableCell className="text-right font-medium">{((mov.cantidad || 0) * (mov.costoUnitario || 0)).toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</TableCell>
                                                <TableCell>
                                                     <DropdownMenu>
                                                        <DropdownMenuTrigger asChild>
                                                            <Button variant="ghost" className="h-8 w-8 p-0"><MoreHorizontal className="h-4 w-4" /></Button>
                                                        </DropdownMenuTrigger>
                                                        <DropdownMenuContent align="end">
                                                            <DropdownMenuItem onClick={() => handleEdit(mov)}>Editar</DropdownMenuItem>
                                                            <DropdownMenuItem onClick={() => openDeleteConfirm(mov)} className="text-destructive focus:text-destructive">Eliminar</DropdownMenuItem>
                                                        </DropdownMenuContent>
                                                    </DropdownMenu>
                                                </TableCell>
                                            </TableRow>
                                        ))
                                    ) : (
                                        <TableRow>
                                            <TableCell colSpan={6} className="h-48 text-center">
                                                 <div className="flex flex-col items-center gap-4">
                                                    <ServerCrash className="w-16 h-16 text-muted-foreground" />
                                                    <h3 className="text-lg font-semibold">No se encontraron movimientos</h3>
                                                    <p className="text-muted-foreground">No hay asignaciones para esta OP.</p>
                                                </div>
                                            </TableCell>
                                        </TableRow>
                                    )}
                                </TableBody>
                            </Table>
                          </div>
                      </CardContent>
                  </Card>
              )}
            <MovimientoCostoOPFormDialog 
                open={isDialogOpen}
                onOpenChange={setIsDialogOpen}
                onSave={handleSave}
                movimiento={selectedMovimiento}
            />
            <AlertDialog open={isAlertDialogOpen} onOpenChange={setIsAlertDialogOpen}>
                <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>¿Estás seguro?</AlertDialogTitle>
                    <AlertDialogDescription>
                    Esta acción no se puede deshacer. Se eliminará permanentemente la asignación de costo.
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <AlertDialogCancel>Cancelar</AlertDialogCancel>
                    <AlertDialogAction onClick={handleDelete} className="bg-destructive hover:bg-destructive/90">
                    Sí, eliminar
                    </AlertDialogAction>
                </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    )
}
