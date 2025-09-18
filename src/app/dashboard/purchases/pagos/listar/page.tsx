
"use client";

import React, { useState, useEffect, useCallback } from "react";
import { collection, getDocs, query, where, Timestamp, doc, getDoc, documentId, writeBatch, runTransaction } from "firebase/firestore";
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
import { ReciboPagoDialog } from "@/components/recibo-pago-dialog";
import type { Proveedor } from "@/components/proveedor-form-dialog";
import { fetchDocsInBatches } from "@/lib/utils";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { MoreHorizontal, Trash2 } from "lucide-react";


type ReciboPago = {
    id: string;
    numero: number;
    fecha: Timestamp;
    proveedorId: string;
    proveedorNombre?: string; 
    total: number;
    Aplicacion: number;
};

const formSchema = z.object({
  periodo: z.string().regex(/^(0[1-9]|1[0-2])\/\d{4}$/, "El formato debe ser MM/AAAA"),
});

type FormData = z.infer<typeof formSchema>;

export default function ListarPagosPage() {
    const { toast } = useToast();
    const { company } = useCompany();
    const [loading, setLoading] = useState(false);
    const [isDeleting, setIsDeleting] = useState(false);
    const [recibos, setRecibos] = useState<ReciboPago[]>([]);
    const [showResults, setShowResults] = useState(false);
    const [selectedRecibo, setSelectedRecibo] = useState<ReciboPago | null>(null);
    const [reciboToDelete, setReciboToDelete] = useState<ReciboPago | null>(null);
    const [isDialogOpen, setIsDialogOpen] = useState(false);
    const [isAlertOpen, setIsAlertOpen] = useState(false);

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
            const q = query(collection(db, "ReciboPago"));
            const snap = await getDocs(q);
            
            const recibosFiltradosPorPeriodo = snap.docs.filter(doc => {
                const fechaRecibo = (doc.data().fecha as Timestamp).toDate();
                return format(fechaRecibo, 'MM/yyyy') === data.periodo;
            });

            if (recibosFiltradosPorPeriodo.length === 0) {
                toast({ title: "Sin Resultados", description: `No se encontraron pagos para el período ${data.periodo}.` });
                setLoading(false);
                return;
            }
            
            const recibosData = recibosFiltradosPorPeriodo.map(doc => ({ id: doc.id, ...doc.data() } as ReciboPago));
            
            const proveedorIds = [...new Set(recibosData.map(r => r.proveedorId))];
            const proveedoresDocs = await fetchDocsInBatches(proveedorIds, "proveedores", documentId(), db);
            const proveedoresMap = new Map(proveedoresDocs.map(doc => [doc.id, (doc.data() as Proveedor).nombre]));

            const recibosConNombre = recibosData.map(recibo => ({
                ...recibo,
                proveedorNombre: proveedoresMap.get(recibo.proveedorId) || 'Desconocido',
            })).sort((a, b) => a.numero - b.numero);

            setRecibos(recibosConNombre);

        } catch (error) {
            console.error("Error fetching payments:", error);
            toast({ title: "Error", description: "No se pudieron cargar los pagos.", variant: "destructive" });
        } finally {
            setLoading(false);
        }
    };
    
    const handleRowDoubleClick = (recibo: ReciboPago) => {
        setSelectedRecibo(recibo);
        setIsDialogOpen(true);
    };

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

                const oldDetallesSnap = await getDocs(query(collection(db, "DetallePago"), where("reciboId", "==", reciboToDelete.id)));
                oldDetallesSnap.forEach(d => transaction.delete(d.ref));
                
                const oldRetencionesSnap = await getDocs(query(collection(db, "RetencionPago"), where("pagoId", "==", reciboToDelete.id)));
                oldRetencionesSnap.forEach(d => transaction.delete(d.ref));
                
                transaction.delete(reciboRef);
            });

            toast({ title: "Eliminado", description: "El recibo de pago ha sido eliminado." });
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
            <h1 className="text-3xl font-bold tracking-tight">Listado de Recibos de Pago</h1>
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
                                        <TableHead>Proveedor</TableHead>
                                        <TableHead className="text-right">Total</TableHead>
                                        <TableHead className="w-[50px]"><span className="sr-only">Acciones</span></TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {loading ? (
                                        <TableRow><TableCell colSpan={5}><Loader/></TableCell></TableRow>
                                    ) : recibos.length > 0 ? (
                                        recibos.map(recibo => (
                                            <TableRow key={recibo.id} onDoubleClick={() => handleRowDoubleClick(recibo)} className="cursor-pointer">
                                                <TableCell>{format(recibo.fecha.toDate(), 'dd/MM/yyyy')}</TableCell>
                                                <TableCell className="font-mono">{String(recibo.numero).padStart(8, '0')}</TableCell>
                                                <TableCell>{recibo.proveedorNombre}</TableCell>
                                                <TableCell className="text-right font-mono font-bold">{recibo.total.toLocaleString('es-AR', {style: 'currency', currency: 'ARS'})}</TableCell>
                                                <TableCell>
                                                    <DropdownMenu>
                                                        <DropdownMenuTrigger asChild>
                                                            <Button variant="ghost" className="h-8 w-8 p-0">
                                                                <span className="sr-only">Abrir menú</span>
                                                                <MoreHorizontal className="h-4 w-4" />
                                                            </Button>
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
                                        <TableRow><TableCell colSpan={5} className="h-24 text-center">No se encontraron recibos para este período.</TableCell></TableRow>
                                    )}
                                </TableBody>
                            </Table>
                        </div>
                    </CardContent>
                 </Card>
            )}
        </div>
         {selectedRecibo && (
             <ReciboPagoDialog
                open={isDialogOpen}
                onOpenChange={setIsDialogOpen}
                recibo={selectedRecibo}
             />
         )}
          <AlertDialog open={isAlertOpen} onOpenChange={setIsAlertOpen}>
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>¿Confirmar Eliminación?</AlertDialogTitle>
                    <AlertDialogDescription>
                    Esta acción no se puede deshacer. Se eliminará permanentemente el recibo N° {String(reciboToDelete?.numero).padStart(8, '0')}.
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

    