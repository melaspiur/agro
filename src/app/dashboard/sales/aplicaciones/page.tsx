
"use client";

import React, { useState, useEffect, useCallback } from "react";
import { collection, getDocs } from "firebase/firestore";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Combobox } from "@/components/ui/combobox";
import { useToast } from "@/hooks/use-toast";
import type { Cliente } from "@/components/cliente-form-dialog";
import { AsistenteAplicacionCobranza } from "@/components/asistente-aplicacion-cobranza";
import { AsistenteDesaplicacionCobranza } from "@/components/asistente-desaplicacion-cobranza";
import Loader from "@/components/loader";
import { useCompany } from "@/context/company-context";
import { getFirebaseInstances } from "@/lib/firebase";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";

export default function AplicacionesPage() {
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [selectedClienteId, setSelectedClienteId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<"aplicar" | "desaplicar">("aplicar");
  const { toast } = useToast();
  const { company } = useCompany();

  const fetchClientes = useCallback(async () => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);

    setLoading(true);
    try {
      const cliSnap = await getDocs(collection(db, "clientes"));
      setClientes(cliSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Cliente)).sort((a, b) => a.nombre.localeCompare(b.nombre)));
    } catch (error) {
      console.error("Error fetching clientes: ", error);
      toast({ title: "Error", description: "No se pudieron cargar los clientes.", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [company, toast]);

  useEffect(() => {
    if (company) {
        fetchClientes();
    }
  }, [company, fetchClientes]);

  const handleFinish = () => {
    const currentId = selectedClienteId;
    setSelectedClienteId(null);
    setTimeout(() => setSelectedClienteId(currentId), 0);
  };
  
  if (loading) return <Loader />;

  return (
    <div className="flex flex-1 flex-col gap-4">
      <h1 className="text-3xl font-bold tracking-tight">Aplicación y Desaplicación de Cobranzas</h1>
      
      <Card>
        <CardHeader>
          <CardTitle>1. Seleccionar Cliente</CardTitle>
        </CardHeader>
        <CardContent>
          <Combobox
            options={clientes.map(p => ({ value: p.id!, label: `${p.cuit} - ${p.nombre}` }))}
            value={selectedClienteId || ''}
            onChange={(id) => setSelectedClienteId(id)}
            placeholder="Buscar cliente..."
            notfoundtext="No se encontró el cliente."
          />
        </CardContent>
      </Card>

      {selectedClienteId && (
        <Card>
           <CardHeader>
             <CardTitle>2. Seleccionar Modo</CardTitle>
           </CardHeader>
            <CardContent>
                <RadioGroup value={mode} onValueChange={(value) => setMode(value as "aplicar" | "desaplicar")} className="flex space-x-4">
                    <div className="flex items-center space-x-2">
                        <RadioGroupItem value="aplicar" id="aplicar" />
                        <Label htmlFor="aplicar">Aplicar Cobranzas</Label>
                    </div>
                    <div className="flex items-center space-x-2">
                        <RadioGroupItem value="desaplicar" id="desaplicar" />
                        <Label htmlFor="desaplicar">Desaplicar (Revertir)</Label>
                    </div>
                </RadioGroup>
           </CardContent>
        </Card>
      )}
      
      {selectedClienteId && mode === 'aplicar' && (
        <AsistenteAplicacionCobranza clienteId={selectedClienteId} onFinish={handleFinish} key={`aplicar-${selectedClienteId}`} />
      )}

      {selectedClienteId && mode === 'desaplicar' && (
        <AsistenteDesaplicacionCobranza clienteId={selectedClienteId} onFinish={handleFinish} key={`desaplicar-${selectedClienteId}`} />
      )}
    </div>
  );
}
