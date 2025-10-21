
"use client";

import React, { useState, useCallback } from "react";
import { collection, getDocs, writeBatch, doc, updateDoc, deleteField, query } from "firebase/firestore";
import { getDbInstance } from "@/lib/firebase";
import { useCompany } from "@/context/company-context";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AlertTriangle, CheckCircle, DatabaseZap } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Progress } from "@/components/ui/progress";
import Loader from "@/components/loader";

const collectionsToUpdate = [
  "ComprobanteCompra",
  "ComprobanteVenta",
  "ReciboPago",
  "ReciboCobranza",
  "ReciboTransaccion",
  "MovimientoCostoOP",
];

export default function InicializarContabilizacionPage() {
  const { toast } = useToast();
  const { company } = useCompany();
  const [isProcessing, setIsProcessing] = useState(false);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [progress, setProgress] = useState(0);
  const [processedCollections, setProcessedCollections] = useState<string[]>([]);

  const handleInitialize = useCallback(async () => {
    if (!company) {
      toast({
        title: "Error",
        description: "No hay una empresa seleccionada.",
        variant: "destructive",
      });
      return;
    }
    const db = getDbInstance();

    setIsProcessing(true);
    setProgress(0);
    setProcessedCollections([]);
    setIsConfirmOpen(false);

    try {
      let totalDocsUpdated = 0;

      for (let i = 0; i < collectionsToUpdate.length; i++) {
        const collectionName = collectionsToUpdate[i];
        
        const q = query(collection(db, collectionName));
        const snapshot = await getDocs(q);
        
        if (!snapshot.empty) {
          const batch = writeBatch(db);
          snapshot.forEach((doc) => {
            const docRef = doc.ref;
            const dataToUpdate: any = {
              contabilizado: false,
              idComprobanteContable: null,
            };
            // Check if 'periodoContable' exists and add its deletion to the update object
            if (doc.data().periodoContable) {
                dataToUpdate.periodoContable = deleteField();
            }
            batch.update(docRef, dataToUpdate);
          });
          await batch.commit();
          totalDocsUpdated += snapshot.size;
        }
        
        setProcessedCollections(prev => [...prev, collectionName]);
        setProgress(((i + 1) / collectionsToUpdate.length) * 100);
      }
      
      toast({
        title: "Proceso Completado",
        description: `Se inicializaron ${totalDocsUpdated} documentos en ${collectionsToUpdate.length} colecciones.`,
      });

    } catch (error) {
      console.error("Error initializing accounting states:", error);
      toast({
        title: "Error en el Proceso",
        description: "No se pudo completar la inicialización. Revise la consola para más detalles.",
        variant: "destructive",
      });
    } finally {
      setIsProcessing(false);
    }
  }, [company, toast]);

  return (
    <>
      <div className="flex flex-1 flex-col gap-4">
        <h1 className="text-3xl font-bold tracking-tight">
          Inicializar Estados de Contabilización
        </h1>
        <p className="text-muted-foreground">
          Esta herramienta prepara la base de datos para el proceso de contabilización automática.
        </p>

        <Alert variant="destructive">
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle>Acción Crítica y Potencialmente Destructiva</AlertTitle>
          <AlertDescription>
            Este proceso **agregará y sobrescribirá** los campos `contabilizado` y `idComprobanteContable` y **eliminará** `periodoContable` en todos los documentos de transacciones. 
            Úselo solo una vez durante la configuración inicial o si está seguro de que necesita reiniciar estos estados.
          </AlertDescription>
        </Alert>

        <Card className="max-w-2xl">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
                <DatabaseZap />
                Proceso de Inicialización
            </CardTitle>
            <CardDescription>
                Haga clic en el botón para recorrer todas las transacciones y agregar los campos necesarios para la contabilización.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {isProcessing ? (
                <div>
                    <Progress value={progress} className="w-full" />
                    <ul className="mt-4 space-y-2 text-sm text-muted-foreground">
                        {collectionsToUpdate.map(col => (
                            <li key={col} className="flex items-center gap-2">
                               {processedCollections.includes(col) ? (
                                    <CheckCircle className="h-4 w-4 text-green-500" />
                               ) : (
                                    <Loader className="h-4 w-4" />
                               )}
                               <span>{col}</span>
                            </li>
                        ))}
                    </ul>
                </div>
            ) : (
                 <p>Las colecciones que se actualizarán son: {collectionsToUpdate.join(', ')}.</p>
            )}
          </CardContent>
          <CardFooter>
            <Button onClick={() => setIsConfirmOpen(true)} loading={isProcessing}>
                Inicializar Campos Contables
            </Button>
          </CardFooter>
        </Card>
      </div>
      <AlertDialog open={isConfirmOpen} onOpenChange={setIsConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Está absolutamente seguro?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción es irreversible y modificará un gran número de documentos en su base de datos.
              Se establecerá `contabilizado` en `false` y `idComprobanteContable` en `null` y se eliminará `periodoContable` para todas las transacciones.
              ¿Desea continuar?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleInitialize} className="bg-destructive hover:bg-destructive/90">
              Sí, entiendo y quiero inicializar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
