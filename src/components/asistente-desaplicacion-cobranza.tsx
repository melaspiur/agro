"use client";

import React, { useState, useEffect, useCallback } from "react";
import { collection, query, where, getDocs, doc, writeBatch, documentId, runTransaction } from "firebase/firestore";
import { useCompany } from "@/context/company-context";
import { getFirebaseInstances } from "@/lib/firebase";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import Loader from "@/components/loader";
import { format } from "date-fns";
import { fetchDocsInBatches } from "@/lib/utils";

type Aplicacion = {
    id: string;
    reciboId: string;
    facturaId: string;
    monto: number;
    fecha: any;
};

type AplicacionDisplay = Aplicacion & {
    reciboNumero: string;
    facturaNumero: string;
}

interface AsistenteDesaplicacionCobranzaProps {
  clienteId: string;
  onFinish: () => void;
}

export function AsistenteDesaplicacionCobranza({ clienteId, onFinish }: AsistenteDesaplicacionCobranzaProps) {
  const [aplicaciones, setAplicaciones] = useState<AplicacionDisplay[]>([]);
  const [loading, setLoading] = useState(true);
  const [isReverting, setIsReverting] = useState(false);
  const [selectedAplicacion, setSelectedAplicacion] = useState<AplicacionDisplay | null>(null);
  const [isAlertOpen, setIsAlertOpen] = useState(false);
  const { toast } = useToast();
  const { company } = useCompany();

  const fetchAplicaciones = useCallback(async () => {
    if (!company || !clienteId) return;
    const { db } = getFirebaseInstances(company);
    setLoading(true);
    try {
      const q = query(collection(db, "AplicacionCobranza"), where("clienteId", "==", clienteId));
      const snap = await getDocs(q);
      const aplicacionesList = snap.docs.map(d => ({ id: d.id, ...d.data() } as Aplicacion));

      const reciboIds = [...new Set(aplicacionesList.map(a => a.reciboId))];
      const facturaIds = [...new Set(aplicacionesList.map(a => a.facturaId))];

      const [recibosDocs, facturasDocs] = await Promise.all([
          reciboIds.length > 0 ? fetchDocsInBatches(reciboIds, "ReciboCobranza", documentId(), db) : [],
          facturaIds.length > 0 ? fetchDocsInBatches(facturaIds, "ComprobanteVenta", documentId(), db) : [],
      ]);
      
      const recibosMap = new Map(recibosDocs.map(d => [d.id, d.data()]));
      const facturasMap = new Map(facturasDocs.map(d => [d.id, d.data()]));
      
      const displayList = aplicacionesList.map(app => ({
          ...app,
          reciboNumero: String(recibosMap.get(app.reciboId)?.numero || 'N/A').padStart(8, '0'),
          facturaNumero: facturasMap.get(app.facturaId)?.numero || 'N/A'
      })).sort((a,b) => b.fecha.toMillis() - a.fecha.toMillis());

      setAplicaciones(displayList);

    } catch (error) {
      console.error("Error fetching applications: ", error);
      toast({ title: "Error", description: "No se pudieron cargar las aplicaciones existentes.", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [clienteId, company, toast]);

  useEffect(() => {
    fetchAplicaciones();
  }, [fetchAplicaciones]);

  const handleRevertClick = (aplicacion: AplicacionDisplay) => {
    setSelectedAplicacion(aplicacion);
    setIsAlertOpen(true);
  };
  
  const handleRevertConfirm = async () => {
      if (!selectedAplicacion || !company) return;
      const { db } = getFirebaseInstances(company);
      
      setIsReverting(true);
      try {
          await runTransaction(db, async (transaction) => {
            const aplicacionRef = doc(db, "AplicacionCobranza", selectedAplicacion.id);
            const reciboRef = doc(db, "ReciboCobranza", selectedAplicacion.reciboId);
            const facturaRef = doc(db, "ComprobanteVenta", selectedAplicacion.facturaId);
            
            const [reciboDoc, facturaDoc] = await Promise.all([
                transaction.get(reciboRef),
                transaction.get(facturaRef),
            ]);

            if (!reciboDoc.exists() || !facturaDoc.exists()) {
                throw "No se encontró el recibo o la factura original.";
            }
            
            const nuevoReciboAplicacion = (reciboDoc.data().Aplicacion || 0) - selectedAplicacion.monto;
            const nuevaFacturaAplicacion = (facturaDoc.data().Aplicacion || 0) - selectedAplicacion.monto;

            transaction.update(reciboRef, { Aplicacion: nuevoReciboAplicacion });
            transaction.update(facturaRef, { Aplicacion: nuevaFacturaAplicacion });
            transaction.delete(aplicacionRef);
          });
          
          toast({ title: "Éxito", description: "La aplicación ha sido revertida."});
          fetchAplicaciones();

      } catch (error) {
         console.error("Error reverting application: ", error);
         toast({ title: "Error", description: "No se pudo revertir la aplicación.", variant: "destructive" });
      } finally {
         setIsReverting(false);
         setIsAlertOpen(false);
         setSelectedAplicacion(null);
      }
  };


  if (loading) return <Loader />;

  return (
    <>
    <Card>
        <CardHeader>
            <CardTitle>Historial de Aplicaciones</CardTitle>
            <CardDescription>Haga clic en revertir para deshacer una aplicación.</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader><TableRow>
                <TableHead>Fecha</TableHead>
                <TableHead>Recibo</TableHead>
                <TableHead>Factura</TableHead>
                <TableHead className="text-right">Monto Aplicado</TableHead>
                <TableHead className="text-center">Acción</TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {aplicaciones.length > 0 ? aplicaciones.map(a => (
                <TableRow key={a.id}>
                  <TableCell>{format(a.fecha.toDate(), 'dd/MM/yyyy')}</TableCell>
                  <TableCell className="font-mono">C-{a.reciboNumero}</TableCell>
                  <TableCell className="font-mono">{a.facturaNumero}</TableCell>
                  <TableCell className="text-right font-mono">{a.monto.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</TableCell>
                  <TableCell className="text-center">
                    <Button variant="destructive" size="sm" onClick={() => handleRevertClick(a)}>
                      Revertir
                    </Button>
                  </TableCell>
                </TableRow>
              )) : <TableRow><TableCell colSpan={5} className="h-24 text-center">No hay aplicaciones para este cliente.</TableCell></TableRow>}
            </TableBody>
          </Table>
        </CardContent>
    </Card>
    <AlertDialog open={isAlertOpen} onOpenChange={setIsAlertOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Confirmar Reversión?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción deshará la aplicación de {selectedAplicacion?.monto.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })} del recibo {selectedAplicacion?.reciboNumero} a la factura {selectedAplicacion?.facturaNumero}. Los saldos pendientes serán restaurados.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleRevertConfirm} disabled={isReverting}>
              {isReverting ? "Revirtiendo..." : "Sí, revertir"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
