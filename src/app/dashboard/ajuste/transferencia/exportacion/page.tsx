
"use client";

import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Download } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { getDbInstance } from '@/lib/firebase';
import { collection, getDocs, Timestamp } from 'firebase/firestore';
import { format } from 'date-fns';

const tablasAnexas = [
  { id: 'accounts', label: 'Plan de Cuentas (Accounts)' },
  { id: 'almacenes', label: 'Almacenes' },
  { id: 'articulos', label: 'Artículos' },
  { id: 'campos', label: 'Campos' },
  { id: 'categorias', label: 'Categorías' },
  { id: 'clientes', label: 'Clientes' },
  { id: 'comprobantesAfip', label: 'Comprobantes AFIP' },
  { id: 'configuracion', label: 'Configuración General' },
  { id: 'cotizacionDolar', label: 'Cotización Dólar' },
  { id: 'ejercicios', label: 'Ejercicios Contables' },
  { id: 'escalaProfesional', label: 'Escala Profesional Ganancias' },
  { id: 'indicesAjuste', label: 'Índices de Ajuste por Inflación' },
  { id: 'lotes', label: 'Lotes' },
  { id: 'mediosFinancieros', label: 'Medios Financieros' },
  { id: 'percepciones', label: 'Percepciones de Compra' },
  { id: 'proveedores', label: 'Proveedores' },
  { id: 'retenciones', label: 'Retenciones de Pago' },
  { id: 'retencionesGanancias', label: 'Retenciones de Ganancias' },
  { id: 'retencionesSufridas', label: 'Retenciones de Venta (Sufridas)' },
  { id: 'tiposProduccion', label: 'Tipos de Producción' },
];

const tablasMovimientos = [
    { id: "ComprobanteCompra", label: "Comprobantes de Compra", sub: ["DetalleCompra", "AnexoCompra"] },
    { id: "ComprobanteVenta", label: "Comprobantes de Venta", sub: ["DetalleVenta", "AnexoVenta"] },
    { id: "ReciboPago", label: "Recibos de Pago", sub: ["DetallePago", "RetencionPago", "aplicacionesPago"] },
    { id: "ReciboCobranza", label: "Recibos de Cobranza", sub: ["DetalleCobranza", "RetencionesCobranza", "AplicacionCobranza"] },
    { id: "ComprobanteContable", label: "Asientos Contables", sub: ["DetalleAsiento"] },
    { id: "ordenesProduccion", label: "Órdenes de Producción", sub: ["MovimientoCostoOP"] },
    { id: "ReciboTransaccion", label: "Transacciones", sub: ["DetalleTransaccion"] },
]

export default function ExportacionPage() {
  const { toast } = useToast();
  const [selectedTablas, setSelectedTablas] = useState<Record<string, boolean>>({});
  const [selectedMovimientos, setSelectedMovimientos] = useState<Record<string, boolean>>({});
  const [isExporting, setIsExporting] = useState(false);

  const handleTablaChange = (id: string) => {
    setSelectedTablas(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const handleMovimientoChange = (id: string) => {
    setSelectedMovimientos(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const areAllTablasSelected = tablasAnexas.every(tabla => selectedTablas[tabla.id]);
  const areAllMovimientosSelected = tablasMovimientos.every(mov => selectedMovimientos[mov.id]);

  const handleToggleAllTablas = () => {
    if (areAllTablasSelected) {
      setSelectedTablas({});
    } else {
      const allSelected = tablasAnexas.reduce((acc, tabla) => {
        acc[tabla.id] = true;
        return acc;
      }, {} as Record<string, boolean>);
      setSelectedTablas(allSelected);
    }
  };

  const handleToggleAllMovimientos = () => {
    if (areAllMovimientosSelected) {
      setSelectedMovimientos({});
    } else {
      const allSelected = tablasMovimientos.reduce((acc, mov) => {
        acc[mov.id] = true;
        return acc;
      }, {} as Record<string, boolean>);
      setSelectedMovimientos(allSelected);
    }
  };
  
  const handleExport = async () => {
    const collectionsToExport = [
        ...Object.keys(selectedTablas).filter(k => selectedTablas[k]),
        ...Object.keys(selectedMovimientos).filter(k => selectedMovimientos[k])
            .flatMap(movId => [movId, ...(tablasMovimientos.find(m => m.id === movId)?.sub || [])]),
    ];

    if (collectionsToExport.length === 0) {
        toast({ title: "Sin selección", description: "Por favor, seleccione al menos una tabla para exportar.", variant: "destructive" });
        return;
    }

    setIsExporting(true);
    toast({ title: "Iniciando Exportación", description: "Recopilando datos de las colecciones seleccionadas..." });

    try {
        const db = getDbInstance();
        const dataToExport: Record<string, any[]> = {};
        
        for (const collectionName of collectionsToExport) {
            const querySnapshot = await getDocs(collection(db, collectionName));
            if (collectionName === 'cotizacionDolar' || collectionName === 'ejercicios' || collectionName === 'ComprobanteCompra' || collectionName === 'ComprobanteVenta' || collectionName === 'ReciboPago' || collectionName === 'ReciboCobranza') {
                dataToExport[collectionName] = querySnapshot.docs.map(doc => {
                    const data = doc.data();
                    const serializedData: Record<string, any> = {};
                    for (const key in data) {
                        if (data[key] instanceof Timestamp) {
                            serializedData[key] = data[key].toDate().toISOString();
                        } else {
                            serializedData[key] = data[key];
                        }
                    }
                    return serializedData;
                });
            } else {
               dataToExport[collectionName] = querySnapshot.docs.map(doc => doc.data());
            }
            console.log(`Exported ${querySnapshot.size} documents from ${collectionName}`);
        }
        
        const jsonString = JSON.stringify(dataToExport, null, 2);
        const blob = new Blob([jsonString], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `export-adminlite-${format(new Date(), 'yyyy-MM-dd')}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        
        toast({ title: "Exportación Completa", description: "El archivo JSON ha sido descargado." });

    } catch (error) {
        console.error("Error exporting data:", error);
        toast({ title: "Error de Exportación", description: "No se pudieron exportar los datos.", variant: "destructive" });
    } finally {
        setIsExporting(false);
    }
  };


  return (
    <div className="flex flex-1 flex-col gap-4">
      <h1 className="text-3xl font-bold tracking-tight">Exportación de Datos</h1>
      <p className="text-muted-foreground">
        Seleccione las tablas y/o grupos de movimientos que desea exportar. Los datos se descargarán en formato JSON.
      </p>
      
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
        <Card>
          <CardHeader>
            <div className="flex justify-between items-center">
              <CardTitle>Tablas Anexas</CardTitle>
              <Button type="button" variant="outline" size="sm" onClick={handleToggleAllTablas}>
                {areAllTablasSelected ? 'Deseleccionar Todos' : 'Seleccionar Todos'}
              </Button>
            </div>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-4">
            {tablasAnexas.map(tabla => (
              <div key={tabla.id} className="flex items-center space-x-2">
                <Checkbox
                  id={`tabla-${tabla.id}`}
                  checked={selectedTablas[tabla.id] || false}
                  onCheckedChange={() => handleTablaChange(tabla.id)}
                />
                <Label htmlFor={`tabla-${tabla.id}`} className="font-normal cursor-pointer">
                  {tabla.label}
                </Label>
              </div>
            ))}
          </CardContent>
        </Card>
        
        <Card>
          <CardHeader>
             <div className="flex justify-between items-center">
                <CardTitle>Movimientos</CardTitle>
                <Button type="button" variant="outline" size="sm" onClick={handleToggleAllMovimientos}>
                  {areAllMovimientosSelected ? 'Deseleccionar Todos' : 'Seleccionar Todos'}
                </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {tablasMovimientos.map(grupo => (
              <div key={grupo.id} className="flex items-center space-x-2">
                <Checkbox
                  id={`mov-${grupo.id}`}
                  checked={selectedMovimientos[grupo.id] || false}
                  onCheckedChange={() => handleMovimientoChange(grupo.id)}
                />
                <Label htmlFor={`mov-${grupo.id}`} className="font-normal cursor-pointer">
                  {grupo.label}
                </Label>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
      
      <div className="flex justify-end mt-4">
        <Button onClick={handleExport} loading={isExporting} disabled={Object.values(selectedTablas).every(v => !v) && Object.values(selectedMovimientos).every(v => !v)}>
            <Download className="mr-2 h-4 w-4" />
            Exportar Selección
        </Button>
      </div>
    </div>
  );
}
