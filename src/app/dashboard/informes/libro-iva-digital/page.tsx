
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
      
        for (const c of comprobantes) {
            const fecha = format((c.fecha as Timestamp).toDate(), 'yyyyMMdd');
            const tipoComprobante = String(c.tipoComprobanteCodigo).padStart(3, '0');
            const [rawPuntoVenta, rawNumeroComprobante] = c.numero.split('/');
            const puntoVenta = pad(rawPuntoVenta, 5, '0', 'left');
            const numeroComprobante = pad(rawNumeroComprobante, 20, '0', 'left');
            
            const docNumeroRaw = c[`${terceroFieldPrefix}Cuit`] || '0';
            let docTipo = '80'; // CUIT
            if(docNumeroRaw.length > 8 && docNumeroRaw.length < 11 ) docTipo = '86'; // CUIL / CDI
            if(docNumeroRaw.length === 0 || docNumeroRaw === '0') docTipo = '99'; // Consumidor Final
            
            const docNumero = pad(docNumeroRaw, 20, '0', 'left');
            const nombreRaw = c[`${terceroFieldPrefix}Nombre`] || 'Consumidor Final';
            const nombreNormalizado = nombreRaw.replace(/ñ/g, 'n').replace(/Ñ/g, 'N');
            const nombre = pad(nombreNormalizado, 30);
            
            const detalles = detallesMap.get(c.id) || [];
            const ivaRates = new Map<number, {base: number, iva:number}>();
            let baseImponibleTasaCero = 0;
          
            detalles.forEach(d => {
                const gravado = (d.cantidad * d.unitario);
                if (d.tasaIva > 0) {
                    const tasa = d.tasaIva;
                    if(!ivaRates.has(tasa)) ivaRates.set(tasa, {base: 0, iva: 0});
                    const current = ivaRates.get(tasa)!;
                    current.base += gravado;
                    current.iva += gravado * (tasa / 100);
                } else if (d.tasaIva === 0 && gravado > 0) {
                    baseImponibleTasaCero += gravado;
                }
            });
            
            const totalExentoFinal = (c.totalExento || 0) + baseImponibleTasaCero;
            
            let totalPercepcionesIva = 0;
            let totalPercepcionesNacionales = 0;
            let totalPercepcionesIIBB = 0;
            let totalPercepcionesMunicipales = 0;
            let totalOtrosImpuestos = 0;
            
            const anexos = anexosMap.get(c.id) || [];
            if (tipo === 'compras') {
                anexos.forEach(anexo => {
                    const percCodigo = String(anexo.percepcionCodigo);
                    if (percCodigo.startsWith('1')) totalPercepcionesIva += anexo.importe;
                    else if (percCodigo.startsWith('2')) totalPercepcionesIIBB += anexo.importe;
                    else if (percCodigo.startsWith('3')) totalPercepcionesMunicipales += anexo.importe;
                    else totalOtrosImpuestos += anexo.importe;
                });
            } else { // VENTAS
                 let retIVA = 0;
                let retGanancias = 0;
                let retIIBB = 0;
                let retOtros = 0;

                anexos.forEach(anexo => {
                    const retCodigo = String(anexo.retencionCodigo ?? ""); // p.ej. 1xx IVA, 2xx Ganancias, 3xx IIBB
                    const imp = Number(anexo.importe) || 0;

                    if (retCodigo.startsWith("1")) retIVA += imp;
                    else if (retCodigo.startsWith("2")) retGanancias += imp;
                    else if (retCodigo.startsWith("3")) retIIBB += imp;
                    else retOtros += imp;
                });
                
                totalPercepcionesNacionales = retIVA + retGanancias;
                totalPercepcionesIIBB = retIIBB;
                totalPercepcionesMunicipales = retOtros;
            }
            
            const totalIvaCalculado = Array.from(ivaRates.values()).reduce((sum, val) => sum + val.iva, 0);
            const cantAlicuotas = totalIvaCalculado > 0 ? ivaRates.size : 0;
            const codigoOperacion = totalExentoFinal > 0 && totalIvaCalculado === 0 ? 'E' : ' ';
            
            if (tipo === 'compras') {
                comprobantesTxt += fecha; // 1
                comprobantesTxt += tipoComprobante; // 2
                comprobantesTxt += puntoVenta; // 3
                comprobantesTxt += numeroComprobante; // 4
                comprobantesTxt += pad('', 16, '0', 'left'); // 5 - Despacho importacion
                comprobantesTxt += docTipo; // 6
                comprobantesTxt += docNumero; // 7
                comprobantesTxt += nombre; // 8
                comprobantesTxt += formatAmount(c.totalComprobante); // 9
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
                let retIVA = 0;
                let retGanancias = 0;
                let retIIBB = 0;
                let retOtros = 0;
                const anexosVenta = anexosMap.get(c.id) || [];
                anexosVenta.forEach(anexo => {
                  const retCodigo = String(anexo.retencionCodigo ?? "");
                  const imp = Number(anexo.importe) || 0;

                  if (retCodigo.startsWith("1")) retIVA += imp;
                  else if (retCodigo.startsWith("2")) retGanancias += imp;
                  else if (retCodigo.startsWith("3")) retIIBB += imp;
                  else retOtros += imp;
                });
                const totalRetencionesVentas = retIVA + retGanancias + retIIBB + retOtros;
                
                const sumaBasesGravadas = Array.from(ivaRates.values()).reduce((acc, v) => acc + (v.base || 0), 0);
                const noGravado = Number(c.totalConceptosNoIntegranNetoGravado || 0);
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
                comprobantesTxt += formatAmount(c.totalConceptosNoIntegranNetoGravado || 0); // 10. No Gravado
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

            // COMPRAS_ALICUOTAS / VENTAS_ALICUOTAS
            if (cantAlicuotas > 0) {
                ivaRates.forEach((value, key) => {
                    let codigoIva;
                    switch(key) {
                        case 21: codigoIva = '0005'; break;
                        case 10.5: codigoIva = '0004'; break;
                        case 27: codigoIva = '0006'; break;
                        case 5: codigoIva = '0008'; break;
                        case 2.5: codigoIva = '0009'; break;
                        default: return; // Skip if no valid code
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
                        alicuotasTxt += tipoComprobante; // 1-3
                        alicuotasTxt += puntoVenta; // 4-8
                        alicuotasTxt += numeroComprobante; // 9-28
                        alicuotasTxt += formatAmount(value.base); // 29-43
                        alicuotasTxt += codigoIva; // 44-47
                        alicuotasTxt += formatAmount(value.iva); // 48-62
                        alicuotasTxt += '\r\n';
                    }
                });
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
