
"use client";

import React, { useState, useEffect, useCallback } from "react";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { getFirebaseInstances } from "@/lib/firebase";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import Loader from "@/components/loader";
import { useCompany } from "@/context/company-context";

const CONFIG_DOC_ID = "numeracion";
const MIN_VALUE = 1000;

export default function ReciboPage() {
  const [ultimoReciboCompra, setUltimoReciboCompra] = useState<number>(MIN_VALUE);
  const [ultimoReciboVenta, setUltimoReciboVenta] = useState<number>(MIN_VALUE);
  const [ultimoAsientoContable, setUltimoAsientoContable] = useState<number>(MIN_VALUE);
  const [loading, setLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const { toast } = useToast();
  const { company } = useCompany();

  const fetchNumeros = useCallback(async () => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    setLoading(true);
    try {
      const configDocRef = doc(db, "configuracion", CONFIG_DOC_ID);
      const docSnap = await getDoc(configDocRef);

      if (docSnap.exists()) {
        const data = docSnap.data();
        setUltimoReciboCompra(data.ultimoReciboCompra || MIN_VALUE);
        setUltimoReciboVenta(data.ultimoReciboVenta || MIN_VALUE);
        setUltimoAsientoContable(data.ultimoAsientoContable || MIN_VALUE);
      } else {
        console.log("Documento de configuración de numeración no encontrado, se usarán valores por defecto.");
      }
    } catch (error) {
      console.error("Error fetching receipt numbers: ", error);
      toast({
        title: "Error de Carga",
        description: "No se pudieron cargar los números de comprobantes.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  }, [company, toast]);

  useEffect(() => {
    fetchNumeros();
  }, [fetchNumeros]);

  const handleSave = async () => {
    if (!company) return;

    // Final validation before saving
    if (ultimoReciboCompra < MIN_VALUE || ultimoReciboVenta < MIN_VALUE || ultimoAsientoContable < MIN_VALUE) {
        toast({
            title: "Error de Validación",
            description: `Los valores no pueden ser inferiores a ${MIN_VALUE}.`,
            variant: "destructive",
        });
        // Optionally reset to valid values
        setUltimoReciboCompra(Math.max(ultimoReciboCompra, MIN_VALUE));
        setUltimoReciboVenta(Math.max(ultimoReciboVenta, MIN_VALUE));
        setUltimoAsientoContable(Math.max(ultimoAsientoContable, MIN_VALUE));
        return;
    }

    const { db } = getFirebaseInstances(company);
    setIsSaving(true);
    try {
      const configDocRef = doc(db, "configuracion", CONFIG_DOC_ID);
      await setDoc(configDocRef, {
        ultimoReciboCompra: Number(ultimoReciboCompra),
        ultimoReciboVenta: Number(ultimoReciboVenta),
        ultimoAsientoContable: Number(ultimoAsientoContable),
      }, { merge: true });

      toast({
        title: "Éxito",
        description: "La numeración de los comprobantes ha sido actualizada.",
      });
    } catch (error) {
      console.error("Error saving numbers: ", error);
      toast({
        title: "Error al Guardar",
        description: "No se pudieron guardar los cambios.",
        variant: "destructive",
      });
    } finally {
      setIsSaving(false);
    }
  };
  
  const handleInputChange = (setter: React.Dispatch<React.SetStateAction<number>>, value: string) => {
    const numValue = value === '' ? 0 : Number(value);
    setter(numValue);
  }

  const handleBlur = (setter: React.Dispatch<React.SetStateAction<number>>, value: number) => {
      if (value < MIN_VALUE) {
          setter(MIN_VALUE);
      }
  }


  if (loading) {
    return <Loader />;
  }

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Configuración de Comprobantes</h1>
          <p className="text-muted-foreground">
            Modifica la numeración de los últimos comprobantes utilizados.
          </p>
        </div>
      </div>

      <Card className="max-w-md">
        <CardHeader>
          <CardTitle>Configuración de Numeración</CardTitle>
          <CardDescription>
            Actualiza el número del último comprobante emitido. El valor no puede ser inferior a {MIN_VALUE}.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-2">
            <Label htmlFor="recibo-compra">Último Recibo Compra</Label>
            <Input
              id="recibo-compra"
              type="number"
              value={ultimoReciboCompra}
              onChange={(e) => handleInputChange(setUltimoReciboCompra, e.target.value)}
              onBlur={() => handleBlur(setUltimoReciboCompra, ultimoReciboCompra)}
              min={MIN_VALUE}
              className="font-mono"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="recibo-venta">Último Recibo Venta</Label>
            <Input
              id="recibo-venta"
              type="number"
              value={ultimoReciboVenta}
              onChange={(e) => handleInputChange(setUltimoReciboVenta, e.target.value)}
               onBlur={() => handleBlur(setUltimoReciboVenta, ultimoReciboVenta)}
              min={MIN_VALUE}
              className="font-mono"
            />
          </div>
           <div className="space-y-2">
            <Label htmlFor="asiento-contable">Último Asiento Contable</Label>
            <Input
              id="asiento-contable"
              type="number"
              value={ultimoAsientoContable}
              onChange={(e) => handleInputChange(setUltimoAsientoContable, e.target.value)}
              onBlur={() => handleBlur(setUltimoAsientoContable, ultimoAsientoContable)}
              min={MIN_VALUE}
              className="font-mono"
            />
          </div>
        </CardContent>
        <CardFooter>
          <Button onClick={handleSave} loading={isSaving}>
            Guardar Cambios
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}
