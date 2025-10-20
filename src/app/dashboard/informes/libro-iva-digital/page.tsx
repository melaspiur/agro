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
        
        const n = (x: any) => Number(x) || 0;

        const getFechaAAAAMMDD = (v: any): string => {
            try {
                if (v && typeof v.toDate === 'function') return format(v.toDate(), 'yyyyMMdd');
                const d = v instanceof Date ? v : new Date(v);
                return format(d, 'yyyyMMdd');
            } catch {
                return format(new Date(0), 'yyyyMMdd'); 
            }
        };
      
        for (const c of comprobantes) {
            try {
                const fecha = getFechaAAAAMMDD(c?.fecha);
                const tipoComprobante = pad(String(c?.tipoComprobanteCodigo || '0'), 3, '0', 'left');

                const [rawPuntoVenta = '0', rawNumeroComprobante = '0'] = String(c?.numero ?? '').split('/');
                const puntoVenta = pad(rawPuntoVenta, 5, '0', 'left');
                const numeroComprobante = pad(rawNumeroComprobante, 20, '0', 'left');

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

                    comprobantesTxt += fecha; // 1
                    comprobantesTxt += tipoComprobante; // 2
                    comprobantesTxt += puntoVenta; // 3
                    comprobantesTxt += numeroComprobante; // 4
                    comprobantesTxt += pad('', 16, '0', 'left'); // 5 - Despacho importacion
                    comprobantesTxt += docTipo; // 6
                    comprobantesTxt += docNumero; // 7
                    comprobantesTxt += nombre; // 8
                    comprobantesTxt += formatAmount(n(c.totalComprobante)); // 9
                    comprobantesTxt += formatAmount(0); // 10 No gravado
                    comprobantesTxt += formatAmount(totalExentoFinal); // 11 Exento
                    comprobantesTxt += formatAmount(totalPercepcionesIva); // 12 Percepcion a cuenta de IVA 
                    comprobantesTxt += formatAmount(totalPercepcionesNacionales); // 13 Otras percepciones Nacionales
                    comprobantesTxt += formatAmount(totalPercepcionesIIBB); // 14 Percepciones IIBB
                    comprobantesTxt += formatAmount(totalPercepcionesMunicipales); // 15 Percepciones Municipales
                    comprobantesTxt += formatAmount(0); // 16 Impuestos Internos
                    comprobantesTxt += pad('PES', 3); // 17 Codigo Moneda
                    comprobantesTxt += pad('1000000', 10, '0', 'left'); // 18 Tipo de Cambio (1.000000)
                    comprobantesTxt += String(cantAlicuotas).padStart(1, '0'); // 19 Cantidad alicuotas IVA
                    comprobantesTxt += codigoOperacion; // 20 Codigo operacion
                    comprobantesTxt += formatAmount(totalIvaCalculado); // 21 Credito fiscal computable
                    comprobantesTxt += formatAmount(totalOtrosImpuestos); // 22 Otros tributos
                    comprobantesTxt += pad('', 11, '0', 'left'); // 23 CUIT emisor/corredor
                    comprobantesTxt += pad('', 30); // 24 Denominacion emisor/corredor
                    comprobantesTxt += formatAmount(0); // 25 IVA comision
                    comprobantesTxt += '\r\n';

                } else { // VENTAS
                    let retIVA = 0, retGanancias = 0, retIIBB = 0, retOtros = 0;
                    (anexosMap.get(c.id) || []).forEach(anexo => {
                        const code = String(anexo?.retencionCodigo ?? '');
                        const imp = n(anexo?.importe);
                        if (code.startsWith('1')) retIVA += imp;
                        else if (code.startsWith('2')) retGanancias += imp;
                        else if (code.startsWith('3')) retIIBB += imp;
                        else retOtros += imp;
                    });
                    const totalRetencionesVentas = retIVA + retGanancias + retIIBB + retOtros;

                    const sumaBasesGravadas = Array.from(ivaRates.values()).reduce((s, v) => s + n(v.base), 0);
                    const noGravado = n(c.totalConceptosNoIntegranNetoGravado);
                    const subtotalBruto = sumaBasesGravadas + totalIvaCalculado + totalExentoFinal + noGravado;
                    const totalComprobanteNeto = subtotalBruto - totalRetencionesVentas;
                    
                    comprobantesTxt += fecha; // 1. Fecha
                    comprobantesTxt += tipoComprobante; // 2. Tipo Comp.
                    comprobantesTxt += puntoVenta; // 3. Punto Venta
                    comprobantesTxt += numeroComprobante; // 4. Numero Comp.
                    comprobantesTxt += numeroComprobante; // 5. Numero hasta
                    comprobantesTxt += docTipo; // 6. Doc Tipo
                    comprobantesTxt += docNumero; // 7. Doc Numero
                    comprobantesTxt += nombre; // 8. Nombre
                    comprobantesTxt += formatAmount(totalComprobanteNeto); // 9. Total
                    comprobantesTxt += formatAmount(noGravado); // 10. No Gravado
                    comprobantesTxt += formatAmount(0); // 11. Percep. no categorizados
                    comprobantesTxt += formatAmount(totalExentoFinal); // 12. Exento
                    comprobantesTxt += formatAmount(retIVA + retGanancias); // 13. Percep. Nac.
                    comprobantesTxt += formatAmount(retIIBB); // 14. Percep. IIBB
                    comprobantesTxt += formatAmount(retOtros); // 15. Percep. Mun.
                    comprobantesTxt += formatAmount(0); // 16. Imp. Internos
                    comprobantesTxt += pad('PES', 3); // 17. Codigo Moneda
                    comprobantesTxt += pad('1000000', 10, '0', 'left'); // 18. Tipo de Cambio
                    comprobantesTxt += String(cantAlicuotas).padStart(1, '0'); // 19. Cantidad alicuotas IVA
                    comprobantesTxt += codigoOperacion; // 20. Codigo operacion
                    comprobantesTxt += formatAmount(0); // 21. Otros Tributos
                    comprobantesTxt += pad('', 8, '0', 'left'); // 22. Fecha Vto Pago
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
                            alicuotasTxt += tipoComprobante;
                            alicuotasTxt += puntoVenta;
                            alicuotasTxt += numeroComprobante;
                            alicuotasTxt += docTipo;
                            alicuotasTxt += docNumero;
                            alicuotasTxt += formatAmount(value.base);
                            alicuotasTxt += codigoIva;
                            alicuotasTxt += formatAmount(value.iva);
                            alicuotasTxt += '\r\n';
                        } else { // VENTAS
                            alicuotasTxt += tipoComprobante;
                            alicuotasTxt += puntoVenta;
                            alicuotasTxt += numeroComprobante;
                            alicuotasTxt += formatAmount(value.base);
                            alicuotasTxt += codigoIva;
                            alicuotasTxt += formatAmount(value.iva);
                            alicuotasTxt += '\r\n';
                        }
                    });
                }
            } catch (e) {
                console.error('Fallo en comprobante', {
                    id: c?.id,
                    numero: c?.numero,
                    fechaRaw: c?.fecha,
                    cliente: c?.[`${terceroFieldPrefix}Nombre`],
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
