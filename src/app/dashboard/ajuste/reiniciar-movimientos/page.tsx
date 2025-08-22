"use client";

import React from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { AlertCircle, Trash2 } from "lucide-react";
import { Separator } from "@/components/ui/separator";

const collectionsToDelete = [
  "ComprobanteCompra", "DetalleCompra", "AnexoCompra",
  "ComprobanteVenta", "DetalleVenta", "AnexoVenta",
  "ReciboPago", "DetallePago", "RetencionPago",
  "ReciboCobranza", "DetalleCobranza", "RetencionesCobranza",
  "AplicacionPago", "AplicacionCobranza"
];

export default function ReiniciarMovimientosPage() {

  return (
    <div className="flex flex-1 flex-col gap-4">
      <h1 className="text-3xl font-bold tracking-tight">Reiniciar Movimientos</h1>
      <p className="text-muted-foreground">
        Instrucciones para eliminar permanentemente todos los datos transaccionales del sistema.
      </p>

      <Card className="max-w-2xl border-destructive">
        <CardHeader>
          <div className="flex items-center gap-4">
             <Trash2 className="w-8 h-8 text-destructive" />
            <div >
                <CardTitle>Instrucciones para Borrado Manual</CardTitle>
                <CardDescription>
                    Sigue estos pasos en la Consola de Firebase para reiniciar tus datos.
                </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
            <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>¡Atención! Acción Irreversible</AlertTitle>
                <AlertDescription>
                    El borrado de colecciones en Firebase es permanente y no se puede deshacer. Procede con extrema precaución y asegúrate de querer eliminar todos los datos de movimientos.
                </AlertDescription>
            </Alert>

            <div>
                <h3 className="font-semibold mb-2">Paso 1: Ir a la base de datos de Firestore</h3>
                <p className="text-sm text-muted-foreground">
                    Abre tu proyecto en la <a href="https://console.firebase.google.com/" target="_blank" rel="noopener noreferrer" className="text-primary underline">Consola de Firebase</a>, navega a la sección <strong>Build &gt; Firestore Database</strong>.
                </p>
            </div>

             <div>
                <h3 className="font-semibold mb-2">Paso 2: Eliminar las siguientes colecciones</h3>
                <p className="text-sm text-muted-foreground mb-4">
                    Para cada uno de los nombres de la lista de abajo, haz clic en el menú de los tres puntos (⋮) junto al nombre de la colección y selecciona "Eliminar colección".
                </p>
                 <div className="p-4 bg-muted rounded-md border text-sm space-y-2">
                    {collectionsToDelete.map((name, index) => (
                        <React.Fragment key={name}>
                            <p className="font-mono text-foreground">{name}</p>
                            {index < collectionsToDelete.length - 1 && <Separator />}
                        </React.Fragment>
                    ))}
                 </div>
            </div>

             <div>
                <h3 className="font-semibold mb-2">Paso 3 (Opcional): Reiniciar numeradores</h3>
                <p className="text-sm text-muted-foreground">
                    Si también deseas que la numeración de los recibos de compra y venta comience de nuevo, ve a la colección <strong>configuracion</strong>, abre el documento <strong>numeracion</strong> y establece los campos `ultimoReciboCompra` y `ultimoReciboVenta` a `0`.
                </p>
            </div>


        </CardContent>
      </Card>
    </div>
  );
}
