
"use client";

import React, { useState, useEffect, useCallback } from "react";
import { collection, getDocs } from "firebase/firestore";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Combobox } from "@/components/ui/combobox";
import { useToast } from "@/hooks/use-toast";
import type { Proveedor } from "@/components/proveedor-form-dialog";
import { AsistenteAplicacionPago } from "@/components/asistente-aplicacion-pago";
import Loader from "@/components/loader";
import { useCompany } from "@/context/company-context";
import { getFirebaseInstances } from "@/lib/firebase";

export default function AplicacionesPage() {
  const [proveedores, setProveedores] = useState<Proveedor[]>([]);
  const [selectedProveedorId, setSelectedProveedorId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const { toast } = useToast();
  const { company } = useCompany();

  const fetchProveedores = useCallback(async () => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);

    setLoading(true);
    try {
      const provSnap = await getDocs(collection(db, "proveedores"));
      setProveedores(provSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Proveedor)).sort((a, b) => a.nombre.localeCompare(b.nombre)));
    } catch (error) {
      console.error("Error fetching proveedores: ", error);
      toast({ title: "Error", description: "No se pudieron cargar los proveedores.", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [company, toast]);

  useEffect(() => {
    fetchProveedores();
  }, [fetchProveedores]);

  const handleFinish = () => {
    // This is a bit of a trick to force the assistant to re-fetch data
    const currentId = selectedProveedorId;
    setSelectedProveedorId(null);
    setTimeout(() => setSelectedProveedorId(currentId), 0);
  };
  
  if (loading) return <Loader />;

  return (
    <div className="flex flex-1 flex-col gap-4">
      <h1 className="text-3xl font-bold tracking-tight">Aplicación de Pagos a Proveedores</h1>
      
      <Card>
        <CardHeader>
          <CardTitle>Seleccionar Proveedor</CardTitle>
        </CardHeader>
        <CardContent>
          <Combobox
            options={proveedores.map(p => ({ value: p.id!, label: `${p.cuit} - ${p.nombre}` }))}
            value={selectedProveedorId || ''}
            onChange={(id) => setSelectedProveedorId(id)}
            placeholder="Buscar proveedor..."
            notfoundtext="No se encontró el proveedor."
          />
        </CardContent>
      </Card>
      
      {selectedProveedorId && (
        <AsistenteAplicacionPago proveedorId={selectedProveedorId} onFinish={handleFinish} key={selectedProveedorId}/>
      )}
    </div>
  );
}
