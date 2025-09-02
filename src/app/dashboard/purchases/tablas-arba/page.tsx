
"use client";

import React, { useState, useEffect, useCallback } from "react";
import { doc, getDoc, setDoc, collection, getDocs, writeBatch } from "firebase/firestore";
import { getFirebaseInstances } from "@/lib/firebase";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import Loader from "@/components/loader";
import { Input } from "@/components/ui/input";
import { FileUp, Info } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Proveedor } from "@/components/proveedor-form-dialog";
import { CurrencyInput } from "@/components/currency-input";
import { useCompany } from "@/context/company-context";
import { Combobox } from "@/components/ui/combobox";
import { Account } from "@/components/account-form-dialog";


const CONFIG_DOC_ID = "retencionesConfig";

export default function TablasArbaPage() {
  const [loading, setLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isProcessingFile, setIsProcessingFile] = useState(false);
  const [agenteRetencion, setAgenteRetencion] = useState(false);
  const [alicuotaNoEmpadronado, setAlicuotaNoEmpadronado] = useState(7);
  const [cuentaContableIIBB, setCuentaContableIIBB] = useState<string | undefined>(undefined);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loadingAccounts, setLoadingAccounts] = useState(true);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const { toast } = useToast();
  const { company } = useCompany();

  const fetchConfig = useCallback(async () => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    setLoading(true);
    try {
      const [configSnap, accountsSnap] = await Promise.all([
        getDoc(doc(db, "configuracion", CONFIG_DOC_ID)),
        getDocs(collection(db, "accounts"))
      ]);

      if (configSnap.exists()) {
        const data = configSnap.data();
        setAgenteRetencion(data.obligadoARetenerIIBB || false);
        setAlicuotaNoEmpadronado(data.alicuotaNoEmpadronado ?? 7);
        setCuentaContableIIBB(data.cuentaContableIIBB);
      }
      
      const accountsList = accountsSnap.docs
        .map(doc => ({ id: doc.id, ...doc.data() } as Account))
        .filter(acc => acc.codigo.startsWith('102010'))
        .sort((a, b) => a.codigo.localeCompare(b.codigo));
      setAccounts(accountsList);

    } catch (error) {
      console.error("Error fetching config: ", error);
      toast({
        title: "Error de Carga",
        description: "No se pudo cargar la configuración de retenciones.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
      setLoadingAccounts(false);
    }
  }, [company, toast]);

  useEffect(() => {
    fetchConfig();
  }, [fetchConfig]);

  const handleSave = async () => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    setIsSaving(true);
    try {
      const configDocRef = doc(db, "configuracion", CONFIG_DOC_ID);
      await setDoc(configDocRef, {
        obligadoARetenerIIBB: agenteRetencion,
        alicuotaNoEmpadronado: alicuotaNoEmpadronado,
        cuentaContableIIBB: cuentaContableIIBB,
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

  const handleFileUpload = async () => {
    if (!selectedFile) {
        toast({title: "Error", description: "Por favor, seleccione un archivo primero.", variant: "destructive"});
        return;
    }
    if (!company) return;
    const { db } = getFirebaseInstances(company);

    setIsProcessingFile(true);
    toast({ title: "Procesando Padrón", description: "Leyendo archivo, por favor espere..." });

    try {
      const fileContent = await selectedFile.text();
      const lineas = fileContent.split('\n');
      
      const arbaMap = new Map<string, number>();
      
       lineas.forEach(linea => {
        if (linea.trim()) {
          const campos = linea.split(';');
          // CUIT is the 5th field (index 4)
          // Alicuota Retencion is the 9th field (index 8)
          if (campos.length > 8) {
            const cuit = campos[4];
            const alicuotaRetencionStr = campos[8];
            
            if (cuit && cuit.length === 11 && /^\d+$/.test(cuit)) {
              const alicuota = parseFloat(alicuotaRetencionStr.replace(',', '.'));
              if (!isNaN(alicuota)) {
                arbaMap.set(cuit, alicuota);
              }
            }
          }
        }
      });
      
      toast({ title: "Archivo Leído", description: `Se encontraron ${arbaMap.size} CUITs en el padrón. Actualizando proveedores...` });

      const proveedoresCollection = collection(db, "proveedores");
      const proveedoresSnapshot = await getDocs(proveedoresCollection);
      const proveedoresList = proveedoresSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Proveedor));
      
      const batch = writeBatch(db);
      let updatedCount = 0;

      proveedoresList.forEach(proveedor => {
        const nuevaAlicuota = arbaMap.has(proveedor.cuit) ? arbaMap.get(proveedor.cuit)! : alicuotaNoEmpadronado;
        
        if (Math.abs((proveedor.retencionIIBB || 0) - nuevaAlicuota) > 0.001) {
          const proveedorRef = doc(db, "proveedores", proveedor.id!);
          batch.update(proveedorRef, { retencionIIBB: nuevaAlicuota });
          updatedCount++;
        }
      });
      
      if(updatedCount > 0) {
        await batch.commit();
        toast({ title: "Actualización Completa", description: `${updatedCount} proveedores han sido actualizados con las nuevas alícuotas.` });
      } else {
         toast({ title: "Sin Cambios", description: "No se encontraron cambios en las alícuotas para los proveedores existentes." });
      }

    } catch(error) {
       console.error("Error processing ARBA file:", error);
       toast({ title: "Error de Procesamiento", description: "No se pudo procesar el archivo del padrón.", variant: "destructive" });
    } finally {
        setIsProcessingFile(false);
        setSelectedFile(null);
        const fileInput = document.getElementById('arba-file') as HTMLInputElement;
        if(fileInput) fileInput.value = '';
    }
  };

  if (loading) {
    return <Loader />;
  }

  return (
    <div className="flex flex-1 flex-col gap-4">
      <h1 className="text-3xl font-bold tracking-tight">Configuración de Retenciones IIBB</h1>
      <p className="text-muted-foreground">
        Activa la retención y actualiza las alícuotas desde el padrón de ARBA.
      </p>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
            <CardHeader>
            <CardTitle>Agente de Retención de IIBB</CardTitle>
            <CardDescription>
                Activa las opciones de retención de Ingresos Brutos en los pagos.
            </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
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
                 <div className="space-y-2">
                    <Label htmlFor="alicuota-no-empadronado">Alícuota para Sujetos no Empadronados (%)</Label>
                    <CurrencyInput
                        value={alicuotaNoEmpadronado}
                        onChange={setAlicuotaNoEmpadronado}
                    />
                     <p className="text-sm text-muted-foreground">
                        Esta alícuota se aplicará a los proveedores no encontrados en el padrón de ARBA.
                    </p>
                </div>
                 <div className="space-y-2">
                    <Label htmlFor="cuenta-iibb">Cuenta Contable para Retención IIBB</Label>
                    <Combobox
                        options={accounts.map(a => ({ value: a.codigo, label: `${a.codigo} - ${a.nombre}`}))}
                        value={cuentaContableIIBB}
                        onChange={setCuentaContableIIBB}
                        placeholder={loadingAccounts ? "Cargando..." : "Seleccionar cuenta..."}
                        notfoundtext="No se encontraron cuentas."
                        disabled={loadingAccounts}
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
                <Alert>
                    <Info className="h-4 w-4" />
                    <AlertTitle>¿Cómo funciona?</AlertTitle>
                    <AlertDescription>
                        1. Descarga el padrón de ARBA.<br/>
                        2. Selecciona el archivo .txt.<br/>
                        3. Haz clic en Cargar. El sistema actualizará automáticamente el campo &quot;Ret. IIBB (%)&quot; de cada proveedor.
                    </AlertDescription>
                </Alert>
                <div className="space-y-2">
                    <Label htmlFor="arba-file">Archivo del Padrón (.txt)</Label>
                    <div className="flex gap-2">
                        <Input id="arba-file" type="file" accept=".txt" onChange={handleFileChange} />
                        <Button onClick={handleFileUpload} variant="outline" loading={isProcessingFile} disabled={!selectedFile}>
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
