
"use client"

import React, { useState, useEffect, useCallback } from "react";
import { collection, query, where, getDocs, doc, writeBatch, Timestamp } from "firebase/firestore";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/hooks/use-toast";
import Loader from "@/components/loader";
import { format } from "date-fns";
import { CurrencyInput } from "./currency-input";
import { useCompany } from "@/context/company-context";
import { getFirebaseInstances } from "@/lib/firebase";

type ReciboPendiente = {
  id: string;
  numero: number;
  fecha: Timestamp;
  total: number;
  Aplicacion: number;
  descripcionGeneral: string;
};

type FacturaPendiente = {
  id: string;
  numero: string;
  fecha: Timestamp;
  totalComprobante: number;
  Aplicacion: number;
};

interface AsistenteAplicacionPagoProps {
  proveedorId: string;
  onFinish: () => void;
}

export function AsistenteAplicacionPago({ proveedorId, onFinish }: AsistenteAplicacionPagoProps) {
  const [recibos, setRecibos] = useState<ReciboPendiente[]>([]);
  const [facturas, setFacturas] = useState<FacturaPendiente[]>([]);
  const [loading, setLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const { toast } = useToast();
  const { company } = useCompany();

  const [selectedRecibos, setSelectedRecibos] = useState<Record<string, { monto: number }>>({});
  const [selectedFacturas, setSelectedFacturas] = useState<Record<string, boolean>>({});

  const fetchPendientes = useCallback(async () => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    setLoading(true);
    try {
      // Fetch pending receipts
      const recibosQuery = query(
        collection(db, "ReciboPago"),
        where("proveedorId", "==", proveedorId)
      );
      const recibosSnap = await getDocs(recibosQuery);
      const recibosList: ReciboPendiente[] = [];
      recibosSnap.forEach(doc => {
          const data = doc.data() as Omit<ReciboPendiente, 'id'>;
          if (data.total > data.Aplicacion) {
              recibosList.push({ id: doc.id, ...data });
          }
      });
      setRecibos(recibosList.sort((a,b) => a.fecha.toMillis() - b.fecha.toMillis()));

      // Fetch pending invoices
      const facturasQuery = query(
        collection(db, "ComprobanteCompra"),
        where("proveedorId", "==", proveedorId)
      );
      const facturasSnap = await getDocs(facturasQuery);
      const facturasList: FacturaPendiente[] = [];
       facturasSnap.forEach(doc => {
          const data = doc.data() as Omit<FacturaPendiente, 'id'>;
          if (data.totalComprobante > (data.Aplicacion || 0)) {
              facturasList.push({ id: doc.id, ...data });
          }
      });
      setFacturas(facturasList.sort((a,b) => a.fecha.toMillis() - b.fecha.toMillis()));

    } catch (error) {
      console.error("Error fetching pending documents: ", error);
      toast({ title: "Error", description: "No se pudieron cargar los documentos pendientes.", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [proveedorId, company, toast]);

  useEffect(() => {
    fetchPendientes();
  }, [fetchPendientes]);
  
  const handleReciboSelect = (id: string, checked: boolean) => {
    const recibo = recibos.find(r => r.id === id);
    if (!recibo) return;

    setSelectedRecibos(prev => {
        const newSelected = { ...prev };
        if (checked) {
            newSelected[id] = { monto: recibo.total - recibo.Aplicacion };
        } else {
            delete newSelected[id];
        }
        return newSelected;
    });
  }

  const handleReciboAmountChange = (id: string, newAmount: number) => {
      const recibo = recibos.find(r => r.id === id);
      if (!recibo) return;
      const maxAmount = recibo.total - recibo.Aplicacion;
      const finalAmount = Math.min(Math.max(0, newAmount), maxAmount);

      setSelectedRecibos(prev => ({
          ...prev,
          [id]: { ...prev[id], monto: finalAmount }
      }));
  }

  const handleFacturaSelect = (id: string, checked: boolean) => {
     setSelectedFacturas(prev => {
        const newSelected = { ...prev };
        if (checked) {
            newSelected[id] = true;
        } else {
            delete newSelected[id];
        }
        return newSelected;
    });
  }

  const totalAplicarRecibos = Object.values(selectedRecibos).reduce((sum, r) => sum + r.monto, 0);
  const totalPendienteFacturas = facturas
    .filter(f => selectedFacturas[f.id])
    .reduce((sum, f) => sum + (f.totalComprobante - (f.Aplicacion || 0)), 0);

  const totalAplicado = Math.min(totalAplicarRecibos, totalPendienteFacturas);

  const handleAplicar = async () => {
    if (totalAplicado === 0) {
        toast({ title: "Nada para aplicar", description: "El monto a aplicar es cero.", variant: "destructive" });
        return;
    }
    if (!company) return;
    const { db } = getFirebaseInstances(company);

    setIsSaving(true);
    const batch = writeBatch(db);
    let montoRestanteParaAplicar = totalAplicado;

    try {
        // Update receipts and invoices
        for (const reciboId in selectedRecibos) {
            const recibo = recibos.find(r => r.id === reciboId)!;
            const montoDesdeEsteRecibo = selectedRecibos[reciboId].monto;
            const reciboRef = doc(db, "ReciboPago", reciboId);
            batch.update(reciboRef, { Aplicacion: recibo.Aplicacion + montoDesdeEsteRecibo });
        }

        const facturasSeleccionadas = facturas.filter(f => selectedFacturas[f.id]);

        for (const factura of facturasSeleccionadas) {
            if (montoRestanteParaAplicar <= 0) break;
            
            const pendienteFactura = factura.totalComprobante - (factura.Aplicacion || 0);
            const montoAAplicarEnFactura = Math.min(montoRestanteParaAplicar, pendienteFactura);
            
            const facturaRef = doc(db, "ComprobanteCompra", factura.id);
            batch.update(facturaRef, { Aplicacion: (factura.Aplicacion || 0) + montoAAplicarEnFactura });
            
            // Create record in aplicacionesPago
            const aplicacionRef = doc(collection(db, "aplicacionesPago"));
            batch.set(aplicacionRef, {
                fecha: Timestamp.now(),
                // For simplicity, we just link the first receipt. A more complex scenario might need many-to-many linking.
                reciboId: Object.keys(selectedRecibos)[0],
                facturaId: factura.id,
                monto: montoAAplicarEnFactura,
                proveedorId: proveedorId,
            });

            montoRestanteParaAplicar -= montoAAplicarEnFactura;
        }

        await batch.commit();
        toast({ title: "Éxito", description: "La aplicación se ha realizado correctamente." });
        onFinish();

    } catch (error) {
        console.error("Error applying payment: ", error);
        toast({ title: "Error", description: "No se pudo realizar la aplicación.", variant: "destructive" });
    } finally {
        setIsSaving(false);
    }
  }


  if (loading) return <Loader />;

  return (
    <div className="flex flex-1 flex-col gap-4">
      
      <Card>
        <CardHeader><CardTitle>Recibos Pendientes de Aplicación</CardTitle></CardHeader>
        <CardContent>
          <Table>
            <TableHeader><TableRow>
                <TableHead className="w-[50px]">Aplicar</TableHead>
                <TableHead className="w-[150px]">Aplicado</TableHead>
                <TableHead>Pendiente</TableHead>
                <TableHead>Fecha</TableHead>
                <TableHead>Número</TableHead>
                <TableHead>Importe</TableHead>
                <TableHead>Descripción</TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {recibos.length > 0 ? recibos.map(r => (
                <TableRow key={r.id}>
                  <TableCell><Checkbox checked={!!selectedRecibos[r.id]} onCheckedChange={(checked) => handleReciboSelect(r.id, !!checked)} /></TableCell>
                  <TableCell><CurrencyInput value={selectedRecibos[r.id]?.monto || 0} onChange={(val) => handleReciboAmountChange(r.id, val)} disabled={!selectedRecibos[r.id]} /></TableCell>
                  <TableCell>{(r.total - r.Aplicacion).toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</TableCell>
                  <TableCell>{format(r.fecha.toDate(), 'dd/MM/yyyy')}</TableCell>
                  <TableCell>{String(r.numero).padStart(8, '0')}</TableCell>
                  <TableCell>{r.total.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</TableCell>
                  <TableCell>{r.descripcionGeneral}</TableCell>
                </TableRow>
              )) : <TableRow><TableCell colSpan={7} className="h-24 text-center">No hay recibos pendientes.</TableCell></TableRow>}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Facturas Pendientes de Aplicación</CardTitle></CardHeader>
        <CardContent>
          <Table>
            <TableHeader><TableRow>
                <TableHead className="w-[50px]">Aplicar</TableHead>
                <TableHead>Pendiente</TableHead>
                <TableHead>Aplicado</TableHead>
                <TableHead>Fecha</TableHead>
                <TableHead>Número</TableHead>
                <TableHead>Importe</TableHead>
            </TableRow></TableHeader>
            <TableBody>
                 {facturas.length > 0 ? facturas.map(f => (
                <TableRow key={f.id}>
                  <TableCell><Checkbox checked={!!selectedFacturas[f.id]} onCheckedChange={(checked) => handleFacturaSelect(f.id, !!checked)} /></TableCell>
                  <TableCell>{(f.totalComprobante - (f.Aplicacion || 0)).toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</TableCell>
                  <TableCell>{(f.Aplicacion || 0).toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</TableCell>
                  <TableCell>{format(f.fecha.toDate(), 'dd/MM/yyyy')}</TableCell>
                  <TableCell>{f.numero}</TableCell>
                  <TableCell>{f.totalComprobante.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</TableCell>
                </TableRow>
              )) : <TableRow><TableCell colSpan={6} className="h-24 text-center">No hay facturas pendientes.</TableCell></TableRow>}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      <Card>
        <CardFooter className="flex-col items-end gap-4 pt-6">
            <div className="text-lg font-semibold">
                Importe a Aplicar: {totalAplicado.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}
            </div>
            <div className="text-sm text-muted-foreground">
                Fecha de Aplicación: {format(new Date(), 'dd/MM/yyyy')}
            </div>
            <div className="flex gap-2">
                <Button variant="outline" onClick={onFinish}>Salir</Button>
                <Button onClick={handleAplicar} loading={isSaving}>Aplicar</Button>
            </div>
        </CardFooter>
      </Card>
    </div>
  )
}
