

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
  periodo: z.string().regex(/^(0[1-9]|1[0-2])\/\d{4}$/, "El formato debe ser MM/AAAA"),
});

type FormData = z.infer<typeof formSchema>;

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
    
    const r2 = (x: number) => Math.round((x || 0) * 100) / 100;
    
    const toNum = (x:any): number => {
      if (typeof x === 'number') return x;
      if (typeof x !== 'string') return 0;
      // quita miles "." y usa "." como decimal
      const s = x.replace(/\./g, '').replace(',', '.').trim();
      const v = Number(s);
      return isNaN(v) ? 0 : v;
    };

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
      
        const detallesDocs = mainIds.length > 0 ? await fetchDocsInBatches(mainIds, detailCollectionName, mainIdField, db) : [];
        const anexosDocs = mainIds.length > 0 ? await fetchDocsInBatches(mainIds, annexCollectionName, mainIdField, db) : [];
        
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
                const [rawPuntoVenta, rawNumeroComprobante] = String(c?.numero ?? '0/0').split('/');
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
                    const cantidad = toNum(d.cantidad);
                    const unitario = toNum(d.unitario);
                    const gravado = r2(cantidad * unitario);
                    const tasa = toNum(d.tasaIva);

                    if (tasa > 0) {
                        const k = tasa;
                        if(!ivaRates.has(k)) ivaRates.set(k, {base: 0, iva: 0});
                        const cur = ivaRates.get(k)!;
                        cur.base = r2(cur.base + gravado);
                        cur.iva  = r2(cur.iva  + r2(gravado * k / 100));
                    } else if (tasa === 0 && gravado > 0) {
                        baseImponibleTasaCero += gravado;
                    }
                });
                
                const sumaBasesGravadas = Array.from(ivaRates.values()).reduce((s, v) => r2(s + r2(v.base)), 0);
                const totalIvaCalculado = Array.from(ivaRates.values()).reduce((s, v) => r2(s + r2(v.iva)), 0);
                const totalExentoFinal = r2(toNum(c.totalExento) + baseImponibleTasaCero);
                
                if (tipo === 'compras') {
                    let totalPercepcionesIva = 0;
                    let totalPercepcionesNacionales = 0;
                    let totalPercepcionesIIBB = 0;
                    let totalPercepcionesMunicipales = 0;
                    let totalOtrosImpuestos = 0;

                    const anexos = anexosMap.get(c.id) || [];
                    anexos.forEach(anexo => {
                        const percCodigo = String(anexo.percepcionCodigo);
                        const importe = toNum(anexo.importe);
                        if (percCodigo.startsWith('1')) totalPercepcionesIva += importe;
                        else if (percCodigo.startsWith('2')) totalPercepcionesIIBB += importe;
                        else if (percCodigo.startsWith('3')) totalPercepcionesMunicipales += importe;
                        else totalOtrosImpuestos += importe;
                    });
                    
                    const totalComprobante = toNum(c.totalComprobante);
                    const cantAlicuotas = ivaRates.size;
                    const codigoOperacion = totalExentoFinal > 0 && totalIvaCalculado === 0 ? 'E' : ' ';

                    comprobantesTxt += fecha;
                    comprobantesTxt += tipoComprobante;
                    comprobantesTxt += puntoVenta;
                    comprobantesTxt += numeroComprobante;
                    comprobantesTxt += pad('', 16, '0', 'left');
                    comprobantesTxt += docTipo;
                    comprobantesTxt += docNumero;
                    comprobantesTxt += nombre;
                    comprobantesTxt += formatAmount(totalComprobante);
                    comprobantesTxt += formatAmount(0);
                    comprobantesTxt += formatAmount(totalExentoFinal);
                    comprobantesTxt += formatAmount(totalPercepcionesIva);
                    comprobantesTxt += formatAmount(totalPercepcionesNacionales);
                    comprobantesTxt += formatAmount(totalPercepcionesIIBB);
                    comprobantesTxt += formatAmount(totalPercepcionesMunicipales);
                    comprobantesTxt += formatAmount(totalOtrosImpuestos);
                    comprobantesTxt += pad('PES', 3);
                    comprobantesTxt += pad('1000000', 10, '0', 'left');
                    comprobantesTxt += String(cantAlicuotas).padStart(1, '0');
                    comprobantesTxt += codigoOperacion;
                    comprobantesTxt += formatAmount(totalIvaCalculado);
                    comprobantesTxt += formatAmount(0);
                    comprobantesTxt += pad('', 11, '0', 'left');
                    comprobantesTxt += pad('', 30);
                    comprobantesTxt += formatAmount(0);
                    comprobantesTxt += '\r\n';

                } else { // VENTAS
                    const noGravado = r2(toNum(c.totalConceptosNoIntegranNetoGravado));
                    const percepcionesNac = 0;
                    const percepcionesIIBB = 0;
                    const percepcionesMun = 0;
                    const otrosTributos = 0;

                    const totalBrutoComprobante = r2(sumaBasesGravadas + totalIvaCalculado + totalExentoFinal + noGravado + percepcionesNac + percepcionesIIBB + percepcionesMun + otrosTributos);
                    
                    const cantAlicuotas = ivaRates.size;
                    const codigoOperacion = totalExentoFinal > 0 && totalIvaCalculado === 0 ? 'E' : ' ';
                    
                    comprobantesTxt += fecha;
                    comprobantesTxt += tipoComprobante;
                    comprobantesTxt += puntoVenta;
                    comprobantesTxt += numeroComprobante;
                    comprobantesTxt += numeroComprobante;
                    comprobantesTxt += docTipo;
                    comprobantesTxt += docNumero;
                    comprobantesTxt += nombre;
                    comprobantesTxt += formatAmount(totalBrutoComprobante);
                    comprobantesTxt += formatAmount(noGravado);
                    comprobantesTxt += formatAmount(0);
                    comprobantesTxt += formatAmount(totalExentoFinal);
                    comprobantesTxt += formatAmount(percepcionesNac);
                    comprobantesTxt += formatAmount(percepcionesIIBB);
                    comprobantesTxt += formatAmount(percepcionesMun);
                    comprobantesTxt += formatAmount(otrosTributos);
                    comprobantesTxt += pad('PES', 3);
                    comprobantesTxt += pad('1000000', 10, '0', 'left');
                    comprobantesTxt += String(cantAlicuotas).padStart(1, '0');
                    comprobantesTxt += codigoOperacion;
                    comprobantesTxt += formatAmount(0);
                    comprobantesTxt += pad('', 8, '0', 'left');
                    comprobantesTxt += '\r\n';
                }

                if (ivaRates.size > 0) {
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
                             alicuotasTxt += tipoComprobante + puntoVenta + numeroComprobante +
                                      formatAmount(value.base) + codigoIva + formatAmount(value.iva) + '\r\n';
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
        } // End For Loop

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

