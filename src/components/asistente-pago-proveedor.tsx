
"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { collection, query, where, getDocs, doc, writeBatch, Timestamp, getDoc } from "firebase/firestore";
import { useCompany } from "@/context/company-context";
import { getFirebaseInstances } from "@/lib/firebase";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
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
import { CalendarIcon, FileText, PlusCircle, Trash2, HelpCircle } from "lucide-react";
import { cn, fetchDocsInBatches } from "@/lib/utils";
import { Input } from "./ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Combobox } from "./ui/combobox";
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import { Label } from "@/components/ui/label";
import { Calendar } from "@/components/ui/calendar";

import type { Proveedor } from "@/components/proveedor-form-dialog";
import type { MedioFinanciero } from "@/components/medio-financiero-form-dialog";
import type { RetencionGanancias } from "@/components/retencion-ganancias-form-dialog";
import type { Ejercicio } from "@/components/ejercicio-form-dialog";

// Types
type FacturaPendiente = {
  id: string;
  numero: string;
  fecha: Timestamp;
  totalComprobante: number;
  totalGravado: number;
  Aplicacion: number;
  tipoComprobanteNombre: string;
};

type PagoAnterior = {
    id: string;
    fecha: Timestamp;
    numero: number;
    total: number;
    baseImponible: number;
};


// Zod Schemas
const medioFinancieroSchemaRef = z.object({ id: z.string(), nombre: z.string(), codigo: z.number() }).optional();
const bancos = ["Nacion", "Provincia", "Macro", "Credicoop", "Otro"];

const detallePagoSchema = z.object({
  cuenta: medioFinancieroSchemaRef.refine(val => val !== undefined, { message: "Debe seleccionar una cuenta." }),
  importe: z.coerce.number().positive("El importe debe ser mayor a 0."),
  chequeTerceros: z.string().optional(),
  chequePropio: z.string().optional(),
  banco: z.string().optional(),
  descripcion: z.string().max(40, "Máximo 40 caracteres.").optional(),
});


const pagoSchemaBase = z.object({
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
  const [datosEmpresa, setDatosEmpresa] = useState<any>(null);
  const [facturas, setFacturas] = useState<FacturaPendiente[]>([]);
  const [pagosAnterioresMes, setPagosAnterioresMes] = useState<PagoAnterior[]>([]);
  const [baseImponiblePagosAnteriores, setBaseImponiblePagosAnteriores] = useState(0);

  const [loading, setLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [activeEjercicio, setActiveEjercicio] = useState<Ejercicio | null>(null);
  const [retencionesConfig, setRetencionesConfig] = useState({ obligado: false, alicuotaNoEmpadronado: 7, cuentaContableIIBB: "" });
  const [retencionesGanancias, setRetencionesGanancias] = useState<RetencionGanancias[]>([]);
  
  const [ultimoRecibo, setUltimoRecibo] = useState(0);

  const [selectedFacturas, setSelectedFacturas] = useState<Record<string, { monto: number }>>({});
  
  const [mediosPago, setMediosPago] = useState<MedioFinanciero[]>([]);
  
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

 const fetchData = useCallback(async () => {
    if (!company || !proveedorId) return;
    const { db } = getFirebaseInstances(company);

    setLoading(true);
    try {
      const fechaPago = form.getValues('fecha') || new Date();
      const inicioMes = startOfMonth(fechaPago);
      const finMes = endOfMonth(fechaPago);

      const [
        provSnap, facturasSnap, configSnap, ejSnap, mediosSnap, datosEmpresaSnap, numConfigSnap,
        retGananciasSnap, todosLosPagosSnap
      ] = await Promise.all([
        getDoc(doc(db, "proveedores", proveedorId)),
        getDocs(query(collection(db, "ComprobanteCompra"), where("proveedorId", "==", proveedorId))),
        getDoc(doc(db, "configuracion", "retencionesConfig")),
        getDocs(query(collection(db, "ejercicios"), where("activado", "==", true))),
        getDocs(collection(db, "mediosFinancieros")),
        getDoc(doc(db, "configuracion", "datosEmpresa")),
        getDoc(doc(db, "configuracion", "numeracion")),
        getDocs(collection(db, "retencionesGanancias")),
        getDocs(query(collection(db, "ReciboPago"), where("proveedorId", "==", proveedorId))),
      ]);
      
      if (provSnap.exists()) setProveedor({ id: provSnap.id, ...provSnap.data() } as Proveedor);
      if (datosEmpresaSnap.exists()) setDatosEmpresa(datosEmpresaSnap.data());
      
      const facturasList: FacturaPendiente[] = [];
      facturasSnap.forEach(doc => {
          const data = doc.data() as Omit<FacturaPendiente, 'id'>;
          if (data.totalComprobante > (data.Aplicacion || 0)) {
              facturasList.push({ id: doc.id, ...data });
          }
      });
      setFacturas(facturasList.sort((a,b) => a.fecha.toMillis() - b.fecha.toMillis()));

      if (configSnap.exists()) {
        const data = configSnap.data();
        setRetencionesConfig({ 
            obligado: data.obligadoARetenerIIBB || false, 
            alicuotaNoEmpadronado: data.alicuotaNoEmpadronado ?? 7,
            cuentaContableIIBB: data.cuentaContableIIBB || "",
          });
      }
      if (!ejSnap.empty) {
          const ejData = ejSnap.docs[0].data();
          setActiveEjercicio({ ...ejData, fechaInicio: ejData.fechaInicio.toDate(), fechaCierre: ejData.fechaCierre.toDate() } as Ejercicio);
      }

      if (numConfigSnap.exists()) setUltimoRecibo(numConfigSnap.data().ultimoReciboCompra || 0);
      
      setMediosPago(mediosSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as MedioFinanciero)).sort((a,b)=>a.codigo - b.codigo));
      setRetencionesGanancias(retGananciasSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as RetencionGanancias)));
      
      const pagosDelMes = todosLosPagosSnap.docs
          .map(d => ({...d.data(), id: d.id} as PagoAnterior))
          .filter(d => isWithinInterval(d.fecha.toDate(), { start: inicioMes, end: finMes }));

      let basePagosAnteriores = 0;
      if (pagosDelMes.length > 0) {
          const aplicacionesPreviasSnap = await getDocs(query(collection(db, "aplicacionesPago"), where("proveedorId", "==", proveedorId)));
          const aplicacionesPorRecibo = new Map<string, { facturaId: string, monto: number }[]>();
          aplicacionesPreviasSnap.forEach(appDoc => {
              const appData = appDoc.data();
              if (!aplicacionesPorRecibo.has(appData.reciboId)) {
                  aplicacionesPorRecibo.set(appData.reciboId, []);
              }
              aplicacionesPorRecibo.get(appData.reciboId)!.push({ facturaId: appData.facturaId, monto: appData.monto });
          });

          const todasLasFacturasPagadasIds = [...new Set(Array.from(aplicacionesPorRecibo.values()).flat().map(a => a.facturaId))];
          const facturasPagadasSnap = todasLasFacturasPagadasIds.length > 0 ? await fetchDocsInBatches(todasLasFacturasPagadasIds, "ComprobanteCompra", "id", db) : [];
          const facturasPagadasMap = new Map(facturasPagadasSnap.map(fDoc => [fDoc.id, fDoc.data() as FacturaPendiente]));

          for (const pago of pagosDelMes) {
              const aplicaciones = aplicacionesPorRecibo.get(pago.id) || [];
              let basePago = 0;
              for (const aplicacion of aplicaciones) {
                  const factura = facturasPagadasMap.get(aplicacion.facturaId);
                  if (factura && factura.totalComprobante > 0) {
                      const proporcion = aplicacion.monto / factura.totalComprobante;
                      basePago += (factura.totalGravado || 0) * proporcion;
                  }
              }
              pago.baseImponible = basePago;
              basePagosAnteriores += basePago;
          }
      }
      setPagosAnterioresMes(pagosDelMes);
      setBaseImponiblePagosAnteriores(basePagosAnteriores);

    } catch (error) {
      console.error("Error fetching data: ", error);
      toast({ title: "Error", description: "No se pudieron cargar los datos necesarios.", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [proveedorId, company, toast, form]);


  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Calculations
  const totalAPagar = useMemo(() => Object.values(selectedFacturas).reduce((sum, f) => sum + f.monto, 0), [selectedFacturas]);
  
  const baseImponiblePagoActual = useMemo(() => {
    return Object.entries(selectedFacturas).reduce((sum, [id, { monto }]) => {
        const factura = facturas.find(f => f.id === id);
        if (!factura || factura.totalComprobante === 0) return sum;
        const proporcion = monto / factura.totalComprobante;
        return sum + (factura.totalGravado * proporcion);
    }, 0);
  }, [selectedFacturas, facturas]);

  const retencionIIBB = useMemo(() => {
    if (!retencionesConfig.obligado || !proveedor?.retencionIIBB || totalAPagar === 0) {
      return 0;
    }
    return baseImponiblePagoActual * (proveedor.retencionIIBB / 100);
  }, [baseImponiblePagoActual, proveedor, retencionesConfig.obligado, totalAPagar]);
  
  const retencionGanancias = useMemo(() => {
    if (!proveedor?.retencionGanancias || totalAPagar === 0) {
        return 0;
    }
    const regimen = retencionesGanancias.find(r => r.codigo === proveedor.retencionGanancias);
    if (!regimen) return 0;
    
    const tieneComprobanteC = Object.keys(selectedFacturas).some(id => {
        const factura = facturas.find(f => f.id === id);
        return factura?.tipoComprobanteNombre?.includes('C') ?? false;
    });

    if (tieneComprobanteC) {
        return 0;
    }
    
    const baseAcumuladaMes = baseImponiblePagoActual + baseImponiblePagosAnteriores;
    const excedente = baseAcumuladaMes - regimen.montoNoSujeto;
    
    if (excedente <= 0) return 0;
    
    const baseDeCalculo = Math.min(baseImponiblePagoActual, excedente);
    const alicuota = regimen.inscripto;
    
    return (baseDeCalculo * alicuota);

  }, [baseImponiblePagoActual, baseImponiblePagosAnteriores, proveedor, retencionesGanancias, selectedFacturas, facturas, totalAPagar]);


  const totalInstrumentos = form.watch("detalles").reduce((sum, d) => sum + (d.importe || 0), 0);
  const netoAPagar = totalAPagar - retencionIIBB - retencionGanancias;

  useEffect(() => {
      if (Math.abs(totalInstrumentos - netoAPagar) > 0.01) {
          form.setValue("detalles.0.importe", netoAPagar > 0 ? netoAPagar : 0);
      }
  }, [netoAPagar, totalInstrumentos, form]);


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

 const generarPDFRetencion = () => {
    if (!proveedor || !datosEmpresa || retencionIIBB <= 0) return;

    const doc = new jsPDF();
    const fechaPago = form.getValues('fecha');
    const nuevoNumeroRecibo = ultimoRecibo + 1;

    doc.setFontSize(16);
    doc.text("Certificado de Retención", 105, 20, { align: 'center' });
    doc.setFontSize(10);
    doc.text(`Fecha: ${format(fechaPago, 'dd/MM/yyyy')}`, 190, 20, { align: 'right' });
    doc.text(`Comprobante Nro: ${String(nuevoNumeroRecibo).padStart(8, '0')}`, 190, 25, { align: 'right' });

    doc.setFontSize(12);
    doc.text("Agente de Retención", 14, 40);
    doc.setFontSize(10);
    doc.text(`Razón Social: ${datosEmpresa.nombre}`, 14, 48);
    doc.text(`CUIT: ${datosEmpresa.cuit}`, 14, 53);
    doc.text(`Domicilio: ${datosEmpresa.domicilio} - ${datosEmpresa.localidad}, ${datosEmpresa.provincia}`, 14, 58);

    doc.setFontSize(12);
    doc.text("Sujeto Retenido", 105, 40);
    doc.setFontSize(10);
    doc.text(`Razón Social: ${proveedor.nombre}`, 105, 48);
    doc.text(`CUIT: ${proveedor.cuit}`, 105, 53);
    doc.text(`Domicilio: ${proveedor.domicilio} - ${proveedor.localidad}, ${proveedor.provincia}`, 105, 58);
    
    doc.setLineWidth(0.5);
    doc.line(14, 65, 196, 65);

    doc.setFontSize(10);
    doc.text(`En nuestro carácter de Agentes de Retención de Ingresos Brutos de la Provincia de Buenos Aires, dejamos constancia que hemos retenido la suma de ${retencionIIBB.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}.`, 14, 75, { maxWidth: 182 });

    const facturasSeleccionadas = Object.keys(selectedFacturas).map(id => facturas.find(f => f.id === id)!);
    
    (doc as any).autoTable({
        head: [['Comprobante', 'Fecha', 'Importe', 'Monto Pagado', 'Base Retención', 'Alícuota', 'Retención']],
        body: facturasSeleccionadas.map(factura => {
            const montoPagado = selectedFacturas[factura.id].monto;
            const proporcion = montoPagado / factura.totalComprobante;
            const baseImponible = factura.totalGravado * proporcion;
            const retencionFactura = baseImponible * (proveedor.retencionIIBB || 0) / 100;
            return [
                `${factura.numero}`,
                format(factura.fecha.toDate(), 'dd/MM/yyyy'),
                factura.totalComprobante.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' }),
                montoPagado.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' }),
                baseImponible.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' }),
                `${proveedor.retencionIIBB || 0}%`,
                retencionFactura.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })
            ];
        }),
        startY: 85,
        theme: 'grid',
        headStyles: { fillColor: [220, 220, 220], textColor: 0, fontStyle: 'bold' }
    });

    const finalY = (doc as any).lastAutoTable.finalY;
    doc.setFontSize(12);
    doc.text(`TOTAL RETENIDO: ${retencionIIBB.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}`, 196, finalY + 10, { align: 'right' });
    
    doc.save(`retencion-iibb-${proveedor?.cuit}-${nuevoNumeroRecibo}.pdf`);
  };
  
   const generarPDFRetencionGanancias = () => {
    if (!proveedor || !datosEmpresa || retencionGanancias <= 0) return;
    
    const doc = new jsPDF();
    const fechaPago = form.getValues('fecha');
    const nuevoNumeroRecibo = ultimoRecibo + 1;

    doc.setFontSize(16);
    doc.text("Certificado de Retención de Ganancias", 105, 20, { align: 'center' });
    doc.setFontSize(10);
    doc.text(`Fecha: ${format(fechaPago, 'dd/MM/yyyy')}`, 190, 20, { align: 'right' });
    doc.text(`Comprobante Nro: ${String(nuevoNumeroRecibo).padStart(8, '0')}`, 190, 25, { align: 'right' });

    doc.setFontSize(12);
    doc.text("Agente de Retención", 14, 40);
    doc.setFontSize(10);
    doc.text(`Razón Social: ${datosEmpresa.nombre}`, 14, 48);
    doc.text(`CUIT: ${datosEmpresa.cuit}`, 14, 53);
    doc.text(`Domicilio: ${datosEmpresa.domicilio}`, 14, 58);

    doc.setFontSize(12);
    doc.text("Sujeto Retenido", 105, 40);
    doc.setFontSize(10);
    doc.text(`Razón Social: ${proveedor.nombre}`, 105, 53);
    doc.text(`CUIT: ${proveedor.cuit}`, 105, 48);
    doc.text(`Domicilio: ${proveedor.domicilio}`, 105, 58);
    
    doc.setLineWidth(0.5);
    doc.line(14, 65, 196, 65);

    const facturasSeleccionadas = Object.keys(selectedFacturas).map(id => facturas.find(f => f.id === id)!);
    const regimen = retencionesGanancias.find(r => r.codigo === proveedor.retencionGanancias);
    
    (doc as any).autoTable({
        head: [['Comprobante', 'Fecha', 'Base de Cálculo', 'Retención']],
        body: facturasSeleccionadas.map(factura => {
            const montoPagado = selectedFacturas[factura.id].monto;
            const baseImponibleFactura = montoPagado;
            
            const excedente = baseImponibleFactura - (regimen?.montoNoSujeto || 0);
            const baseCalculo = excedente > 0 ? excedente : 0;
            const retencionFactura = baseCalculo * ((regimen?.inscripto || 0));

            return [
                `${factura.numero}`,
                format(factura.fecha.toDate(), 'dd/MM/yyyy'),
                baseImponibleFactura.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' }),
                retencionFactura.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })
            ];
        }),
        startY: 75,
        theme: 'grid'
    });

    const finalY = (doc as any).lastAutoTable.finalY;
    doc.setFontSize(12);
    doc.text(`TOTAL RETENIDO: ${retencionGanancias.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}`, 196, finalY + 10, { align: 'right' });
    
    doc.save(`retencion-ganancias-${proveedor?.cuit}-${nuevoNumeroRecibo}.pdf`);
  };

  const generarPDFDebugGanancias = () => {
    if (!proveedor) return;

    const regimen = retencionesGanancias.find(r => r.codigo === proveedor.retencionGanancias);
    const baseAcumuladaMes = baseImponiblePagoActual + baseImponiblePagosAnteriores;
    const excedente = baseAcumuladaMes - (regimen?.montoNoSujeto || 0);
    const baseDeCalculo = Math.min(baseImponiblePagoActual, Math.max(0, excedente));

    let controlFlujo = "Cálculo detenido antes del final.";
    let resultadoFinal = 0;
    let alicuotaFinal = 0;

    if (regimen) {
        alicuotaFinal = regimen.inscripto; 
        if (excedente > 0) {
            resultadoFinal = baseDeCalculo * alicuotaFinal;
            controlFlujo = `Cálculo final ejecutado. baseDeCalculo: ${baseDeCalculo.toFixed(2)}, alicuota: ${alicuotaFinal}.`;
        } else {
            controlFlujo = "Cálculo detenido: Excedente menor o igual a cero.";
        }
    } else {
        controlFlujo = "Cálculo detenido: No se encontró régimen de retención.";
    }


    const doc = new jsPDF();
    doc.setFontSize(14);
    doc.text("Depuración - Cálculo de Retención de Ganancias", 14, 20);

    doc.setFontSize(10);
    doc.text(`Fecha de Cálculo: ${format(new Date(), 'dd/MM/yyyy')}`, 14, 28);
    doc.text(`Proveedor: ${proveedor.nombre} (CUIT: ${proveedor.cuit})`, 14, 33);
    doc.text("----------------------------------------------------------------------------------------------------", 14, 40);

    doc.setFontSize(12);
    doc.text("1. Régimen de Retención Aplicado", 14, 48);
    doc.setFontSize(10);
    doc.text(`Código: ${regimen?.codigo || 'N/A'} - ${regimen?.descripcion || 'No encontrado'}`, 14, 54);
    doc.text(`Monto No Sujeto a Retención: ${formatCurrency(regimen?.montoNoSujeto || 0)}`, 14, 59);
    doc.text(`Alícuota Inscripto: ${regimen?.inscripto || 0}`, 14, 64);
    
    doc.setFontSize(12);
    doc.text("2. Pagos Anteriores en el Mes", 14, 74);
    if (pagosAnterioresMes.length > 0) {
      (doc as any).autoTable({
        head: [['Fecha', 'Recibo N°', 'Base Imponible']],
        body: pagosAnterioresMes.map(p => [
            format(p.fecha.toDate(), 'dd/MM/yyyy'),
            String(p.numero).padStart(8, '0'),
            formatCurrency(p.baseImponible || 0)
        ]),
        startY: 78, theme: 'striped', headStyles: { fillColor: [240, 240, 240], textColor: 0 }
      });
    } else {
        doc.text("No se encontraron pagos anteriores en el mes.", 14, 80);
    }

    let finalY = (doc as any).lastAutoTable?.finalY || 85;

    doc.setFontSize(12);
    doc.text("3. Cálculo Detallado", 14, finalY + 10);
    doc.setFontSize(10);
    const calculo = [
        `A. Base Imponible del Pago Actual: ${formatCurrency(baseImponiblePagoActual)}`,
        `B. Pagos Anteriores en el Mes: ${formatCurrency(baseImponiblePagosAnteriores)}`,
        `C. Base Acumulada del Mes (A + B): ${formatCurrency(baseAcumuladaMes)}`,
        `D. Monto No Sujeto a Retención: ${formatCurrency(regimen?.montoNoSujeto || 0)}`,
        `E. Excedente Sujeto a Retención (C - D): ${formatCurrency(Math.max(0, excedente))}`,
        `F. Base de Cálculo (Menor entre A y E): ${formatCurrency(baseDeCalculo)}`,
        `G. Alícuota: ${regimen?.inscripto || 0}`,
        `H. Retención Calculada (F * G): ${formatCurrency(resultadoFinal)}`
    ];
    doc.text(calculo, 14, finalY + 16, { lineHeightFactor: 1.5 });
    finalY = finalY + 16 + (calculo.length * 10 * 0.5); 
    
    doc.setFontSize(12);
    doc.text("4. Resultado Final", 14, finalY + 10);
    doc.setFontSize(10);
    doc.text(`Valor de la variable 'retencionGanancias': ${formatCurrency(retencionGanancias)}`, 14, finalY + 16);
    
    doc.setFontSize(12);
    doc.text("5. Control de Flujo", 14, finalY + 26);
    doc.setFontSize(10);
    doc.text(controlFlujo, 14, finalY + 32);


    doc.save(`debug-retencion-ganancias-${proveedor.cuit}.pdf`);
  };

  const formatCurrency = (value: number) => {
    return value.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' });
  };

  async function onSubmit(data: z.infer<typeof pagoSchema>) {
    if (!company || !proveedor) return;
    const { db } = getFirebaseInstances(company);
    setIsSaving(true);

    const nuevoNumeroRecibo = ultimoRecibo + 1;
    
    try {
        const batch = writeBatch(db);
        
        const reciboPagoRef = doc(collection(db, "ReciboPago"));
        batch.set(reciboPagoRef, {
            proveedorId: proveedor.id,
            proveedorNombre: proveedor.nombre,
            proveedorCuit: proveedor.cuit,
            numero: nuevoNumeroRecibo,
            fecha: Timestamp.fromDate(data.fecha),
            descripcionGeneral: data.descripcionGeneral || `Pago s/facturas`,
            total: totalAPagar,
            Aplicacion: totalAPagar, // Se asume que el pago se aplica completamente a las facturas seleccionadas
            createdAt: Timestamp.now(),
        });

        data.detalles.forEach(detalle => {
            if (detalle.importe > 0) {
                const detalleRef = doc(collection(db, "DetallePago"));
                batch.set(detalleRef, {
                    pagoId: reciboPagoRef.id,
                    cuentaId: detalle.cuenta?.id || null,
                    cuentaNombre: detalle.cuenta?.nombre || '',
                    importe: detalle.importe,
                    chequeTerceros: detalle.chequeTerceros || "",
                    chequePropio: detalle.chequePropio || "",
                    banco: detalle.banco || "",
                    descripcion: detalle.descripcion || "",
                });
            }
        });
        
        if (retencionIIBB > 0) {
            const retencionRef = doc(collection(db, "RetencionPago"));
            batch.set(retencionRef, {
                pagoId: reciboPagoRef.id,
                retencionId: "iibb", // Special ID for IIBB
                retencionNombre: `Retención IIBB ${proveedor.retencionIIBB}%`,
                cuentaContable: retencionesConfig.cuentaContableIIBB || "",
                importe: retencionIIBB,
            });
        }
        
        if (retencionGanancias > 0) {
             const retencionRef = doc(collection(db, "RetencionPago"));
             batch.set(retencionRef, {
                pagoId: reciboPagoRef.id,
                retencionId: "ganancias", // Special ID for Ganancias
                retencionNombre: `Retención Ganancias`,
                cuentaContable: "20200100", // Hardcoded for now
                importe: retencionGanancias,
             })
        }
        
        Object.entries(selectedFacturas).forEach(([facturaId, { monto }]) => {
            const factura = facturas.find(f => f.id === facturaId)!;
            const facturaRef = doc(db, "ComprobanteCompra", facturaId);
            batch.update(facturaRef, { Aplicacion: (factura.Aplicacion || 0) + monto });

            const aplicacionRef = doc(collection(db, "aplicacionesPago"));
            batch.set(aplicacionRef, {
                fecha: Timestamp.fromDate(data.fecha),
                reciboId: reciboPagoRef.id,
                facturaId: facturaId,
                monto: monto,
                proveedorId: proveedorId,
            });
        });

        const configRef = doc(db, "configuracion", "numeracion");
        batch.update(configRef, { ultimoReciboCompra: nuevoNumeroRecibo });
        
        await batch.commit();

        toast({ title: "Éxito", description: `El pago N° ${nuevoNumeroRecibo} ha sido guardado.` });
        onFinish();

    } catch (error) {
        console.error("Error saving payment:", error);
        toast({ title: "Error al Guardar", description: "No se pudo guardar el pago.", variant: "destructive" });
    } finally {
        setIsSaving(false);
    }
  }


  if (loading) return <Loader />;

  return (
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
                    </Table>
                </CardContent>
            </Card>

            {totalAPagar > 0 && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <Card>
                        <CardHeader><CardTitle>2. Retenciones y Forma de Pago</CardTitle></CardHeader>
                        <CardContent className="space-y-6">
                            <div className="space-y-2">
                                <Label>Retención IIBB ({proveedor?.retencionIIBB}%)</Label>
                                <div className="flex items-center gap-2">
                                <Input value={retencionIIBB.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })} readOnly disabled />
                                {retencionIIBB > 0 && <Button type="button" variant="outline" size="icon" onClick={generarPDFRetencion}><FileText /></Button>}
                                </div>
                            </div>

                             <div className="space-y-2">
                                <Label>Retención Ganancias</Label>
                                <div className="flex items-center gap-2">
                                    <Input value={retencionGanancias.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })} readOnly disabled />
                                    <Button type="button" variant="outline" size="icon" onClick={generarPDFDebugGanancias}><HelpCircle /></Button>
                                    {retencionGanancias > 0 && <Button type="button" variant="outline" size="icon" onClick={generarPDFRetencionGanancias}><FileText /></Button>}
                                </div>
                            </div>

                            <div className="space-y-2">
                                <Label>Instrumentos de Pago</Label>
                                <Table>
                                    <TableHeader><TableRow><TableHead>Cuenta</TableHead><TableHead>Importe</TableHead><TableHead><span className="sr-only">Del</span></TableHead></TableRow></TableHeader>
                                    <TableBody>
                                    {detalleFields.map((field, index) => (
                                        <TableRow key={field.id}>
                                            <TableCell>
                                                <Controller
                                                    control={form.control}
                                                    name={`detalles.${index}.cuenta`}
                                                    render={({ field }) => (
                                                        <FormItem>
                                                            <Combobox
                                                                options={mediosPago.map(m => ({ value: m.id!, label: `${m.codigo} - ${m.nombre}` }))}
                                                                value={field.value?.id}
                                                                onChange={(id) => { const s = mediosPago.find(m => m.id === id); field.onChange(s ? { id: s.id!, nombre: s.nombre, codigo: s.codigo } : undefined); }}
                                                                placeholder="Medio..."
                                                                notfoundtext="No encontrado"
                                                                disabled={loading}
                                                            />
                                                            <FormMessage />
                                                        </FormItem>
                                                    )}
                                                />
                                            </TableCell>
                                            <TableCell><Controller name={`detalles.${index}.importe`} control={form.control} render={({ field }) => <CurrencyInput value={field.value} onChange={field.onChange} />} /></TableCell>
                                            <TableCell><Button type="button" variant="ghost" size="icon" onClick={() => removeDetalle(index)} disabled={detalleFields.length <= 1}><Trash2 className="h-4 w-4 text-destructive" /></Button></TableCell>
                                        </TableRow>
                                    ))}
                                    </TableBody>
                                </Table>
                                 <Button type="button" variant="outline" size="sm" className="mt-2" onClick={() => appendDetalle({ importe: 0 })}><PlusCircle className="mr-2 h-4 w-4" /> Agregar</Button>
                            </div>
                        </CardContent>
                    </Card>

                    <Card>
                         <CardHeader><CardTitle>3. Resumen del Recibo</CardTitle></CardHeader>
                         <CardContent className="space-y-4 text-lg">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <FormField control={form.control} name="fecha" render={({ field }) => (<FormItem className="flex flex-col"><FormLabel className="text-sm">Fecha del Pago</FormLabel><Popover><PopoverTrigger asChild><Button variant={"outline"} className={cn("justify-start text-left font-normal", !field.value && "text-muted-foreground")}><CalendarIcon className="mr-2 h-4 w-4" />{field.value ? format(field.value, "dd/MM/yyyy") : <span>Seleccionar</span>}</Button></PopoverTrigger><PopoverContent className="w-auto p-0"><Calendar mode="single" selected={field.value} onSelect={field.onChange} disabled={(date) => (activeEjercicio && (date < activeEjercicio.fechaInicio || date > activeEjercicio.fechaCierre)) || false} initialFocus /></PopoverContent></Popover><FormMessage /></FormItem>)} />
                                <FormItem><FormLabel className="text-sm">Número de Recibo</FormLabel><Input readOnly disabled value={String(ultimoRecibo + 1).padStart(8, '0')} className="font-mono text-base" /></FormItem>
                            </div>
                            <div className="flex justify-between items-center font-medium"><FormLabel className="text-sm">Total Facturas:</FormLabel><span>{totalAPagar.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</span></div>
                            <div className="flex justify-between items-center font-medium text-destructive"><FormLabel className="text-sm">Retención IIBB:</FormLabel><span>- {retencionIIBB.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</span></div>
                            <div className="flex justify-between items-center font-medium text-destructive"><FormLabel className="text-sm">Retención Ganancias:</FormLabel><span>- {retencionGanancias.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</span></div>
                            <div className="flex justify-between items-center font-bold text-xl border-t pt-4 mt-4"><FormLabel>NETO A PAGAR:</FormLabel><span>{netoAPagar.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</span></div>
                            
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
  )
}
    

    




    

    
