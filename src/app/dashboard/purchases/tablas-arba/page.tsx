
"use client";

import React, { useState, useEffect, useCallback } from "react";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import Loader from "@/components/loader";
import { Separator } from "@/components/ui/separator";
import { Input } from "@/components/ui/input";
import { FileUp, Info } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";


const CONFIG_DOC_ID = "retencionesConfig";

export default function TablasArbaPage() {
  const [loading, setLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [agenteRetencion, setAgenteRetencion] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const { toast } = useToast();

  const fetchConfig = useCallback(async () => {
    setLoading(true);
    try {
      const configDocRef = doc(db, "configuracion", CONFIG_DOC_ID);
      const docSnap = await getDoc(configDocRef);

      if (docSnap.exists()) {
        const data = docSnap.data();
        setAgenteRetencion(data.obligadoARetenerIIBB || false);
      }
    } catch (error) {
      console.error("Error fetching config: ", error);
      toast({
        title: "Error de Carga",
        description: "No se pudo cargar la configuración de retenciones.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchConfig();
  }, [fetchConfig]);

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const configDocRef = doc(db, "configuracion", CONFIG_DOC_ID);
      await setDoc(configDocRef, {
        obligadoARetenerIIBB: agenteRetencion
      }, { merge: true });

      toast({
        title: "Éxito",
        description: "La configuración ha sido guardada.",
      });
    } catch (error) {
      console.error("Error saving config: ", error);
      toast({
        title: "Error al Guardar",
        description: "No se pudieron guardar los cambios.",
        variant: "destructive",
      });
    } finally {
      setIsSaving(false);
    }
  };
  
  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (event.target.files) {
      setSelectedFile(event.target.files[0]);
    }
  };

  const handleFileUpload = () => {
    if (!selectedFile) {
        toast({title: "Error", description: "Por favor, seleccione un archivo primero.", variant: "destructive"});
        return;
    }
     // Future logic to process the file will go here.
    toast({title: "Funcionalidad en Desarrollo", description: `El archivo ${selectedFile.name} fue seleccionado, pero el procesamiento aún no está implementado.`});
  };

  if (loading) {
    return <Loader />;
  }

  return (
    <div className="flex flex-1 flex-col gap-4">
      <h1 className="text-3xl font-bold tracking-tight">Tablas de ARBA</h1>
      <p className="text-muted-foreground">
        Configura la retención de Ingresos Brutos y actualiza las alícuotas desde el padrón de ARBA.
      </p>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
            <CardHeader>
            <CardTitle>Agente de Retención de IIBB</CardTitle>
            <CardDescription>
                Activa esta opción si tu empresa está designada como agente de retención de Ingresos Brutos por ARBA.
            </CardDescription>
            </CardHeader>
            <CardContent>
                <div className="flex items-center space-x-4 rounded-md border p-4">
                    <div className="flex-1 space-y-1">
                        <p className="text-sm font-medium leading-none">
                        Obligado a Retener Ingresos Brutos
                        </p>
                    </div>
                    <Switch
                        checked={agenteRetencion}
                        onCheckedChange={setAgenteRetencion}
                        aria-readonly
                    />
                </div>
            </CardContent>
            <CardFooter>
            <Button onClick={handleSave} loading={isSaving}>
                Guardar Configuración
            </Button>
            </CardFooter>
        </Card>
        <Card>
            <CardHeader>
            <CardTitle>Actualización de Padrón ARBA</CardTitle>
            <CardDescription>
                Sube el archivo de texto del padrón de ARBA para actualizar las alícuotas de retención de tus proveedores.
            </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
                 <Alert variant="destructive">
                    <Info className="h-4 w-4" />
                    <AlertTitle>Funcionalidad en Desarrollo</AlertTitle>
                    <AlertDescription>
                        La carga y procesamiento automático del padrón de ARBA aún no está implementada.
                    </AlertDescription>
                </Alert>
                <div className="space-y-2">
                    <Label htmlFor="arba-file">Archivo del Padrón (.txt)</Label>
                    <div className="flex gap-2">
                        <Input id="arba-file" type="file" accept=".txt" onChange={handleFileChange} />
                        <Button onClick={handleFileUpload} variant="outline" disabled={!selectedFile}>
                            <FileUp className="mr-2 h-4 w-4" />
                            Cargar
                        </Button>
                    </div>
                </div>
            </CardContent>
        </Card>
      </div>
    </div>
  );
}
