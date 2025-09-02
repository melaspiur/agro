
"use client";

import React, { useState, useEffect, useCallback } from "react";
import { collection, getDocs, query, where, Timestamp } from "firebase/firestore";
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Combobox } from "@/components/ui/combobox";
import { useToast } from "@/hooks/use-toast";
import type { Proveedor } from "@/components/proveedor-form-dialog";
import Loader from "@/components/loader";
import { format } from "date-fns";
import { useCompany } from "@/context/company-context";
import { getFirebaseInstances } from "@/lib/firebase";

type ComprobanteCompra = {
  id: string;
  tipoComprobanteNombre: string;
  numero: string;
  fecha: Timestamp;
  totalComprobante: number;
};

type ReciboPago = {
  id: string;
  numero: number;
  fecha: Timestamp;
  total: number;
};

type Transaccion = {
  fecha: Date;
  tipo: string;
  numero: string;
  debito: number;
  credito: number;
  saldo: number;
};

export default function CuentaCorrienteProveedoresPage() {
  const [proveedores, setProveedores] = useState<Proveedor[]>([]);
  const [selectedProveedorId, setSelectedProveedorId] = useState<string | null>(null);
  const [transacciones, setTransacciones] = useState<Transaccion[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingTransactions, setLoadingTransactions] = useState(false);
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
    if(company) {
      fetchProveedores();
    }
  }, [company, fetchProveedores]);

  const handleProveedorSelect = useCallback(async (proveedorId: string) => {
    if (!proveedorId || !company) {
      setTransacciones([]);
      setSelectedProveedorId(null);
      return;
    }
    const { db } = getFirebaseInstances(company);
    
    setSelectedProveedorId(proveedorId);
    setLoadingTransactions(true);
    setTransacciones([]);

    try {
      // Fetch Comprobantes (debits)
      const comprobantesQuery = query(collection(db, "ComprobanteCompra"), where("proveedorId", "==", proveedorId));
      const comprobantesSnap = await getDocs(comprobantesQuery);
      const comprobantesList = comprobantesSnap.docs.map(doc => doc.data() as ComprobanteCompra);

      // Fetch Pagos (credits)
      const pagosQuery = query(collection(db, "ReciboPago"), where("proveedorId", "==", proveedorId));
      const pagosSnap = await getDocs(pagosQuery);
      const pagosList = pagosSnap.docs.map(doc => doc.data() as ReciboPago);

      // Combine and sort transactions
      const combined = [
        ...comprobantesList.map(c => ({
          fecha: c.fecha.toDate(),
          tipo: c.tipoComprobanteNombre,
          numero: c.numero,
          debito: c.totalComprobante,
          credito: 0,
        })),
        ...pagosList.map(p => ({
          fecha: p.fecha.toDate(),
          tipo: 'Recibo de Pago',
          numero: String(p.numero).padStart(8, '0'),
          debito: 0,
          credito: p.total,
        })),
      ].sort((a, b) => a.fecha.getTime() - b.fecha.getTime());

      // Calculate running balance
      let saldoAcumulado = 0;
      const transaccionesConSaldo = combined.map(t => {
        saldoAcumulado += t.debito - t.credito;
        return { ...t, saldo: saldoAcumulado };
      });
      
      setTransacciones(transaccionesConSaldo);

    } catch (error) {
      console.error("Error fetching transactions: ", error);
      toast({ title: "Error", description: "No se pudieron cargar las transacciones del proveedor.", variant: "destructive" });
    } finally {
      setLoadingTransactions(false);
    }
  }, [company, toast]);
  
  const saldoFinal = transacciones.length > 0 ? transacciones[transacciones.length - 1].saldo : 0;

  if (loading) return <Loader />;

  return (
    <div className="flex flex-1 flex-col gap-4">
      <h1 className="text-3xl font-bold tracking-tight">Cuenta Corriente de Proveedores</h1>
      
      <Card>
        <CardHeader>
          <CardTitle>Seleccionar Proveedor</CardTitle>
        </CardHeader>
        <CardContent>
          <Combobox
            options={proveedores.map(p => ({ value: p.id!, label: `${p.cuit} - ${p.nombre}` }))}
            value={selectedProveedorId || ''}
            onChange={(id) => handleProveedorSelect(id)}
            placeholder="Buscar proveedor..."
            notfoundtext="No se encontró el proveedor."
          />
        </CardContent>
      </Card>
      
      {selectedProveedorId && (
        <Card>
            <CardHeader>
                <CardTitle>Resumen de Cuenta</CardTitle>
            </CardHeader>
            <CardContent>
                 <div className="rounded-lg border shadow-sm">
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead className="w-[120px]">Fecha</TableHead>
                                <TableHead>Tipo de Comprobante</TableHead>
                                <TableHead>Número</TableHead>
                                <TableHead className="text-right">Débito</TableHead>
                                <TableHead className="text-right">Crédito</TableHead>
                                <TableHead className="text-right">Saldo</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {loadingTransactions ? (
                                <TableRow><TableCell colSpan={6}><Loader /></TableCell></TableRow>
                            ) : transacciones.length > 0 ? (
                                transacciones.map((t, index) => (
                                    <TableRow key={index}>
                                        <TableCell>{format(t.fecha, 'dd/MM/yyyy')}</TableCell>
                                        <TableCell>{t.tipo}</TableCell>
                                        <TableCell className="font-mono">{t.numero}</TableCell>
                                        <TableCell className="text-right font-mono">{t.debito > 0 ? t.debito.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' }) : ''}</TableCell>
                                        <TableCell className="text-right font-mono text-green-600">{t.credito > 0 ? t.credito.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' }) : ''}</TableCell>
                                        <TableCell className="text-right font-mono font-bold">{t.saldo.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</TableCell>
                                    </TableRow>
                                ))
                            ) : (
                                <TableRow><TableCell colSpan={6} className="h-24 text-center">No se encontraron transacciones para este proveedor.</TableCell></TableRow>
                            )}
                        </TableBody>
                    </Table>
                 </div>
            </CardContent>
            <CardFooter className="flex justify-end font-bold text-xl pt-6">
                Saldo Final: {saldoFinal.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}
            </CardFooter>
        </Card>
      )}
    </div>
  );
}
