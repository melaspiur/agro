
"use client";

import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Download } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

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
    { id: "ReciboPago", label: "Recibos de Pago", sub: ["DetalleFondo", "RetencionPago", "aplicacionesPago"] },
    { id: "ReciboCobranza", label: "Recibos de Cobranza", sub: ["DetalleFondo", "RetencionesCobranza", "AplicacionCobranza"] },
    { id: "ComprobanteContable", label: "Asientos Contables", sub: ["DetalleAsiento"] },
    { id: "ordenesProduccion", label: "Órdenes de Producción", sub: ["MovimientoCostoOP"] },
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

  const handleSelectAllTablas = (select: boolean) => {
      if (!select) {
        setSelectedTablas({});
        return;
      }
      const allSelected = tablasAnexas.reduce((acc, tabla) => {
          acc[tabla.id] = true;
          return acc;
      }, {} as Record<string, boolean>);
      setSelectedTablas(allSelected);
  }

  const handleSelectAllMovimientos = (select: boolean) => {
      if (!select) {
        setSelectedMovimientos({});
        return;
      }
       const allSelected = tablasMovimientos.reduce((acc, mov) => {
          acc[mov.id] = true;
          return acc;
      }, {} as Record<string, boolean>);
      setSelectedMovimientos(allSelected);
  }
  
  const handleExport = () => {
      setIsExporting(true);
      toast({
          title: "Funcionalidad en Desarrollo",
          description: "La exportación de datos se implementará en una futura actualización.",
      })
      console.log("Tablas seleccionadas:", Object.keys(selectedTablas).filter(k => selectedTablas[k]));
      console.log("Movimientos seleccionados:", Object.keys(selectedMovimientos).filter(k => selectedMovimientos[k]));
      setIsExporting(false);
  }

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
              <div className="flex gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => handleSelectAllTablas(true)}>Seleccionar Todos</Button>
                <Button type="button" variant="outline" size="sm" onClick={() => handleSelectAllTablas(false)}>Deseleccionar Todos</Button>
              </div>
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
                <div className="flex gap-2">
                    <Button type="button" variant="outline" size="sm" onClick={() => handleSelectAllMovimientos(true)}>Seleccionar Todos</Button>
                    <Button type="button" variant="outline" size="sm" onClick={() => handleSelectAllMovimientos(false)}>Deseleccionar Todos</Button>
                </div>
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
        <Button onClick={handleExport} loading={isExporting} disabled={Object.keys(selectedTablas).length === 0 && Object.keys(selectedMovimientos).length === 0}>
            <Download className="mr-2 h-4 w-4" />
            Exportar Selección
        </Button>
      </div>
    </div>
  );
}

