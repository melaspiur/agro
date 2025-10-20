
"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { collection, getDocs, query, where, Timestamp, documentId, doc, getDoc } from "firebase/firestore";
import { getDbInstance } from "@/lib/firebase";
import { format } from "date-fns";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { PeriodoInput } from "@/components/periodo-input";
import { useToast } from "@/hooks/use-toast";
import { Download } from "lucide-react";
import { useCompany } from "@/context/company-context";
import { fetchDocsInBatches } from "@/lib/utils";

const formSchema = z.object({
  periodo: z.string().regex(/^(0[1-9]|1[0-2])\/\d{4}$/, "El formato del período debe ser MM/AAAA"),
});

type FormData = z.infer<typeof formSchema>;

// --- Helper Functions for AFIP Formatting ---

const pad = (str: string | number, len: number, char = ' ', dir: 'left' | 'right' = 'right'): string => {
  let s = String(str);
  if (s.length > len) {
    s = s.substring(0, len);
  }
  if (dir === 'left') {
    return s.padStart(len, char);
  }
  return s.padEnd(len, char);
};


const formatAmount = (num: number): string => {
  if (typeof num !== 'number' || isNaN(num)) {
    num = 0;
  }
  const absNum = Math.abs(num);
  const formatted = Math.round(absNum * 100).toString().padStart(15, '0');
  return formatted;
};

const downloadFile = (filename: string, content: string) => {
    const data = new Uint8Array(content.length);
    for (let i = 0; i < content.length; i++) {
        data[i] = content.charCodeAt(i);
    }
    
    const file = new Blob([data], { type: 'text/plain;charset=windows-1252' });

    const element = document.createElement('a');
    element.href = URL.createObjectURL(file);
    element.download = filename;
    document.body.appendChild(element);
    element.click();
    document.body.removeChild(element);
    URL.revokeObjectURL(element.href);
};


export default function LibroIvaDigitalPage() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const { company } = useCompany();

  const form = useForm<FormData>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      periodo: format(new Date(), "MM/yyyy"),
    },
  });

  const handleGenerate = async (tipo: "compras" | "ventas") => {
    if (!company) {
        toast({ title: "Error", description: "Empresa no seleccionada.", variant: "destructive" });
        return;
    }
    const db = getDbInstance();
    const data = form.getValues();
    setLoading(true);
    
    const n = (x: any): number => Number(x) || 0;

    const getFechaAAAAMMDD = (v: any): string => {
      try {
        if (v && typeof v.toDate === 'function') return format(v.toDate(), 'yyyyMMdd');
        const d = v instanceof Date ? v : new Date(v);
        return format(d, 'yyyyMMdd');
      } catch {
        return format(new Date(0), 'yyyyMMdd');
      }
    };


    try {
        const companyDataDoc = await getDoc(doc(db, "configuracion", "datosEmpresa"));
        if (!companyDataDoc.exists() || !companyDataDoc.data().cuit) {
            toast({ title: "Error", description: "No se encontró el CUIT de la empresa en la configuración.", variant: "destructive" });
            setLoading(false);
            return;
        }
        const cuitEmpresa = companyDataDoc.data().cuit;
        
        const collectionName = tipo === 'compras' ? 'ComprobanteCompra' : 'ComprobanteVenta';
        const detailCollectionName = tipo === 'compras' ? 'DetalleCompra' : 'DetalleVenta';
        const annexCollectionName = tipo === 'compras' ? 'AnexoCompra' : 'AnexoVenta';
        const mainIdField = tipo === 'compras' ? 'compraId' : 'ventaId';
        
        const terceroFieldPrefix = tipo === 'compras' ? 'proveedor' : 'cliente';
        
        let q = query(collection(db, collectionName), where("periodo", "==", data.periodo));
        
        const querySnapshot = await getDocs(q);

        if (querySnapshot.empty) {
            toast({ title: "Sin resultados", description: `No se encontraron comprobantes para el período ${data.periodo}.` });
            setLoading(false);
            return;
        }
      
        const comprobantes = querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        const mainIds = comprobantes.map(c => c.id);
      
        const detallesDocs = mainIds.length > 0 ? await fetchDocsInBatches(db, mainIds, detailCollectionName, mainIdField) : [];
        const anexosDocs = mainIds.length > 0 ? await fetchDocsInBatches(db, mainIds, annexCollectionName, mainIdField) : [];
        
        const detallesMap = new Map<string, any[]>();
        detallesDocs.forEach(d => {
            const det = d.data();
            const key = det[mainIdField];
            if (!detallesMap.has(key)) detallesMap.set(key, []);
            detallesMap.get(key)!.push(det);
        });
        
        const anexosMap = new Map<string, any[]>();
        anexosDocs.forEach(d => {
            const ane = d.data();
            const key = ane[mainIdField];
            if (!anexosMap.has(key)) anexosMap.set(key, []);
            anexosMap.get(key)!.push(ane);
        });

        let comprobantesTxt = '';
        let alicuotasTxt = '';
      
        for (const c of comprobantes) {
             try {
                const fecha = getFechaAAAAMMDD(c?.fecha);

                const [rawPuntoVenta = '0', rawNumeroComprobante = '0'] = String(c?.numero ?? '').split('/');
                const puntoVenta = pad(rawPuntoVenta, 5, '0', 'left');
                const numeroComprobante = pad(rawNumeroComprobante, 20, '0', 'left');
                const tipoComprobante = pad(String(c?.tipoComprobanteCodigo || '0'), 3, '0', 'left');
                
                const docNumeroStr = String(c?.[`${terceroFieldPrefix}Cuit`] ?? '').replace(/\D/g, ''); 

                let docTipo = '99';
                if (docNumeroStr.length === 11) docTipo = '80';
                else if (docNumeroStr.length === 8) docTipo = '96';

                const docNumero = pad(docNumeroStr || '0', 20, '0', 'left');

                const nombreRaw = String(c?.[`${terceroFieldPrefix}Nombre`] ?? 'Consumidor Final');
                const nombreNormalizado = nombreRaw.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ñ/g, 'n').replace(/Ñ/g, 'N');
                const nombre = pad(nombreNormalizado, 30);
                
                const detalles = detallesMap.get(c.id) || [];
                const ivaRates = new Map<number, {base: number, iva:number}>();
                let baseImponibleTasaCero = 0;
            
                detalles.forEach(d => {
                    const cantidad = n(d.cantidad);
                    const unitario = n(d.unitario);
                    const gravado = cantidad * unitario;
                    const tasa = n(d.tasaIva); 

                    if (tasa > 0) {
                        const k = Number(tasa);
                        if(!ivaRates.has(k)) ivaRates.set(k, {base: 0, iva: 0});
                        const cur = ivaRates.get(k)!;
                        cur.base += gravado;
                        cur.iva += gravado * (k / 100);
                    } else if (tasa === 0 && gravado > 0) {
                        baseImponibleTasaCero += gravado;
                    }
                });
                
                const totalExentoFinal = n(c.totalExento) + baseImponibleTasaCero;
                const totalIvaCalculado = Array.from(ivaRates.values()).reduce((sum, val) => sum + n(val.iva), 0);
                const cantAlicuotas = totalIvaCalculado > 0 ? ivaRates.size : 0;
                const codigoOperacion = totalExentoFinal > 0 && totalIvaCalculado === 0 ? 'E' : ' ';
                
                if (tipo === 'compras') {
                    let totalPercepcionesIva = 0;
                    let totalPercepcionesNacionales = 0;
                    let totalPercepcionesIIBB = 0;
                    let totalPercepcionesMunicipales = 0;
                    let totalOtrosImpuestos = 0;

                    const anexos = anexosMap.get(c.id) || [];
                    anexos.forEach(anexo => {
                        const percCodigo = String(anexo.percepcionCodigo);
                        const importe = n(anexo.importe);
                        if (percCodigo.startsWith('1')) totalPercepcionesIva += importe;
                        else if (percCodigo.startsWith('2')) totalPercepcionesIIBB += importe;
                        else if (percCodigo.startsWith('3')) totalPercepcionesMunicipales += importe;
                        else totalOtrosImpuestos += importe;
                    });

                    comprobantesTxt += fecha;
                    comprobantesTxt += tipoComprobante;
                    comprobantesTxt += puntoVenta;
                    comprobantesTxt += numeroComprobante;
                    comprobantesTxt += pad('', 16, '0', 'left');
                    comprobantesTxt += docTipo;
                    comprobantesTxt += docNumero;
                    comprobantesTxt += nombre;
                    comprobantesTxt += formatAmount(n(c.totalComprobante));
                    comprobantesTxt += formatAmount(0);
                    comprobantesTxt += formatAmount(totalExentoFinal);
                    comprobantesTxt += formatAmount(totalPercepcionesIva);
                    comprobantesTxt += formatAmount(totalPercepcionesNacionales);
                    comprobantesTxt += formatAmount(totalPercepcionesIIBB);
                    comprobantesTxt += formatAmount(totalPercepcionesMunicipales);
                    comprobantesTxt += formatAmount(0);
                    comprobantesTxt += pad('PES', 3);
                    comprobantesTxt += pad('1000000', 10, '0', 'left');
                    comprobantesTxt += String(cantAlicuotas).padStart(1, '0');
                    comprobantesTxt += codigoOperacion;
                    comprobantesTxt += formatAmount(totalIvaCalculado);
                    comprobantesTxt += formatAmount(totalOtrosImpuestos);
                    comprobantesTxt += pad('', 11, '0', 'left');
                    comprobantesTxt += pad('', 30);
                    comprobantesTxt += formatAmount(0);
                    comprobantesTxt += '\r\n';

                } else { // VENTAS
                    const sumaBasesGravadas = Array.from(ivaRates.values()).reduce((s, v) => s + n(v.base), 0);
                    const noGravado = n(c.totalConceptosNoIntegranNetoGravado);
                    const otrosTributos = 0; 
                    const percepcionesNac = 0;
                    const percepcionesIIBB = 0;
                    const percepcionesMun = 0;

                    const totalBrutoComprobante = n(c.totalComprobante) || (sumaBasesGravadas + totalIvaCalculado + totalExentoFinal + noGravado + otrosTributos + percepcionesNac + percepcionesIIBB + percepcionesMun);
                    
                    comprobantesTxt += fecha;                     // 1
                    comprobantesTxt += tipoComprobante;           // 2
                    comprobantesTxt += puntoVenta;                // 3
                    comprobantesTxt += numeroComprobante;         // 4
                    comprobantesTxt += numeroComprobante;         // 5
                    comprobantesTxt += docTipo;                   // 6
                    comprobantesTxt += docNumero;                 // 7
                    comprobantesTxt += nombre;                    // 8
                    comprobantesTxt += formatAmount(totalBrutoComprobante); // 9  (BRUTO, sin restar retenciones)
                    comprobantesTxt += formatAmount(noGravado);           // 10
                    comprobantesTxt += formatAmount(0);                  // 11 Percep. no categorizadas
                    comprobantesTxt += formatAmount(totalExentoFinal);   // 12
                    comprobantesTxt += formatAmount(percepcionesNac);     // 13 (percepciones cobradas nac.)
                    comprobantesTxt += formatAmount(percepcionesIIBB);           // 14 (percepciones cobradas IIBB)
                    comprobantesTxt += formatAmount(percepcionesMun);    // 15 (percepciones cobradas mun.)
                    comprobantesTxt += formatAmount(otrosTributos);      // 16
                    comprobantesTxt += pad('PES', 3);                    // 17
                    comprobantesTxt += pad('1000000', 10, '0', 'left');  // 18
                    comprobantesTxt += String(cantAlicuotas).padStart(1, '0'); // 19
                    comprobantesTxt += codigoOperacion;                  // 20
                    comprobantesTxt += formatAmount(0);                  // 21 Otros Tributos
                    comprobantesTxt += pad('', 8, '0', 'left');          // 22 Vto Pago
                    comprobantesTxt += '\r\n';
                }

                if (cantAlicuotas > 0) {
                    ivaRates.forEach((value, key) => {
                        let codigoIva: string | undefined;
                        switch(key) {
                            case 21: codigoIva = '0005'; break;
                            case 10.5: codigoIva = '0004'; break;
                            case 27: codigoIva = '0006'; break;
                            case 5: codigoIva = '0008'; break;
                            case 2.5: codigoIva = '0009'; break;
                            default: return;
                        }

                        if (tipo === 'compras') {
                            alicuotasTxt += tipoComprobante + puntoVenta + numeroComprobante + docTipo + docNumero + formatAmount(value.base) + codigoIva + formatAmount(value.iva) + '\r\n';
                        } else { // ventas
                             alicuotasTxt += tipoComprobante + puntoVenta + numeroComprobante + formatAmount(value.base) + codigoIva + formatAmount(value.iva) + '\r\n';
                        }
                    });
                }
            } catch (e) {
                 console.error('Fallo en comprobante', {
                    id: c?.id,
                    numero: c?.numero,
                    fechaRaw: c?.fecha,
                    tercero: c?.[`${terceroFieldPrefix}Nombre`],
                    cuit: c?.[`${terceroFieldPrefix}Cuit`],
                    error: (e as Error)?.message,
                });
                continue;
            }
        }

        const periodoStr = data.periodo.replace('/', '');
        
        if (tipo === 'compras') {
            downloadFile(`IVA_COMPRAS_CBTE_${cuitEmpresa}_${periodoStr}.txt`, comprobantesTxt);
            if (alicuotasTxt) {
              downloadFile(`IVA_COMPRAS_ALICUOTAS_${cuitEmpresa}_${periodoStr}.txt`, alicuotasTxt);
            }
        } else { // ventas
            downloadFile(`IVA_VENTAS_CBTE_${cuitEmpresa}_${periodoStr}.txt`, comprobantesTxt);
             if (alicuotasTxt) {
              downloadFile(`IVA_VENTAS_ALICUOTAS_${cuitEmpresa}_${periodoStr}.txt`, alicuotasTxt);
            }
        }
      
      toast({ title: "Éxito", description: `Archivos para ${tipo} generados y descargados.` });
    } catch (error) {
      console.error("Error generating files:", error);
      toast({ title: "Error", description: "No se pudieron generar los archivos.", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-1 flex-col gap-4">
      <h1 className="text-3xl font-bold tracking-tight">Libro de IVA Digital</h1>
      
      <Card>
        <Form {...form}>
          <form>
            <CardHeader>
              <CardTitle>Generar Archivos para AFIP</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-6 items-end">
              <FormField
                control={form.control}
                name="periodo"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Período</FormLabel>
                    <FormControl>
                      <PeriodoInput value={field.value} onChange={field.onChange} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </CardContent>
            <CardFooter className="gap-4">
              <Button type="button" loading={loading} onClick={() => handleGenerate('compras')}>
                <Download className="mr-2 h-4 w-4" />
                Generar Compras
              </Button>
              <Button type="button" loading={loading} onClick={() => handleGenerate('ventas')}>
                <Download className="mr-2 h-4 w-4" />
                Generar Ventas
              </Button>
            </CardFooter>
          </form>
        </Form>
      </Card>
    </div>
  );
}
