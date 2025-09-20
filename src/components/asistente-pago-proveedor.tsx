
"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { collection, query, where, getDocs, doc, writeBatch, Timestamp, getDoc, documentId } from "firebase/firestore";
import { useCompany } from "@/context/company-context";
import { getFirebaseInstances } from "@/lib/firebase";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableFooter } from "@/components/ui/table";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/hooks/use-toast";
import Loader from "@/components/loader";
import { format, startOfMonth, endOfMonth, isWithinInterval } from "date-fns";
import { CurrencyInput } from "./currency-input";
import { useForm, useFieldArray, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CalendarIcon, PlusCircle, Trash2, HelpCircle, FileText, Banknote } from "lucide-react";
import { cn } from "@/lib/utils";
import { Input } from "./ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Combobox } from "./ui/combobox";
import { Label } from "@/components/ui/label";
import { Calendar } from "@/components/ui/calendar";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import jsPDF from "jspdf";
import "jspdf-autotable";

import type { Proveedor } from "@/components/proveedor-form-dialog";
import type { MedioFinanciero } from "@/components/medio-financiero-form-dialog";
import type { Ejercicio } from "@/components/ejercicio-form-dialog";
import { fetchDocsInBatches } from "@/lib/utils";
import { RetencionGanancias } from "./retencion-ganancias-form-dialog";
import { ChequeTercerosDialog, ChequeTercero } from "./cheque-terceros-dialog";
import { Retencion } from "./retencion-form-dialog";


// Types
type FacturaPendiente = {
  id: string;
  numero: string;
  fecha: Timestamp;
  totalComprobante: number;
  totalGravado: number;
  Aplicacion: number;
};

type PagoAnterior = {
    id: string;
    fecha: Date;
    baseImponible: number;
};

type DatosEmpresa = {
    nombre?: string;
    cuit?: string;
    domicilio?: string;
    localidad?: string;
    provincia?: string;
};

// Zod Schemas
const proveedorSchemaRef = z.object({ id: z.string(), nombre: z.string(), cuit: z.string() });
const medioFinancieroSchemaRef = z.object({ id: z.string(), nombre: z.string(), tipo: z.string(), codigo: z.number() }).optional();
const bancos = ["Nacion", "Provincia", "Macro", "Credicoop", "Otro"];

const detallePagoSchema = z.object({
  idDetalleFondo: z.string().optional(), // To link to the original Cheque Tercero
  cuenta: medioFinancieroSchemaRef,
  importe: z.coerce.number().positive("El importe debe ser mayor a 0."),
  chequePropio: z.string().optional(),
  banco: z.string().optional(),
  fechaVto: z.date().optional(),
});

const pagoSchemaBase = z.object({
  proveedor: proveedorSchemaRef.nullable().refine(val => val !== null, "Debe seleccionar un proveedor"),
  fecha: z.date({ required_error: "La fecha es requerida" }),
  descripcionGeneral: z.string().max(50, "Máximo 50 caracteres.").optional(),
  detalles: z.array(detallePagoSchema).min(1, "Debe haber al menos un instrumento de pago"),
});

// Main Component
interface AsistentePagoProveedorProps {
  proveedorId: string;
  onFinish: () => void;
}

export function AsistentePagoProveedor({ proveedorId, onFinish }: AsistentePagoProveedorProps) {
  const { toast } = useToast();
  const { company } = useCompany();
  const [proveedor, setProveedor] = useState<Proveedor | null>(null);
  const [facturas, setFacturas] = useState<FacturaPendiente[]>([]);
  
  const [loading, setLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [activeEjercicio, setActiveEjercicio] = useState<Ejercicio | null>(null);
  const [datosEmpresa, setDatosEmpresa] = useState<DatosEmpresa | null>(null);
  
  const [ultimoRecibo, setUltimoRecibo] = useState(0);

  const [selectedFacturas, setSelectedFacturas] = useState<Record<string, { monto: number }>>({});
  
  const [mediosPago, setMediosPago] = useState<MedioFinanciero[]>([]);
  const [retencionesGananciasData, setRetencionesGananciasData] = useState<RetencionGanancias[]>([]);
  const [retencionesGenerales, setRetencionesGenerales] = useState<Retencion[]>([]);


  const [pagosAnterioresMes, setPagosAnterioresMes] = useState<PagoAnterior[]>([]);
  const [adelanto, setAdelanto] = useState({ activo: false, monto: 0 });
  
  const [isAgenteRetencionIIBB, setIsAgenteRetencionIIBB] = useState(false);
  const [calcularRetencionIIBB, setCalcularRetencionIIBB] = useState(true);
  const [calcularRetencionesGanancias, setCalcularRetencionesGanancias] = useState(false);
  const [retencionesCalculadas, setRetencionesCalculadas] = useState({ iibb: 0, ganancias: 0 });
  const [periodosDeduccion, setPeriodosDeduccion] = useState(1);

  const [showGananciasHelp, setShowGananciasHelp] = useState(false);
  const [showAsistenteDialog, setShowAsistenteDialog] = useState(false);
  const [isChequeDialogOpen, setIsChequeDialogOpen] = useState(false);


  // Form setup
  const pagoSchema = useMemo(() => {
    return pagoSchemaBase.refine(
      (data) => {
        if (!activeEjercicio) return false;
        return data.fecha >= activeEjercicio.fechaInicio && data.fecha <= activeEjercicio.fechaCierre;
      }, { message: `La fecha debe estar entre ${activeEjercicio ? format(activeEjercicio.fechaInicio, 'dd/MM/yyyy') : ''} y ${activeEjercicio ? format(activeEjercicio.fechaCierre, 'dd/MM/yyyy') : ''}.`, path: ["fecha"] }
    );
  }, [activeEjercicio]);

  const form = useForm<z.infer<typeof pagoSchema>>({
    resolver: zodResolver(pagoSchema),
    defaultValues: { fecha: new Date(), detalles: [{ importe: 0 }] },
    mode: "onChange"
  });

  const { fields: detalleFields, append: appendDetalle, remove: removeDetalle } = useFieldArray({ control: form.control, name: "detalles" });

 const fetchPagosAnteriores = useCallback(async () => {
    if (!company || !proveedorId) return [];
    const { db } = getFirebaseInstances(company);
    const ahora = new Date();
    const inicioMes = startOfMonth(ahora);
    const finMes = endOfMonth(ahora);

    const q = query(
        collection(db, "ReciboPago"),
        where("proveedorId", "==", proveedorId),
    );
    const recibosSnap = await getDocs(q);
    
    const recibosDelMesDocs = recibosSnap.docs.filter(doc => {
        const fechaRecibo = (doc.data().fecha as Timestamp).toDate();
        return isWithinInterval(fechaRecibo, { start: inicioMes, end: finMes });
    });


    if (recibosDelMesDocs.length === 0) return [];
    
    const aplicacionPromises = recibosDelMesDocs.map(reciboDoc => 
        getDocs(query(collection(db, "aplicacionesPago"), where("reciboId", "==", reciboDoc.id)))
    );
    const aplicacionesSnaps = await Promise.all(aplicacionPromises);
    
    const allFacturaIds = aplicacionesSnaps.flatMap(snap => 
        snap.docs.map(d => d.data().facturaId)
    );

    if (allFacturaIds.length === 0) return [];
    
    const facturasAnterioresDocs = await fetchDocsInBatches([...new Set(allFacturaIds)], "ComprobanteCompra", documentId(), db);
    const facturasMap = new Map(facturasAnterioresDocs.map(doc => [doc.id, doc.data()]));

    const pagosDelMes: PagoAnterior[] = [];
    recibosDelMesDocs.forEach((reciboDoc, index) => {
        const aplicaciones = aplicacionesSnaps[index];
        const baseImponibleRecibo = aplicaciones.docs.reduce((sum, appDoc) => {
            const facturaData = facturasMap.get(appDoc.data().facturaId);
            return sum + (facturaData?.totalGravado || 0);
        }, 0);

        if (baseImponibleRecibo > 0) {
            pagosDelMes.push({
                id: reciboDoc.id,
                fecha: (reciboDoc.data().fecha as Timestamp).toDate(),
                baseImponible: baseImponibleRecibo,
            });
        }
    });

    return pagosDelMes;
}, [company, proveedorId]);


  const fetchData = useCallback(async () => {
    if (!company || !proveedorId) return;
    const { db } = getFirebaseInstances(company);

    setLoading(true);
    try {
      const [
        provSnap, facturasSnap, ejSnap, mediosSnap, numConfigSnap, retConfigSnap, retGananciasSnap, empresaSnap, retGenSnap
      ] = await Promise.all([
        getDoc(doc(db, "proveedores", proveedorId)),
        getDocs(query(collection(db, "ComprobanteCompra"), where("proveedorId", "==", proveedorId))),
        getDocs(query(collection(db, "ejercicios"), where("activado", "==", true))),
        getDocs(collection(db, "mediosFinancieros")),
        getDoc(doc(db, "configuracion", "numeracion")),
        getDoc(doc(db, "configuracion", "retencionesConfig")),
        getDocs(collection(db, "retencionesGanancias")),
        getDoc(doc(db, "configuracion", "datosEmpresa")),
        getDocs(collection(db, "retenciones")),
      ]);
      
      if (provSnap.exists()) {
        const provData = { id: provSnap.id, ...provSnap.data() } as Proveedor;
        setProveedor(provData);
        form.setValue("proveedor", { id: provData.id, nombre: provData.nombre, cuit: provData.cuit });
      }
      
      const facturasList: FacturaPendiente[] = [];
      facturasSnap.forEach(doc => {
          const data = doc.data() as Omit<FacturaPendiente, 'id'>;
          if (data.totalComprobante > (data.Aplicacion || 0)) {
              facturasList.push({ id: doc.id, ...data });
          }
      });
      setFacturas(facturasList.sort((a,b) => a.fecha.toMillis() - b.fecha.toMillis()));

      if (!ejSnap.empty) {
          const ejData = ejSnap.docs[0].data();
          setActiveEjercicio({ ...ejData, fechaInicio: ejData.fechaInicio.toDate(), fechaCierre: ejData.fechaCierre.toDate() } as Ejercicio);
      }
      
      if (retConfigSnap.exists()) {
          setIsAgenteRetencionIIBB(retConfigSnap.data().obligadoARetenerIIBB || false);
          setCalcularRetencionIIBB(retConfigSnap.data().obligadoARetenerIIBB || false);
      }
      
      if(empresaSnap.exists()) {
        setDatosEmpresa(empresaSnap.data() as DatosEmpresa);
      }

      if (numConfigSnap.exists()) setUltimoRecibo(numConfigSnap.data().ultimoReciboCompra || 0);

      setMediosPago(mediosSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as MedioFinanciero)).sort((a,b)=>a.codigo - b.codigo));
      setRetencionesGananciasData(retGananciasSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as RetencionGanancias)));
      setRetencionesGenerales(retGenSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Retencion)));
      
      const pagosAnteriores = await fetchPagosAnteriores();
      setPagosAnterioresMes(pagosAnteriores);

    } catch (error) {
      console.error("Error fetching data: ", error);
      toast({ title: "Error", description: "No se pudieron cargar los datos necesarios.", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [proveedorId, company, toast, form, fetchPagosAnteriores]);


  useEffect(() => {
    fetchData();
  }, [fetchData]);
  
 const baseImponiblePagoActual = useMemo(() => {
    const totalGravadoFacturas = Object.keys(selectedFacturas).reduce((sum, id) => {
        const factura = facturas.find(f => f.id === id);
        if (!factura) return sum;
        
        const pendiente = factura.totalComprobante - (factura.Aplicacion || 0);
        const montoSeleccionado = selectedFacturas[id].monto;
        
        const montoAConsiderar = Math.min(montoSeleccionado, pendiente);

        const proporcion = factura.totalComprobante > 0 ? montoAConsiderar / factura.totalComprobante : 0;
        
        return sum + (factura.totalGravado * proporcion);
    }, 0);
    
    const montoAdelanto = adelanto.activo ? adelanto.monto : 0;
    
    return totalGravadoFacturas + montoAdelanto;
}, [selectedFacturas, facturas, adelanto]);

  
  const pagosAnterioresAcumulados = useMemo(() => {
      return pagosAnterioresMes.reduce((sum, p) => sum + p.baseImponible, 0);
  }, [pagosAnterioresMes]);

  const calcularYActualizarRetenciones = useCallback(() => {
    if (!proveedor) {
        setRetencionesCalculadas({ iibb: 0, ganancias: 0 });
        return;
    }

    let retencionIIBB = 0;
    if (isAgenteRetencionIIBB && calcularRetencionIIBB && proveedor.retencionIIBB) {
        const alicuotaIIBB = proveedor.retencionIIBB / 100;
        retencionIIBB = baseImponiblePagoActual * alicuotaIIBB;
    }

    let retencionGanancias = 0;
    if (calcularRetencionesGanancias) {
        const regimen = retencionesGananciasData.find(r => r.codigo === proveedor.retencionGanancias);
        if (regimen) {
            const montoNoSujetoTotal = regimen.montoNoSujeto * periodosDeduccion;
            const excedentePrevio = pagosAnterioresAcumulados - montoNoSujetoTotal;
            let baseSujetaARetencionActual;

            if (excedentePrevio >= 0) {
                baseSujetaARetencionActual = baseImponiblePagoActual;
            } else {
                baseSujetaARetencionActual = baseImponiblePagoActual + excedentePrevio;
            }
            
            if (baseSujetaARetencionActual > 0) {
                const alicuota = regimen.inscripto / 100;
                retencionGanancias = baseSujetaARetencionActual * alicuota;
            }
        } else {
             toast({ title: "Advertencia", description: "El proveedor no tiene un régimen de retención de ganancias configurado.", variant: "default" });
        }
    }
    
    setRetencionesCalculadas({
        iibb: retencionIIBB > 0 ? retencionIIBB : 0,
        ganancias: retencionGanancias > 0 ? retencionGanancias : 0,
    });
}, [
    proveedor, 
    baseImponiblePagoActual, 
    pagosAnterioresAcumulados, 
    retencionesGananciasData, 
    periodosDeduccion, 
    isAgenteRetencionIIBB, 
    calcularRetencionIIBB, 
    calcularRetencionesGanancias,
    toast
]);


  useEffect(() => {
     calcularYActualizarRetenciones();
  }, [calcularYActualizarRetenciones]);


  const totalAPagar = useMemo(() => {
    const totalFacturas = Object.values(selectedFacturas).reduce((sum, f) => sum + f.monto, 0);
    const totalAdelanto = adelanto.activo ? adelanto.monto : 0;
    return totalFacturas + totalAdelanto;
  }, [selectedFacturas, adelanto]);

  const totalInstrumentos = form.watch("detalles").reduce((sum, d) => sum + (d.importe || 0), 0);
  
  const netoAPagar = totalAPagar - retencionesCalculadas.ganancias - retencionesCalculadas.iibb;

  const handleFacturaSelect = (id: string, checked: boolean) => {
    const factura = facturas.find(f => f.id === id);
    if (!factura) return;
    
    setSelectedFacturas(prev => {
      const newSelected = { ...prev };
      if (checked) {
        newSelected[id] = { monto: factura.totalComprobante - (factura.Aplicacion || 0) };
      } else {
        delete newSelected[id];
      }
      return newSelected;
    });
  };

  const handleFacturaAmountChange = (id: string, newAmount: number) => {
    const factura = facturas.find(f => f.id === id);
    if (!factura) return;
    const maxAmount = factura.totalComprobante - (factura.Aplicacion || 0);
    const finalAmount = Math.min(Math.max(0, newAmount), maxAmount);

    setSelectedFacturas(prev => ({
      ...prev,
      [id]: { ...prev[id], monto: finalAmount }
    }));
  };

  const handleSelectCheques = (cheques: ChequeTercero[]) => {
    const medioCheque = mediosPago.find(m => m.tipo === 'Cheque Terc.');
    if (!medioCheque) {
        toast({ title: "Error de Configuración", description: "No se encontró un medio financiero de tipo 'Cheque Terc.'", variant: "destructive"});
        return;
    }

    cheques.forEach(cheque => {
        appendDetalle({
            idDetalleFondo: cheque.id,
            cuenta: { id: medioCheque.id!, nombre: medioCheque.nombre, codigo: medioCheque.codigo, tipo: medioCheque.tipo },
            importe: cheque.importe,
            chequePropio: cheque.numeroCheque,
            banco: cheque.banco,
            fechaVto: cheque.fechaVto instanceof Timestamp ? cheque.fechaVto.toDate() : cheque.fechaVto,
        })
    });
  };

  async function onSubmit(data: z.infer<typeof pagoSchema>) {
    if (!company || !proveedor) return;
    const { db } = getFirebaseInstances(company);
    setIsSaving(true);
    
    if (Math.abs(totalInstrumentos - netoAPagar) > 0.01) {
        toast({ title: "Error de Validación", description: "El total de instrumentos no coincide con el neto a pagar.", variant: "destructive" });
        setIsSaving(false);
        return;
    }

    const nuevoNumeroRecibo = ultimoRecibo + 1;
    const [mes, anio] = format(data.fecha, 'MM/yyyy').split('/');
    
    try {
        const batch = writeBatch(db);
        
        const reciboRef = doc(collection(db, "ReciboPago"));
        batch.set(reciboRef, {
            proveedorId: proveedor.id,
            proveedorCuit: proveedor.cuit,
            proveedorNombre: proveedor.nombre,
            numero: nuevoNumeroRecibo,
            fecha: Timestamp.fromDate(data.fecha),
            periodoContable: `${anio}/${mes}`,
            total: totalAPagar,
            Aplicacion: totalAPagar - (adelanto.activo ? adelanto.monto : 0),
            descripcionGeneral: data.descripcionGeneral || `Pago a ${proveedor.nombre}`,
            createdAt: Timestamp.now(),
            contabilizado: false,
            idComprobanteContable: null,
        });
        
        data.detalles.forEach(detalle => {
            if(detalle.importe > 0 && detalle.cuenta) {
                const detalleRef = doc(collection(db, "DetallePago"));
                batch.set(detalleRef, {
                    reciboId: reciboRef.id,
                    medioFinancieroId: detalle.cuenta.id,
                    importe: -detalle.importe, // Pagos son negativos
                    numeroCheque: detalle.chequePropio || null,
                    banco: detalle.banco || null,
                    fechaVto: detalle.fechaVto ? Timestamp.fromDate(detalle.fechaVto) : null,
                });
            }
        });
        
        Object.entries(selectedFacturas).forEach(([facturaId, { monto }]) => {
            const factura = facturas.find(f => f.id === facturaId)!;
            const facturaRef = doc(db, "ComprobanteCompra", facturaId);
            batch.update(facturaRef, { Aplicacion: (factura.Aplicacion || 0) + monto });

            const aplicacionRef = doc(collection(db, "aplicacionesPago"));
             batch.set(aplicacionRef, {
                fecha: Timestamp.fromDate(data.fecha),
                reciboId: reciboRef.id,
                facturaId: facturaId,
                monto: monto,
                proveedorId: proveedorId,
            });
        });
        
        if (retencionesCalculadas.ganancias > 0) {
            const retencionGananciasDoc = retencionesGananciasData.find(r => r.codigo === proveedor.retencionGanancias);
            if (retencionGananciasDoc?.id) {
                const retRef = doc(collection(db, "RetencionPago"));
                batch.set(retRef, { pagoId: reciboRef.id, retencionId: retencionGananciasDoc.id, importe: retencionesCalculadas.ganancias });
            }
        }
        
        if (retencionesCalculadas.iibb > 0) {
            const retencionIIBBDoc = retencionesGenerales.find(r => r.nombre.toLowerCase().includes('iibb'));
            if (retencionIIBBDoc?.id) {
                const retRef = doc(collection(db, "RetencionPago"));
                batch.set(retRef, { pagoId: reciboRef.id, retencionId: retencionIIBBDoc.id, importe: retencionesCalculadas.iibb });
            }
        }


        const configRef = doc(db, "configuracion", "numeracion");
        batch.update(configRef, { ultimoReciboCompra: nuevoNumeroRecibo });
        
        await batch.commit();

        toast({ title: "Éxito", description: `El pago N° ${String(nuevoNumeroRecibo).padStart(8, '0')} ha sido guardado.` });
        setShowAsistenteDialog(true);
        setUltimoRecibo(nuevoNumeroRecibo);


    } catch (error) {
        console.error("Error saving payment:", error);
        toast({ title: "Error al Guardar", description: "No se pudo guardar el pago.", variant: "destructive" });
    } finally {
        setIsSaving(false);
    }
  }
  
  const handlePrintIIBB = () => {
    if (!proveedor || !datosEmpresa) return;
    
    const docPdf = new jsPDF();
    docPdf.setFontSize(16);
    docPdf.text("Certificado de Retención", 105, 20, { align: 'center' });
    docPdf.setFontSize(10);
    docPdf.text(`Fecha: ${format(form.getValues('fecha'), 'dd/MM/yyyy')}`, 190, 20, { align: 'right' });
    docPdf.text(`Comprobante Nro: ${String(ultimoRecibo + 1).padStart(8, '0')}`, 190, 25, { align: 'right' });
    docPdf.setFontSize(12);
    docPdf.text("Agente de Retención", 14, 40);
    docPdf.setFontSize(10);
    docPdf.text(`Razón Social: ${datosEmpresa.nombre || ''}`, 14, 48);
    docPdf.text(`CUIT: ${datosEmpresa.cuit || ''}`, 14, 53);
    docPdf.text(`Domicilio: ${datosEmpresa.domicilio || ''} - ${datosEmpresa.localidad || ''}`, 14, 58);
    docPdf.setFontSize(12);
    docPdf.text("Sujeto Retenido", 105, 40);
    docPdf.setFontSize(10);
    docPdf.text(`Razón Social: ${proveedor.nombre}`, 105, 48);
    docPdf.text(`CUIT: ${proveedor.cuit}`, 105, 53);
    docPdf.text(`Domicilio: ${proveedor.domicilio} - ${proveedor.localidad}, ${proveedor.provincia}`, 105, 58);
    docPdf.setLineWidth(0.5);
    docPdf.line(14, 65, 196, 65);
    docPdf.setFontSize(10);
    docPdf.text(`En nuestro carácter de Agentes de Retención de Ingresos Brutos, dejamos constancia que hemos retenido la suma de ${retencionesCalculadas.iibb.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}.`, 14, 75, { maxWidth: 182 });
    docPdf.setFontSize(12);
    docPdf.text(`TOTAL RETENIDO: ${retencionesCalculadas.iibb.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}`, 196, 100, { align: 'right' });
    docPdf.save(`retencion-iibb-${proveedor.cuit}-${ultimoRecibo + 1}.pdf`);
  };

  const handlePrintGanancias = () => {
    if(!proveedor) return;
    const docPdf = new jsPDF();
    docPdf.text("Detalle de Retención de Ganancias", 14, 16);
    docPdf.setFontSize(10);
    docPdf.text(`Proveedor: ${proveedor.nombre}`, 14, 22);
    docPdf.text(`Fecha: ${format(form.getValues('fecha'), 'dd/MM/yyyy')}`, 14, 28);
    
    const regimen = retencionesGananciasData.find(r => r.codigo === proveedor.retencionGanancias);

    (docPdf as any).autoTable({
        head: [['Concepto', 'Importe']],
        body: [
            ['Base Imponible Pago Actual', baseImponiblePagoActual.toLocaleString('es-AR', {style: 'currency', currency: 'ARS'})],
            ['Pagos Anteriores en el Mes', pagosAnterioresAcumulados.toLocaleString('es-AR', {style: 'currency', currency: 'ARS'})],
            ['Base Acumulada del Mes', (baseImponiblePagoActual + pagosAnterioresAcumulados).toLocaleString('es-AR', {style: 'currency', currency: 'ARS'})],
            [`Monto No Sujeto a Retención (${periodosDeduccion} período/s)`, `-${((regimen?.montoNoSujeto || 0) * periodosDeduccion).toLocaleString('es-AR', {style: 'currency', currency: 'ARS'})}`],
            ['Alícuota Aplicada', `${regimen?.inscripto || 0}%`],
        ],
        foot: [['TOTAL RETENIDO', retencionesCalculadas.ganancias.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })]],
        startY: 35,
        footStyles: { fillColor: [22, 163, 74], textColor: 255, fontStyle: 'bold' }
    });

    docPdf.save(`retencion-ganancias-${proveedor.cuit}-${ultimoRecibo + 1}.pdf`);
};

  if (loading) return <Loader />;

  return (
    <>
    <div className="flex flex-1 flex-col gap-4 mt-4">
        <Form {...form}>
         <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
            <Card>
                <CardHeader><CardTitle>1. Seleccionar Facturas a Pagar</CardTitle></CardHeader>
                <CardContent>
                    <Table>
                        <TableHeader><TableRow>
                            <TableHead className="w-[50px]">Pagar</TableHead>
                            <TableHead className="w-[180px]">Monto a Pagar</TableHead>
                            <TableHead>Pendiente</TableHead>
                            <TableHead>Fecha</TableHead>
                            <TableHead>Número</TableHead>
                            <TableHead>Total</TableHead>
                        </TableRow></TableHeader>
                        <TableBody>
                            {facturas.length > 0 ? facturas.map(f => (
                                <TableRow key={f.id}>
                                <TableCell><Checkbox checked={!!selectedFacturas[f.id]} onCheckedChange={(checked) => handleFacturaSelect(f.id, !!checked)} /></TableCell>
                                <TableCell><CurrencyInput value={selectedFacturas[f.id]?.monto || 0} onChange={(val) => handleFacturaAmountChange(f.id, val)} disabled={!selectedFacturas[f.id]} /></TableCell>
                                <TableCell>{(f.totalComprobante - (f.Aplicacion || 0)).toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</TableCell>
                                <TableCell>{format(f.fecha.toDate(), 'dd/MM/yyyy')}</TableCell>
                                <TableCell>{f.numero}</TableCell>
                                <TableCell>{f.totalComprobante.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</TableCell>
                                </TableRow>
                            )) : <TableRow><TableCell colSpan={6} className="h-24 text-center">No hay facturas pendientes.</TableCell></TableRow>}
                        </TableBody>
                         <TableFooter>
                            <TableRow>
                                <TableCell>
                                    <Checkbox id="adelanto-check" checked={adelanto.activo} onCheckedChange={(checked) => setAdelanto(prev => ({...prev, activo: !!checked}))} />
                                </TableCell>
                                <TableCell>
                                    <CurrencyInput value={adelanto.monto} onChange={(monto) => setAdelanto(prev => ({...prev, monto}))} disabled={!adelanto.activo}/>
                                </TableCell>
                                <TableCell colSpan={4} className="text-left">
                                    <Label htmlFor="adelanto-check" className="font-semibold text-base">Adelanto a Proveedor</Label>
                                </TableCell>
                            </TableRow>
                        </TableFooter>
                    </Table>
                </CardContent>
            </Card>

            {totalAPagar > 0 && (
                <div className="space-y-6">
                    <Card>
                        <CardHeader><CardTitle>2. Instrumentos de Pago</CardTitle></CardHeader>
                        <CardContent>
                            <Table>
                                <TableHeader><TableRow><TableHead>Cuenta</TableHead><TableHead>Importe</TableHead><TableHead><span className="sr-only">Del</span></TableHead></TableRow></TableHeader>
                                <TableBody>
                                {detalleFields.map((field, index) => {
                                    const selectedCuenta = form.watch(`detalles.${index}.cuenta`);
                                    const tipo = selectedCuenta?.tipo;
                                    const showExtendedFields = tipo === "Banco";
                                    const isChequeTercero = tipo === "Cheque Terc.";
                                    return (
                                        <React.Fragment key={field.id}>
                                            <TableRow>
                                                <TableCell className="pb-0">
                                                    <Controller name={`detalles.${index}.cuenta`} control={form.control} render={({ field }) => (
                                                        <Combobox options={mediosPago.map(m => ({ value: m.id!, label: `${m.codigo} - ${m.nombre}` }))} value={field.value?.id} onChange={(id) => { const s = mediosPago.find(m => m.id === id); field.onChange(s ? { id: s.id!, nombre: s.nombre, codigo: s.codigo, tipo: s.tipo } : undefined); }} placeholder="Medio de pago..." notfoundtext="No encontrado" disabled={loading || !!form.watch(`detalles.${index}.idDetalleFondo`)} />
                                                    )} />
                                                </TableCell>
                                                <TableCell className="pb-0">
                                                    {isChequeTercero ? (
                                                        <div className="flex gap-2 items-center">
                                                            <CurrencyInput value={form.watch(`detalles.${index}.importe`)} onChange={(v) => form.setValue(`detalles.${index}.importe`, v)} disabled={!!form.watch(`detalles.${index}.idDetalleFondo`)} />
                                                            <Button type="button" variant="outline" size="icon" onClick={() => setIsChequeDialogOpen(true)}><Banknote className="h-4 w-4" /></Button>
                                                        </div>
                                                    ) : (
                                                        <Controller name={`detalles.${index}.importe`} control={form.control} render={({ field }) => <CurrencyInput value={field.value} onChange={field.onChange} />} />
                                                    )}
                                                </TableCell>
                                                <TableCell className="pb-0"><Button type="button" variant="ghost" size="icon" onClick={() => removeDetalle(index)} disabled={detalleFields.length <= 1}><Trash2 className="h-4 w-4 text-destructive" /></Button></TableCell>
                                            </TableRow>
                                            {showExtendedFields && (
                                                <TableRow>
                                                    <TableCell colSpan={3} className="pt-2">
                                                        <div className="grid grid-cols-3 gap-2">
                                                            <Controller name={`detalles.${index}.chequePropio`} control={form.control} render={({ field }) => <Input {...field} value={field.value ?? ''} placeholder="Cheque Propio Nro..." /> } />
                                                            <Controller name={`detalles.${index}.banco`} control={form.control} render={({ field }) => (<Select onValueChange={field.onChange} value={field.value}><SelectTrigger><SelectValue placeholder="Banco..." /></SelectTrigger><SelectContent>{bancos.map(b => <SelectItem key={b} value={b}>{b}</SelectItem>)}</SelectContent></Select>)} />
                                                            <Controller name={`detalles.${index}.fechaVto`} control={form.control} render={({ field }) => (<Popover><PopoverTrigger asChild><Button variant={"outline"} className={cn("w-full justify-start text-left font-normal", !field.value && "text-muted-foreground")}><CalendarIcon className="mr-2 h-4 w-4" />{field.value ? format(field.value, "dd/MM/yyyy") : <span>Vto...</span>}</Button></PopoverTrigger><PopoverContent className="w-auto p-0"><Calendar mode="single" selected={field.value} onSelect={field.onChange} initialFocus /></PopoverContent></Popover>)} />
                                                        </div>
                                                    </TableCell>
                                                </TableRow>
                                            )}
                                        </React.Fragment>
                                )})}
                                </TableBody>
                            </Table>
                            <Button type="button" variant="outline" size="sm" className="mt-2" onClick={() => appendDetalle({ importe: 0 })}><PlusCircle className="mr-2 h-4 w-4" /> Agregar</Button>
                        </CardContent>
                    </Card>

                    <Card>
                         <CardHeader><CardTitle>3. Resumen del Pago</CardTitle></CardHeader>
                         <CardContent className="space-y-4 text-lg">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <FormField control={form.control} name="fecha" render={({ field }) => (<FormItem className="flex flex-col"><FormLabel className="text-sm">Fecha</FormLabel><Popover><PopoverTrigger asChild><Button variant={"outline"} className={cn("justify-start text-left font-normal", !field.value && "text-muted-foreground")}><CalendarIcon className="mr-2 h-4 w-4" />{field.value ? format(field.value, "dd/MM/yyyy") : <span>Seleccionar</span>}</Button></PopoverTrigger><PopoverContent className="w-auto p-0"><Calendar mode="single" selected={field.value} onSelect={field.onChange} disabled={(date) => (activeEjercicio && (date < activeEjercicio.fechaInicio || date > activeEjercicio.fechaCierre)) || false} initialFocus /></PopoverContent></Popover><FormMessage /></FormItem>)} />
                                <FormItem><FormLabel className="text-sm">Número de Recibo</FormLabel><Input readOnly disabled value={String(ultimoRecibo + 1).padStart(8, '0')} className="font-mono text-base" /></FormItem>
                            </div>
                            <div className="flex justify-between items-center font-medium border-t pt-4"><FormLabel className="text-sm">Total a Pagar:</FormLabel><span>{(totalAPagar || 0).toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</span></div>
                            {isAgenteRetencionIIBB && (
                                <div className="flex items-center justify-between font-medium">
                                    <div className="flex items-center gap-2">
                                        <Checkbox id="retenciones-iibb" checked={calcularRetencionIIBB} onCheckedChange={(checked) => setCalcularRetencionIIBB(!!checked)} />
                                        <Label htmlFor="retenciones-iibb" className="text-sm text-destructive flex items-center gap-1">
                                            Retención IIBB:
                                        </Label>
                                    </div>
                                    <div className="flex items-center gap-1">
                                      <Button variant="ghost" size="icon" type="button" className="h-6 w-6 text-destructive" onClick={handlePrintIIBB} disabled={retencionesCalculadas.iibb <= 0}>
                                        <FileText className="h-4 w-4"/>
                                      </Button>
                                      <span className="text-destructive">{(retencionesCalculadas.iibb || 0).toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</span>
                                    </div>
                                </div>
                            )}
                            <div className="flex items-center justify-between font-medium">
                                <div className="flex items-center gap-2">
                                    <Checkbox id="retenciones-ganancias" checked={calcularRetencionesGanancias} onCheckedChange={(checked) => setCalcularRetencionesGanancias(!!checked)} />
                                    <Label htmlFor="retenciones-ganancias" className="text-sm text-destructive flex items-center gap-1">
                                        Retención Ganancias:
                                    </Label>
                                </div>
                                 <div className="flex items-center gap-1">
                                    <Input 
                                      type="number" 
                                      className="h-7 w-14 text-center text-sm" 
                                      value={periodosDeduccion}
                                      onChange={(e) => setPeriodosDeduccion(Number(e.target.value))}
                                      disabled={!calcularRetencionesGanancias}
                                      min={1}
                                      max={99}
                                    />
                                    <Button variant="ghost" size="icon" type="button" className="h-5 w-5" onClick={() => setShowGananciasHelp(true)} disabled={!calcularRetencionesGanancias}>
                                        <HelpCircle className="h-4 w-4" />
                                    </Button>
                                    <Button variant="ghost" size="icon" type="button" className="h-6 w-6 text-destructive" onClick={handlePrintGanancias} disabled={retencionesCalculadas.ganancias <= 0}>
                                        <FileText className="h-4 w-4"/>
                                      </Button>
                                    <span className="text-destructive">{(retencionesCalculadas.ganancias || 0).toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</span>
                                </div>
                            </div>
                            <div className="flex justify-between items-center font-bold text-xl border-t pt-4 mt-4"><FormLabel>NETO A PAGAR:</FormLabel><span>{(netoAPagar || 0).toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</span></div>
                             <div className={cn("flex justify-between items-center font-bold text-xl pt-4 border-t", {
                                "text-destructive": Math.abs(totalInstrumentos - netoAPagar) > 0.01,
                                "text-green-600": Math.abs(totalInstrumentos - netoAPagar) < 0.01,
                            })}>
                                <FormLabel>Total Instrumentos:</FormLabel><span>{totalInstrumentos.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</span>
                            </div>
                         </CardContent>
                         <CardFooter>
                            <Button type="submit" loading={isSaving || loading} disabled={!activeEjercicio || Math.abs(totalInstrumentos - netoAPagar) > 0.01} className="w-full">Confirmar y Guardar Pago</Button>
                        </CardFooter>
                    </Card>
                </div>
            )}
         </form>
        </Form>
    </div>
     <ChequeTercerosDialog
        open={isChequeDialogOpen}
        onOpenChange={setIsChequeDialogOpen}
        onSelectCheques={handleSelectCheques}
        montoMaximo={netoAPagar - totalInstrumentos}
    />
    <AlertDialog open={showAsistenteDialog}>
        <AlertDialogContent>
            <AlertDialogHeader>
                <AlertDialogTitle>Pago Guardado</AlertDialogTitle>
                <AlertDialogDescription>
                    Se ha generado el Recibo de Pago N° {String(ultimoRecibo).padStart(8, '0')}. ¿Desea imprimir algún comprobante de retención?
                </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
                 <Button variant="outline" onClick={() => onFinish()}>Cerrar</Button>
                 <Button variant="secondary" onClick={handlePrintIIBB} disabled={retencionesCalculadas.iibb <= 0}>Imprimir Ret. IIBB</Button>
                 <Button variant="secondary" onClick={handlePrintGanancias} disabled={retencionesCalculadas.ganancias <= 0}>Imprimir Ret. Ganancias</Button>
            </AlertDialogFooter>
        </AlertDialogContent>
    </AlertDialog>
     <AlertDialog open={showGananciasHelp} onOpenChange={setShowGananciasHelp}>
        <AlertDialogContent>
            <AlertDialogHeader>
                <AlertDialogTitle>Detalle del Cálculo de Retención de Ganancias</AlertDialogTitle>
            </AlertDialogHeader>
                <Table>
                    <TableBody>
                        <TableRow><TableCell>Base Imponible Pago Actual</TableCell><TableCell className="text-right">{baseImponiblePagoActual.toLocaleString('es-AR', {style: 'currency', currency: 'ARS'})}</TableCell></TableRow>
                        <TableRow><TableCell>Pagos Anteriores en el Mes</TableCell><TableCell className="text-right">{pagosAnterioresAcumulados.toLocaleString('es-AR', {style: 'currency', currency: 'ARS'})}</TableCell></TableRow>
                        <TableRow className="font-bold border-t"><TableCell>Base Acumulada del Mes</TableCell><TableCell className="text-right">{(baseImponiblePagoActual + pagosAnterioresAcumulados).toLocaleString('es-AR', {style: 'currency', currency: 'ARS'})}</TableCell></TableRow>
                        <TableRow className="font-bold"><TableCell>Monto No Sujeto a Retención ({periodosDeduccion} {periodosDeduccion > 1 ? 'períodos' : 'período'})</TableCell><TableCell className="text-right">{((retencionesGananciasData.find(r => r.codigo === proveedor?.retencionGanancias)?.montoNoSujeto || 0) * periodosDeduccion).toLocaleString('es-AR', {style: 'currency', currency: 'ARS'})}</TableCell></TableRow>
                        <TableRow className="font-bold text-lg text-destructive"><TableCell>TOTAL RETENCIÓN</TableCell><TableCell className="text-right">{retencionesCalculadas.ganancias.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</TableCell></TableRow>
                    </TableBody>
                </Table>
            <AlertDialogFooter>
                <AlertDialogAction onClick={() => setShowGananciasHelp(false)}>Cerrar</AlertDialogAction>
            </AlertDialogFooter>
        </AlertDialogContent>
    </AlertDialog>
    </>
  )
}

    