
"use client";

import React, { useState, useEffect, useCallback } from "react";
import { collection, getDocs, query, where, Timestamp, doc, runTransaction } from "firebase/firestore";
import { useCompany } from "@/context/company-context";
import { getFirebaseInstances } from "@/lib/firebase";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import Loader from "@/components/loader";
import { format } from "date-fns";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { MoreHorizontal, ServerCrash, Trash2 } from "lucide-react";
import type { Proveedor } from "@/components/proveedor-form-dialog";
import { Combobox } from "@/components/ui/combobox";


type ReciboPago = {
    id: string;
    numero: number;
    fecha: Timestamp;
    proveedorId: string;
    proveedorNombre?: string; 
    total: number;
    Aplicacion: number;
};

export default function EliminarPagosPage() {
    const { toast } = useToast();
    const { company } = useCompany();
    const [loading, setLoading] = useState(true);
    const [isDeleting, setIsDeleting] = useState(false);
    const [proveedores, setProveedores] = useState<Proveedor[]>([]);
    const [selectedProveedor, setSelectedProveedor] = useState<Proveedor | null>(null);
    const [recibos, setRecibos] = useState<ReciboPago[]>([]);
    const [reciboToDelete, setReciboToDelete] = useState<ReciboPago | null>(null);
    const [isAlertOpen, setIsAlertOpen] = useState(false);

    const fetchProveedores = useCallback(async () => {
        if (!company) return;
        const { db } = getFirebaseInstances(company);
        setLoading(true);
        try {
            const provSnap = await getDocs(collection(db, "proveedores"));
            setProveedores(provSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Proveedor)).sort((a,b) => a.nombre.localeCompare(b.nombre)));
        } catch (error) {
             toast({ title: "Error", description: "No se pudieron cargar los proveedores.", variant: "destructive" });
        } finally {
            setLoading(false);
        }
    }, [company, toast]);

    useEffect(() => {
        fetchProveedores();
    }, [fetchProveedores]);

    const handleProveedorSelect = useCallback(async (proveedorId: string) => {
        if (!company) return;
        const { db } = getFirebaseInstances(company);

        const prov = proveedores.find(p => p.id === proveedorId);
        setSelectedProveedor(prov || null);

        if (!prov) {
            setRecibos([]);
            return;
        }

        setLoading(true);
        try {
            const q = query(collection(db, "ReciboPago"), where("proveedorId", "==", prov.id));
            const snap = await getDocs(q);
            const recibosData = snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as ReciboPago))
                                         .sort((a, b) => b.fecha.toMillis() - a.fecha.toMillis());
            setRecibos(recibosData);
        } catch (error) {
            toast({ title: "Error", description: "No se pudieron cargar los recibos de pago.", variant: "destructive" });
        } finally {
            setLoading(false);
        }
    }, [company, proveedores, toast]);


    const handleDeleteClick = (recibo: ReciboPago) => {
        setReciboToDelete(recibo);
        setIsAlertOpen(true);
    };

    const handleDeleteRecibo = async () => {
        if (!reciboToDelete || !company) return;
        
        if (reciboToDelete.Aplicacion > 0) {
            toast({ title: "Error", description: "No se puede eliminar un recibo que tiene aplicaciones. Debe desaplicar primero.", variant: "destructive" });
            setIsAlertOpen(false);
            return;
        }

        const { db } = getFirebaseInstances(company);
        setIsDeleting(true);

        try {
            await runTransaction(db, async (transaction) => {
                const reciboRef = doc(db, "ReciboPago", reciboToDelete.id);
                
                // Get all related documents that need to be deleted
                const detallesQuery = query(collection(db, "DetallePago"), where("reciboId", "==", reciboToDelete.id));
                const retencionesQuery = query(collection(db, "RetencionPago"), where("pagoId", "==", reciboToDelete.id));
                const aplicacionesQuery = query(collection(db, "aplicacionesPago"), where("reciboId", "==", reciboToDelete.id));
                
                const [detallesSnap, retencionesSnap, aplicacionesSnap] = await Promise.all([
                    getDocs(detallesQuery),
                    getDocs(retencionesQuery),
                    getDocs(aplicacionesQuery),
                ]);

                // Queue deletions for all related documents
                detallesSnap.forEach(d => transaction.delete(d.ref));
                retencionesSnap.forEach(d => transaction.delete(d.ref));
                aplicacionesSnap.forEach(d => transaction.delete(d.ref));

                // Finally, delete the main receipt document
                transaction.delete(reciboRef);
            });

            toast({ title: "Eliminado", description: "El recibo de pago y todos sus registros asociados han sido eliminados." });
            setRecibos(prev => prev.filter(r => r.id !== reciboToDelete.id));

        } catch (error) {
            console.error("Error deleting document:", error);
            toast({ title: "Error", description: "No se pudo eliminar el recibo.", variant: "destructive"});
        } finally {
            setIsDeleting(false);
            setIsAlertOpen(false);
            setReciboToDelete(null);
        }
    };

    return (
        <>
        <div className="flex flex-1 flex-col gap-4">
            <h1 className="text-3xl font-bold tracking-tight">Listar y Eliminar Recibos de Pago</h1>
            <Card>
                <CardHeader>
                    <CardTitle>1. Seleccionar Proveedor</CardTitle>
                </CardHeader>
                <CardContent>
                    <Combobox
                        options={proveedores.map(p => ({ value: p.id!, label: `${p.cuit} - ${p.nombre}` }))}
                        value={selectedProveedor?.id || ''}
                        onChange={handleProveedorSelect}
                        placeholder="Buscar proveedor..."
                        notfoundtext="No se encontró el proveedor."
                        disabled={loading}
                    />
                </CardContent>
            </Card>

            {selectedProveedor && (
                 <Card>
                    <CardHeader><CardTitle>2. Seleccionar Recibo a Eliminar</CardTitle></CardHeader>
                    <CardContent>
                        <div className="rounded-lg border shadow-sm">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Fecha</TableHead>
                                        <TableHead>Número</TableHead>
                                        <TableHead>Total</TableHead>
                                        <TableHead>Aplicado</TableHead>
                                        <TableHead className="w-[50px]"><span className="sr-only">Acciones</span></TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {loading ? (
                                        <TableRow><TableCell colSpan={5}><Loader/></TableCell></TableRow>
                                    ) : recibos.length > 0 ? (
                                        recibos.map(recibo => (
                                            <TableRow key={recibo.id}>
                                                <TableCell>{format(recibo.fecha.toDate(), 'dd/MM/yyyy')}</TableCell>
                                                <TableCell className="font-mono">{String(recibo.numero).padStart(8, '0')}</TableCell>
                                                <TableCell className="font-mono">{recibo.total.toLocaleString('es-AR', {style: 'currency', currency: 'ARS'})}</TableCell>
                                                <TableCell className="font-mono">{recibo.Aplicacion.toLocaleString('es-AR', {style: 'currency', currency: 'ARS'})}</TableCell>
                                                <TableCell>
                                                    <DropdownMenu>
                                                        <DropdownMenuTrigger asChild>
                                                            <Button variant="ghost" className="h-8 w-8 p-0"><MoreHorizontal className="h-4 w-4" /></Button>
                                                        </DropdownMenuTrigger>
                                                        <DropdownMenuContent align="end">
                                                            <DropdownMenuItem onClick={() => handleDeleteClick(recibo)} className="text-destructive focus:text-destructive" disabled={recibo.Aplicacion > 0}>
                                                                <Trash2 className="mr-2 h-4 w-4" /> Eliminar
                                                            </DropdownMenuItem>
                                                        </DropdownMenuContent>
                                                    </DropdownMenu>
                                                </TableCell>
                                            </TableRow>
                                        ))
                                    ) : (
                                        <TableRow>
                                            <TableCell colSpan={5} className="h-48 text-center">
                                                <div className="flex flex-col items-center gap-4">
                                                    <ServerCrash className="w-16 h-16 text-muted-foreground" />
                                                    <h3 className="text-lg font-semibold">No se encontraron recibos</h3>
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
        </div>
        <AlertDialog open={isAlertOpen} onOpenChange={setIsAlertOpen}>
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>¿Confirmar Eliminación?</AlertDialogTitle>
                    <AlertDialogDescription>
                    Esta acción no se puede deshacer. Se eliminará permanentemente el recibo N° {String(reciboToDelete?.numero).padStart(8, '0')} y todos sus registros asociados.
                    Esta opción solo está disponible si el recibo no tiene pagos aplicados.
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <AlertDialogCancel>Cancelar</AlertDialogCancel>
                    <AlertDialogAction onClick={handleDeleteRecibo} className="bg-destructive hover:bg-destructive/90" loading={isDeleting}>
                    Eliminar
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
        </>
    );
}
