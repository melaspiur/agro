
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

export default function ReciboPage() {
  const [ultimoReciboCompra, setUltimoReciboCompra] = useState<number>(0);
  const [ultimoReciboVenta, setUltimoReciboVenta] = useState<number>(0);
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
        setUltimoReciboCompra(data.ultimoReciboCompra || 0);
        setUltimoReciboVenta(data.ultimoReciboVenta || 0);
      } else {
        // Document doesn't exist, we can assume starting from 0
        console.log("Documento de configuración de numeración no encontrado, se usarán valores por defecto.");
      }
    } catch (error) {
      console.error("Error fetching receipt numbers: ", error);
      toast({
        title: "Error de Carga",
        description: "No se pudieron cargar los números de recibo.",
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
    const { db } = getFirebaseInstances(company);
    setIsSaving(true);
    try {
      const configDocRef = doc(db, "configuracion", CONFIG_DOC_ID);
      await setDoc(configDocRef, {
        ultimoReciboCompra: Number(ultimoReciboCompra),
        ultimoReciboVenta: Number(ultimoReciboVenta),
      }, { merge: true }); // Use merge to create if it doesn't exist or update if it does

      toast({
        title: "Éxito",
        description: "Los números de recibo han sido actualizados.",
      });
    } catch (error) {
      console.error("Error saving receipt numbers: ", error);
      toast({
        title: "Error al Guardar",
        description: "No se pudieron guardar los cambios.",
        variant: "destructive",
      });
    } finally {
      setIsSaving(false);
    }
  };

  if (loading) {
    return <Loader />;
  }

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Recibos</h1>
          <p className="text-muted-foreground">
            Modifica la numeración de los últimos recibos utilizados.
          </p>
        </div>
      </div>

      <Card className="max-w-md">
        <CardHeader>
          <CardTitle>Configuración de Numeración</CardTitle>
          <CardDescription>
            Actualiza el número del último recibo emitido para compras y ventas.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-2">
            <Label htmlFor="recibo-compra">Último Recibo Compra</Label>
            <Input
              id="recibo-compra"
              type="number"
              value={ultimoReciboCompra}
              onChange={(e) => setUltimoReciboCompra(Number(e.target.value))}
              className="font-mono"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="recibo-venta">Último Recibo Venta</Label>
            <Input
              id="recibo-venta"
              type="number"
              value={ultimoReciboVenta}
              onChange={(e) => setUltimoReciboVenta(Number(e.target.value))}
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
