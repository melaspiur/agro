"use client";

import React, { useState } from "react";
import { db } from "@/lib/firebase";
import { collection, getDocs, writeBatch, query } from "firebase/firestore";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
    AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { useToast } from "@/hooks/use-toast";
import { AlertCircle, Trash2 } from "lucide-react";
import { Progress } from "@/components/ui/progress";

const collectionsToDelete = [
  "ComprobanteCompra", "DetalleCompra", "AnexoCompra",
  "ComprobanteVenta", "DetalleVenta", "AnexoVenta",
  "ReciboPago", "DetallePago", "RetencionPago",
  "ReciboCobranza", "DetalleCobranza", "RetencionesCobranza",
  "AplicacionPago", "AplicacionCobranza"
];

export default function ReiniciarMovimientosPage() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);

  const deleteCollection = async (collectionName: string, batch: any) => {
    const q = query(collection(db, collectionName));
    const querySnapshot = await getDocs(q);
    querySnapshot.forEach((doc) => {
      batch.delete(doc.ref);
    });
  };

  const handleResetData = async () => {
    setLoading(true);
    setProgress(0);

    try {
      const batch = writeBatch(db);
      for (let i = 0; i < collectionsToDelete.length; i++) {
        const collectionName = collectionsToDelete[i];
        await deleteCollection(collectionName, batch);
        setProgress(((i + 1) / collectionsToDelete.length) * 100);
      }
      
      // Also reset receipt numbering
      // NOTE: This might not be desirable, so I'm commenting it out. User can reset manually if needed.
      // const configRef = doc(db, "configuracion", "numeracion");
      // batch.update(configRef, {
      //   ultimoReciboCompra: 0,
      //   ultimoReciboVenta: 0
      // });
      
      await batch.commit();
      
      toast({
        title: "Éxito",
        description: "Todos los datos de movimientos han sido eliminados.",
      });

    } catch (error: any) {
      console.error("Error resetting data:", error);
      toast({
        title: "Error al Reiniciar",
        description: `No se pudieron eliminar los datos. Error: ${error.message}`,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
      setProgress(100);
    }
  };

  return (
    <div className="flex flex-1 flex-col gap-4">
      <h1 className="text-3xl font-bold tracking-tight">Reiniciar Movimientos</h1>
      <p className="text-muted-foreground">
        Esta herramienta eliminará permanentemente todos los datos transaccionales del sistema.
      </p>

      <Card className="max-w-xl border-destructive">
        <CardHeader>
          <CardTitle>Zona de Peligro</CardTitle>
          <CardDescription>
            Esta acción es irreversible y borrará todos los comprobantes, pagos, cobranzas y aplicaciones.
            Las tablas maestras (proveedores, clientes, artículos, etc.) no serán afectadas.
          </CardDescription>
        </CardHeader>
        <CardContent>
            <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>¡Atención!</AlertTitle>
                <AlertDescription>
                    Está a punto de realizar una operación de borrado masivo. Asegúrese de haber realizado una copia de seguridad si es necesario.
                </AlertDescription>
            </Alert>
            {loading && (
                <div className="mt-4 space-y-2">
                    <p className="text-sm text-muted-foreground">Eliminando datos... Por favor, no cierre esta ventana.</p>
                    <Progress value={progress} />
                </div>
            )}
        </CardContent>
        <CardFooter>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="destructive" loading={loading}>
                <Trash2 className="mr-2 h-4 w-4" />
                Eliminar Todos los Movimientos
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>¿Está absolutamente seguro?</AlertDialogTitle>
                <AlertDialogDescription>
                  Esta acción no se puede deshacer. Se borrarán permanentemente todos los datos de movimientos. 
                  Esto incluye facturas, recibos, pagos, cobranzas y sus aplicaciones.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                <AlertDialogAction
                  onClick={handleResetData}
                  className="bg-destructive hover:bg-destructive/90"
                >
                  Sí, eliminar todo
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </CardFooter>
      </Card>
    </div>
  );
}
