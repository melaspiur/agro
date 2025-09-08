
"use client";

import React, { useState, useEffect, useCallback } from "react";
import { collection, getDocs, query, where, Timestamp } from "firebase/firestore";
import { useCompany } from "@/context/company-context";
import { getFirebaseInstances } from "@/lib/firebase";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/hooks/use-toast";
import Loader from "./loader";
import { format } from "date-fns";
import type { MedioFinanciero } from "./medio-financiero-form-dialog";

export type ChequeTercero = {
  id: string;
  importe: number;
  numeroCheque: string;
  banco: string;
  fechaVto: Date | Timestamp;
};

interface ChequeTercerosDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelectCheques: (cheques: ChequeTercero[]) => void;
  montoMaximo: number;
}

export function ChequeTercerosDialog({ open, onOpenChange, onSelectCheques, montoMaximo }: ChequeTercerosDialogProps) {
  const { toast } = useToast();
  const { company } = useCompany();
  const [cheques, setCheques] = useState<ChequeTercero[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedCheques, setSelectedCheques] = useState<Record<string, boolean>>({});
  
  const totalSeleccionado = cheques
    .filter(c => selectedCheques[c.id])
    .reduce((sum, c) => sum + c.importe, 0);


  const fetchCheques = useCallback(async () => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    setLoading(true);
    try {
      const mediosSnap = await getDocs(query(collection(db, "mediosFinancieros"), where("tipo", "==", "Cheque Terc.")));
      if (mediosSnap.empty) {
        toast({ title: "Configuración Requerida", description: "No se encontró un Medio Financiero de tipo 'Cheque Terc.'", variant: "destructive" });
        setCheques([]);
        return;
      }
      const medioChequeId = mediosSnap.docs[0].id;
      
      const q = query(
        collection(db, "DetalleFondo"),
        where("medioFinancieroId", "==", medioChequeId),
      );

      const chequesSnap = await getDocs(q);
      const chequesList = chequesSnap.docs
        .map(doc => ({ id: doc.id, ...doc.data() } as ChequeTercero & { aplicado: boolean, importe: number }))
        .filter(cheque => cheque.aplicado === false && cheque.importe > 0)
        .sort((a,b) => (a.fechaVto as Timestamp).toMillis() - (b.fechaVto as Timestamp).toMillis());
        
      setCheques(chequesList);

    } catch (error) {
      console.error("Error fetching third-party checks:", error);
      toast({ title: "Error", description: "No se pudieron cargar los cheques de terceros.", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [company, toast]);
  
  useEffect(() => {
    if (open) {
      fetchCheques();
      setSelectedCheques({});
    }
  }, [open, fetchCheques]);

  const handleSelect = (id: string, checked: boolean) => {
    const cheque = cheques.find(c => c.id === id);
    if (!cheque) return;

    if (checked && totalSeleccionado + cheque.importe > montoMaximo) {
        toast({ title: "Límite Excedido", description: "El monto del cheque seleccionado supera el total a pagar.", variant: "destructive"});
        return;
    }

    setSelectedCheques(prev => {
        const newSelected = {...prev};
        if(checked) {
            newSelected[id] = true;
        } else {
            delete newSelected[id];
        }
        return newSelected;
    });
  }

  const handleConfirm = () => {
    const chequesSeleccionados = cheques.filter(c => selectedCheques[c.id]);
    onSelectCheques(chequesSeleccionados);
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Seleccionar Cheques de Terceros en Cartera</DialogTitle>
          <DialogDescription>
            Tilde los cheques que desea utilizar para este pago.
          </DialogDescription>
        </DialogHeader>
        {loading ? <Loader /> : (
            <>
            <div className="max-h-[400px] overflow-y-auto">
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead className="w-[50px]"></TableHead>
                            <TableHead>Importe</TableHead>
                            <TableHead>Número</TableHead>
                            <TableHead>Banco</TableHead>
                            <TableHead>Vencimiento</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {cheques.length > 0 ? cheques.map(cheque => (
                            <TableRow key={cheque.id}>
                                <TableCell>
                                    <Checkbox
                                        checked={!!selectedCheques[cheque.id]}
                                        onCheckedChange={(checked) => handleSelect(cheque.id, !!checked)}
                                    />
                                </TableCell>
                                <TableCell className="font-mono font-bold">{cheque.importe.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</TableCell>
                                <TableCell>{cheque.numeroCheque}</TableCell>
                                <TableCell>{cheque.banco}</TableCell>
                                <TableCell>{cheque.fechaVto instanceof Timestamp ? format(cheque.fechaVto.toDate(), 'dd/MM/yyyy') : ''}</TableCell>
                            </TableRow>
                        )) : <TableRow><TableCell colSpan={5} className="h-24 text-center">No hay cheques de terceros disponibles.</TableCell></TableRow>}
                    </TableBody>
                </Table>
            </div>
            <div className="flex justify-between items-center pt-4 border-t">
                <div className="text-sm">
                    <p>Total a Pagar: <span className="font-bold">{montoMaximo.toLocaleString('es-AR', {style:'currency', currency:'ARS'})}</span></p>
                    <p>Total Seleccionado: <span className="font-bold">{totalSeleccionado.toLocaleString('es-AR', {style:'currency', currency:'ARS'})}</span></p>
                </div>
                <DialogFooter>
                    <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>
                    <Button onClick={handleConfirm} disabled={Object.keys(selectedCheques).length === 0}>Confirmar Selección</Button>
                </DialogFooter>
            </div>
            </>
        )}
      </DialogContent>
    </Dialog>
  );
}
