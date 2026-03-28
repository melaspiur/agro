"use client";

import React, { useState, useCallback } from "react";
import { useDropzone } from "react-dropzone";
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { FileUp, FileText, CheckCircle2, AlertCircle, Loader2, Eye, BrainCircuit, Info } from "lucide-react";
import { extractInvoice, type ExtractInvoiceOutput } from "@/ai/flows/extract-invoice-flow";
import { sugerirCuentaContable, aprenderImputacion } from "@/services/learning-service";
import { format } from "date-fns";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Combobox } from "@/components/ui/combobox";
import { getDbInstance } from "@/lib/firebase";
import { collection, getDocs, doc, setDoc, Timestamp, writeBatch, query, where } from "firebase/firestore";
import type { Account } from "@/components/account-form-dialog";
import { cn } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

type EstadoProcesamiento = 'pendiente' | 'procesando' | 'error' | 'revisar' | 'guardado';

type BorradorFactura = ExtractInvoiceOutput & {
  id: string;
  file: File;
  previewUrl: string;
  estado: EstadoProcesamiento;
  error?: string;
  cuentaSugerida?: { codigo: string, nombre: string };
  periodo: string;
};

export default function ProcesarFacturasPdfPage() {
  const { toast } = useToast();
  const [borradores, setBorradores] = useState<BorradorFactura[]>([]);
  const [isProcessingAll, setIsProcessingAll] = useState(false);
  const [selectedBorrador, setSelectedBorrador] = useState<BorradorFactura | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);

  // Cargar cuentas para la imputación
  React.useEffect(() => {
    const fetchAccounts = async () => {
      const db = getDbInstance();
      const snap = await getDocs(collection(db, "accounts"));
      setAccounts(snap.docs.map(d => ({ id: d.id, ...d.data() } as Account)).sort((a,b) => a.codigo.localeCompare(b.codigo)));
    };
    fetchAccounts();
  }, []);

  const onDrop = useCallback((acceptedFiles: File[]) => {
    const newBorradores = acceptedFiles.map(file => ({
      id: Math.random().toString(36).substr(2, 9),
      file,
      previewUrl: URL.createObjectURL(file),
      estado: 'pendiente' as const,
      periodo: format(new Date(), "MM/yyyy"),
      fecha: '', cuitProveedor: '', razonSocial: '', tipoComprobante: '',
      puntoVenta: '', numero: '', conceptos: [], totalNeto: 0, totalIva: 0,
      totalPercepciones: 0, totalComprobante: 0, confianza: 0
    }));
    setBorradores(prev => [...prev, ...newBorradores]);
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: { 'application/pdf': ['.pdf'] }
  });

  const procesarArchivo = async (borrador: BorradorFactura) => {
    updateBorrador(borrador.id, { estado: 'procesando', error: undefined });
    
    try {
      const reader = new FileReader();
      const pdfBase64 = await new Promise<string>((resolve, reject) => {
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = () => reject(new Error("Error al leer el archivo local"));
        reader.readAsDataURL(borrador.file);
      });

      const extracted = await extractInvoice({ pdfDataUri: pdfBase64 });
      
      const primeraDesc = extracted.conceptos[0]?.descripcion || extracted.razonSocial;
      const sugerencia = await sugerirCuentaContable(extracted.cuitProveedor, primeraDesc);

      updateBorrador(borrador.id, {
        ...extracted,
        estado: 'revisar',
        cuentaSugerida: sugerencia || undefined
      });

    } catch (error: any) {
      console.error("Error procesando PDF:", error);
      updateBorrador(borrador.id, { 
        estado: 'error', 
        error: error.message || "Error desconocido durante la extracción" 
      });
    }
  };

  const updateBorrador = (id: string, data: Partial<BorradorFactura>) => {
    setBorradores(prev => prev.map(b => b.id === id ? { ...b, ...data } : b));
  };

  const procesarTodos = async () => {
    setIsProcessingAll(true);
    const pendientes = borradores.filter(b => b.estado === 'pendiente' || b.estado === 'error');
    for (const b of pendientes) {
      await procesarArchivo(b);
    }
    setIsProcessingAll(false);
  };

  const handleConfirmar = async (borrador: BorradorFactura) => {
    if (!borrador.cuentaSugerida) {
      toast({ title: "Atención", description: "Debe seleccionar una cuenta contable para imputar.", variant: "destructive" });
      return;
    }

    try {
      const db = getDbInstance();
      const batch = writeBatch(db);

      // 1. Intentar encontrar proveedor real por CUIT
      const provQuery = query(collection(db, "proveedores"), where("cuit", "==", borrador.cuitProveedor));
      const provSnap = await getDocs(provQuery);
      let proveedorId = `EXTRAIDO_${borrador.cuitProveedor}`;
      let proveedorNombre = borrador.razonSocial;
      
      if (!provSnap.empty) {
        proveedorId = provSnap.docs[0].id;
        proveedorNombre = provSnap.docs[0].data().nombre;
      }

      // 2. Aprender de la corrección/confirmación
      const desc = borrador.conceptos[0]?.descripcion || borrador.razonSocial;
      await aprenderImputacion(borrador.cuitProveedor, desc, borrador.cuentaSugerida);

      // 3. Guardar en ComprobanteCompra real
      const compRef = doc(collection(db, "ComprobanteCompra"));
      batch.set(compRef, {
        proveedorId,
        proveedorNombre,
        proveedorCuit: borrador.cuitProveedor,
        tipoComprobanteNombre: borrador.tipoComprobante,
        tipoComprobanteCodigo: borrador.tipoComprobante.includes('A') ? 1 : 6,
        numero: `${borrador.puntoVenta}/${borrador.numero}`,
        fecha: Timestamp.fromDate(new Date(borrador.fecha + 'T12:00:00')), // Evitar problemas de zona horaria
        periodo: borrador.periodo,
        totalGravado: borrador.totalNeto,
        totalIva: borrador.totalIva,
        totalExento: 0,
        totalPercepciones: borrador.totalPercepciones,
        totalComprobante: borrador.totalComprobante,
        Aplicacion: 0,
        contabilizado: false,
        idComprobanteContable: null,
        createdAt: Timestamp.now(),
        metadata: { source: 'PDF_AI', confidence: borrador.confianza }
      });

      // 4. Guardar detalles
      if (borrador.conceptos.length > 0) {
        borrador.conceptos.forEach(c => {
          const detRef = doc(collection(db, "DetalleCompra"));
          batch.set(detRef, {
            compraId: compRef.id,
            descripcion: c.descripcion,
            cantidad: c.cantidad || 1,
            unitario: c.unitario || borrador.totalNeto,
            tasaIva: c.tasaIva || 21,
            exento: c.exento || 0,
            cuentaCodigo: borrador.cuentaSugerida?.codigo,
            cuentaNombre: borrador.cuentaSugerida?.nombre
          });
        });
      } else {
        const detRef = doc(collection(db, "DetalleCompra"));
        batch.set(detRef, {
          compraId: compRef.id,
          descripcion: borrador.razonSocial,
          cantidad: 1,
          unitario: borrador.totalNeto,
          tasaIva: 21,
          exento: 0,
          cuentaCodigo: borrador.cuentaSugerida?.codigo,
          cuentaNombre: borrador.cuentaSugerida?.nombre
        });
      }

      await batch.commit();
      updateBorrador(borrador.id, { estado: 'guardado' });
      toast({ title: "Éxito", description: `Factura ${borrador.numero} guardada correctamente.` });
    } catch (error) {
      console.error("Error guardando comprobante:", error);
      toast({ title: "Error", description: "No se pudo guardar la factura en la base de datos.", variant: "destructive" });
    }
  };

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Carga Inteligente de Facturas</h1>
          <p className="text-muted-foreground">Sube tus PDFs y deja que la IA aprenda de tus imputaciones.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setBorradores([])} disabled={borradores.length === 0}>Limpiar Lista</Button>
          <Button onClick={procesarTodos} loading={isProcessingAll} disabled={borradores.length === 0}>
            <BrainCircuit className="mr-2 h-4 w-4" /> Procesar Lote
          </Button>
        </div>
      </div>

      <div {...getRootProps()} className={cn(
        "border-2 border-dashed rounded-lg p-10 text-center transition-colors cursor-pointer",
        isDragActive ? "border-primary bg-primary/5" : "border-muted-foreground/25 hover:border-primary/50"
      )}>
        <input {...getInputProps()} />
        <FileUp className="mx-auto h-12 w-12 text-muted-foreground mb-4" />
        <p className="text-lg font-medium">Arrastra las facturas PDF aquí o haz clic para seleccionar</p>
        <p className="text-sm text-muted-foreground mt-1">Soporta múltiples archivos.</p>
      </div>

      {borradores.length > 0 && (
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Estado</TableHead>
                  <TableHead>Archivo</TableHead>
                  <TableHead>Proveedor</TableHead>
                  <TableHead>Número</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead>Imputación Sugerida</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {borradores.map((b) => (
                  <TableRow key={b.id} className={cn(b.estado === 'guardado' && "opacity-50")}>
                    <TableCell>
                      {b.estado === 'pendiente' && <Badge variant="secondary">Pendiente</Badge>}
                      {b.estado === 'procesando' && <Badge variant="outline" className="animate-pulse">Procesando...</Badge>}
                      {b.estado === 'error' && (
                        <div className="flex items-center gap-1">
                          <Badge variant="destructive">Error</Badge>
                          <TooltipProvider>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <AlertCircle className="h-4 w-4 text-destructive cursor-help" />
                              </TooltipTrigger>
                              <TooltipContent className="max-w-[300px] bg-destructive text-white border-none shadow-xl">
                                <p className="font-bold mb-1">Motivo del fallo:</p>
                                <p className="text-xs">{b.error || "Fallo en la comunicación con la IA"}</p>
                              </TooltipContent>
                            </Tooltip>
                          </TooltipProvider>
                        </div>
                      )}
                      {b.estado === 'revisar' && <Badge className="bg-yellow-500 text-white">Revisar</Badge>}
                      {b.estado === 'guardado' && <Badge className="bg-green-600 text-white">Guardado</Badge>}
                    </TableCell>
                    <TableCell className="max-w-[150px] truncate font-medium">{b.file.name}</TableCell>
                    <TableCell>{b.razonSocial || '-'}</TableCell>
                    <TableCell className="font-mono text-xs">{b.puntoVenta ? `${b.puntoVenta}-${b.numero}` : '-'}</TableCell>
                    <TableCell className="text-right font-bold">
                      {b.totalComprobante ? b.totalComprobante.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' }) : '-'}
                    </TableCell>
                    <TableCell>
                      {b.cuentaSugerida ? (
                        <div className="flex items-center gap-1 text-xs bg-blue-50 text-blue-700 p-1 rounded border border-blue-200">
                          <CheckCircle2 className="h-3 w-3" /> {b.cuentaSugerida.codigo}
                        </div>
                      ) : b.estado === 'revisar' ? (
                        <span className="text-xs text-muted-foreground italic">Sin patrón previo</span>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="icon" onClick={() => setSelectedBorrador(b)} disabled={b.estado === 'pendiente' || b.estado === 'procesando'}>
                          <Eye className="h-4 w-4" />
                        </Button>
                        <Button variant="outline" size="sm" onClick={() => handleConfirmar(b)} disabled={b.estado !== 'revisar'}>
                          Confirmar
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {/* Dialogo de Edición y Revisión */}
      <Dialog open={!!selectedBorrador} onOpenChange={(open) => !open && setSelectedBorrador(null)}>
        <DialogContent className="max-w-6xl h-[90vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              Revisión de Comprobante: {selectedBorrador?.file.name}
              {selectedBorrador?.confianza && (
                <Badge variant="outline" className="ml-2">IA Confianza: {selectedBorrador.confianza}%</Badge>
              )}
            </DialogTitle>
          </DialogHeader>
          
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 flex-grow overflow-hidden">
            {/* Lado Izquierdo: Vista Previa PDF */}
            <div className="border rounded-lg bg-muted flex items-center justify-center overflow-hidden h-full">
              <iframe src={selectedBorrador?.previewUrl} className="w-full h-full" title="Vista previa PDF" />
            </div>

            {/* Lado Derecho: Formulario de Edición */}
            <ScrollArea className="h-full pr-4">
              <div className="space-y-6 pb-6">
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Fecha</Label>
                    <Input type="date" value={selectedBorrador?.fecha || ''} onChange={(e) => updateBorrador(selectedBorrador!.id, { fecha: e.target.value })} />
                  </div>
                  <div className="space-y-2">
                    <Label>Período de Carga</Label>
                    <Input value={selectedBorrador?.periodo || ''} onChange={(e) => updateBorrador(selectedBorrador!.id, { periodo: e.target.value })} />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Proveedor (Razón Social)</Label>
                  <Input value={selectedBorrador?.razonSocial || ''} onChange={(e) => updateBorrador(selectedBorrador!.id, { razonSocial: e.target.value })} />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>CUIT</Label>
                    <Input value={selectedBorrador?.cuitProveedor || ''} onChange={(e) => updateBorrador(selectedBorrador!.id, { cuitProveedor: e.target.value })} />
                  </div>
                  <div className="space-y-2">
                    <Label>Tipo Comprobante</Label>
                    <Input value={selectedBorrador?.tipoComprobante || ''} onChange={(e) => updateBorrador(selectedBorrador!.id, { tipoComprobante: e.target.value })} />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Punto de Venta</Label>
                    <Input value={selectedBorrador?.puntoVenta || ''} onChange={(e) => updateBorrador(selectedBorrador!.id, { puntoVenta: e.target.value })} />
                  </div>
                  <div className="space-y-2">
                    <Label>Número</Label>
                    <Input value={selectedBorrador?.numero || ''} onChange={(e) => updateBorrador(selectedBorrador!.id, { numero: e.target.value })} />
                  </div>
                </div>

                <div className="p-4 border rounded-lg bg-accent/20 space-y-4">
                  <Label className="text-lg font-bold flex items-center gap-2">
                    <BrainCircuit className="h-5 w-5 text-blue-600" /> Imputación Contable
                  </Label>
                  <Combobox 
                    options={accounts.map(a => ({ value: a.codigo, label: `${a.codigo} - ${a.nombre}` }))}
                    value={selectedBorrador?.cuentaSugerida?.codigo || ''}
                    onChange={(val) => {
                      const acc = accounts.find(a => a.codigo === val);
                      if(acc) updateBorrador(selectedBorrador!.id, { cuentaSugerida: { codigo: acc.codigo, nombre: acc.nombre }});
                    }}
                    placeholder="Seleccionar cuenta..."
                  />
                  <p className="text-xs text-muted-foreground flex items-center gap-1">
                    <Info className="h-3 w-3" /> Al confirmar, el sistema aprenderá esta relación para este proveedor y conceptos.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-4 border-t pt-4">
                  <div className="space-y-2"><Label>Neto Gravado</Label><Input type="number" value={selectedBorrador?.totalNeto || 0} onChange={(e) => updateBorrador(selectedBorrador!.id, { totalNeto: Number(e.target.value) })} /></div>
                  <div className="space-y-2"><Label>IVA</Label><Input type="number" value={selectedBorrador?.totalIva || 0} onChange={(e) => updateBorrador(selectedBorrador!.id, { totalIva: Number(e.target.value) })} /></div>
                  <div className="space-y-2"><Label>Percepciones</Label><Input type="number" value={selectedBorrador?.totalPercepciones || 0} onChange={(e) => updateBorrador(selectedBorrador!.id, { totalPercepciones: Number(e.target.value) })} /></div>
                  <div className="space-y-2"><Label className="text-primary font-bold">Total</Label><Input type="number" className="font-bold border-primary" value={selectedBorrador?.totalComprobante || 0} onChange={(e) => updateBorrador(selectedBorrador!.id, { totalComprobante: Number(e.target.value) })} /></div>
                </div>
              </div>
            </ScrollArea>
          </div>

          <DialogFooter className="mt-4 border-t pt-4">
            <Button variant="outline" onClick={() => setSelectedBorrador(null)}>Cerrar</Button>
            <Button onClick={() => { handleConfirmar(selectedBorrador!); setSelectedBorrador(null); }}>
              <CheckCircle2 className="mr-2 h-4 w-4" /> Confirmar y Aprender
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
