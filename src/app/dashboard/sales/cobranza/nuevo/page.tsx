
"use client";

import React, { useState, useEffect, useCallback } from "react";
import { collection, getDocs } from "firebase/firestore";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Combobox } from "@/components/ui/combobox";
import { useToast } from "@/hooks/use-toast";
import type { Cliente } from "@/components/cliente-form-dialog";
import { AsistenteCobranzaCliente } from "@/components/asistente-cobranza-cliente";
import Loader from "@/components/loader";
import { useCompany } from "@/context/company-context";
import { getFirebaseInstances } from "@/lib/firebase";

export default function NuevaCobranzaPage() {
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [selectedClienteId, setSelectedClienteId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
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
    // This is a bit of a trick to force the assistant to re-fetch data
    const currentId = selectedClienteId;
    setSelectedClienteId(null);
    setTimeout(() => {
        setSelectedClienteId(currentId)
    }, 0);
  };
  
  if (loading) return <Loader />;

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
            <h1 className="text-3xl font-bold tracking-tight">Nueva Cobranza a Clientes</h1>
            <p className="text-muted-foreground">
                Seleccione un cliente para iniciar el asistente de cobranzas.
            </p>
        </div>
      </div>
      
      <Card>
        <CardHeader>
          <CardTitle>Seleccionar Cliente</CardTitle>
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
        <AsistenteCobranzaCliente 
            clienteId={selectedClienteId} 
            onFinish={handleFinish} 
            key={selectedClienteId} // Key ensures re-mount when client changes
        />
      )}
    </div>
  );
}
