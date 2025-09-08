
"use client";

import React, { useState, useEffect, useCallback } from "react";
import { collection, getDocs, query, where, Timestamp } from "firebase/firestore";
import { useCompany } from "@/context/company-context";
import { getFirebaseInstances } from "@/lib/firebase";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Combobox } from "@/components/ui/combobox";
import { useToast } from "@/hooks/use-toast";
import type { Proveedor } from "@/components/proveedor-form-dialog";
import Loader from "@/components/loader";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { format } from "date-fns";
import { ServerCrash } from "lucide-react";

type ReciboPago = {
    id: string;
    numero: number;
    fecha: Timestamp;
    total: number;
    Aplicacion: number;
};

export default function ModificarPagoPage() {
  const [proveedores, setProveedores] = useState<Proveedor[]>([]);
  const [selectedProveedor, setSelectedProveedor] = useState<Proveedor | null>(null);
  const [recibos, setRecibos] = useState<ReciboPago[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingRecibos, setLoadingRecibos] = useState(false);
  const { toast } = useToast();
  const { company } = useCompany();

  const fetchProveedores = useCallback(async () => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    setLoading(true);
    try {
      const provSnap = await getDocs(collection(db, "proveedores"));
      setProveedores(provSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Proveedor)).sort((a, b) => a.nombre.localeCompare(b.nombre)));
    } catch (error) {
      console.error("Error fetching proveedores: ", error);
      toast({ title: "Error", description: "No se pudieron cargar los proveedores.", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [company, toast]);

  useEffect(() => {
    if (company) {
        fetchProveedores();
    }
  }, [company, fetchProveedores]);

  const handleProveedorSelect = useCallback(async (proveedorId: string) => {
    if (!proveedorId || !company) {
      setRecibos([]);
      setSelectedProveedor(null);
      return;
    }
    const { db } = getFirebaseInstances(company);
    
    const prov = proveedores.find(c => c.id === proveedorId);
    setSelectedProveedor(prov || null);
    setLoadingRecibos(true);

    try {
      const q = query(collection(db, "ReciboPago"), where("proveedorId", "==", proveedorId));
      const querySnapshot = await getDocs(q);
      const recibosList = querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as ReciboPago));
      setRecibos(recibosList.sort((a,b) => b.fecha.toMillis() - a.fecha.toMillis()));
    } catch (error) {
      console.error("Error fetching recibos: ", error);
      toast({ title: "Error", description: "No se pudieron cargar los recibos para este proveedor.", variant: "destructive" });
    } finally {
      setLoadingRecibos(false);
    }
  }, [company, proveedores, toast]);
  
  const handleDoubleClick = (recibo: ReciboPago) => {
    toast({
        title: "Función no implementada",
        description: `La edición del recibo N° ${String(recibo.numero).padStart(8, '0')} estará disponible próximamente.`,
    });
  }

  if (loading) return <Loader />;

  return (
    <div className="flex flex-1 flex-col gap-4">
      <h1 className="text-3xl font-bold tracking-tight">Modificar Recibo de Pago</h1>
      <Card>
        <CardHeader>
            <CardTitle>Seleccionar Proveedor</CardTitle>
        </CardHeader>
        <CardContent>
            <Combobox
                options={proveedores.map(p => ({ value: p.id!, label: `${p.cuit} - ${p.nombre}` }))}
                value={selectedProveedor?.id}
                onChange={(id) => handleProveedorSelect(id)}
                placeholder="Buscar proveedor..."
                notfoundtext="No se encontró el proveedor."
                disabled={loading}
            />
        </CardContent>
      </Card>

      {selectedProveedor && (
          <Card>
              <CardHeader>
                <CardTitle>Recibos de {selectedProveedor.nombre}</CardTitle>
              </CardHeader>
              <CardContent>
                  <div className="rounded-lg border shadow-sm">
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Fecha</TableHead>
                                <TableHead>Número</TableHead>
                                <TableHead className="text-right">Total</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {loadingRecibos ? (
                                <TableRow>
                                    <TableCell colSpan={3} className="h-24 text-center"><Loader /></TableCell>
                                </TableRow>
                            ) : recibos.length > 0 ? (
                                recibos.map(r => (
                                    <TableRow key={r.id} onDoubleClick={() => handleDoubleClick(r)} className="cursor-pointer">
                                        <TableCell>{format(r.fecha.toDate(), 'dd/MM/yyyy')}</TableCell>
                                        <TableCell className="font-mono">{String(r.numero).padStart(8, '0')}</TableCell>
                                        <TableCell className="text-right font-medium">${r.total.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</TableCell>
                                    </TableRow>
                                ))
                            ) : (
                                <TableRow>
                                    <TableCell colSpan={3} className="h-48 text-center">
                                        <div className="flex flex-col items-center gap-4">
                                            <ServerCrash className="w-16 h-16 text-muted-foreground" />
                                            <h3 className="text-lg font-semibold">No se encontraron recibos</h3>
                                            <p className="text-muted-foreground">No hay recibos de pago para este proveedor.</p>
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
  )
}
