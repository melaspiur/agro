
"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { collection, getDocs, query, where, Timestamp, documentId, doc, getDoc } from "firebase/firestore";
import { getFirebaseInstances } from "@/lib/firebase";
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
  // Truncate if the string is longer than the allowed length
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
  // No sign for positive numbers. Negative sign is handled by AFIP spec (first position)
  const isNegative = num < 0;
  const absNum = Math.abs(num);

  const formatted = Math.round(absNum * 100).toString().padStart(15, '0');
  
  return formatted;
};

const downloadFile = (filename: string, content: string) => {
  const element = document.createElement('a');
  const file = new Blob([content], { type: 'text/plain;charset=windows-1252' });
  element.href = URL.createObjectURL(file);
  element.download = filename;
  document.body.appendChild(element);
  element.click();
  document.body.removeChild(element);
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
    const { db } = getFirebaseInstances(company);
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
        
        if (tipo === 'compras') {
          // q = query(q, where("proveedorCuit", "==", "30999002230"));
        }

        const querySnapshot = await getDocs(q);

        if (querySnapshot.empty) {
            toast({ title: "Sin resultados", description: `No se encontraron comprobantes para el período ${data.periodo}.` });
            setLoading(false);
            return;
        }
      
        const comprobantes = querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        const mainIds = comprobantes.map(c => c.id);
      
        const [detallesDocs, anexosDocs] = await Promise.all([
            fetchDocsInBatches(mainIds, detailCollectionName, mainIdField, db),
            tipo === 'compras' 
              ? fetchDocsInBatches(mainIds, annexCollectionName, mainIdField, db) 
              : fetchDocsInBatches(mainIds, 'RetencionesCobranza', 'cobranzaId', db) // Assuming this is the collection for sales retentions
        ]);

        const detallesMap = new Map<string, any[]>();
        detallesDocs.forEach(doc => {
            const det = doc.data();
            const key = det[mainIdField];
            if (!detallesMap.has(key)) detallesMap.set(key, []);
            detallesMap.get(key)!.push(det);
        });
        
        const anexosMap = new Map<string, any[]>();
        anexosDocs.forEach(doc => {
            const ane = doc.data();
            const key = ane.compraId || ane.ventaId || ane.cobranzaId;
            if (!anexosMap.has(key)) anexosMap.set(key, []);
            anexosMap.get(key)!.push(ane);
        });


        let comprobantesTxt = '';
        let alicuotasTxt = '';
      
        comprobantes.forEach(c => {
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
            const nombre = pad(c[`${terceroFieldPrefix}Nombre`] || 'Consumidor Final', 30);
            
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
            const cantAlicuotas = ivaRates.size + (totalExentoFinal > 0 ? 1 : 0);
            const esOperacionExenta = ivaRates.size === 0;

            
            let totalPercepcionesIva = 0;
            let totalPercepcionesIibb = 0;
            let totalPercepcionesMunicipales = 0;
            let totalOtrosImpuestos = 0; 
            let totalRetenciones = c.totalRetenciones || 0;

            if (tipo === 'compras' && anexosMap.has(c.id)) {
                 anexosMap.get(c.id)?.forEach(anexo => {
                    const percCodigo = String(anexo.percepcionCodigo);
                    if (percCodigo.startsWith('1')) totalPercepcionesIva += anexo.importe;
                    else if (percCodigo.startsWith('2')) totalPercepcionesIibb += anexo.importe;
                    else if (percCodigo.startsWith('3')) totalPercepcionesMunicipales += anexo.importe;
                    else totalOtrosImpuestos += anexo.importe; 
                });
            } else if (tipo === 'ventas' && anexosMap.has(c.id)) {
                 anexosMap.get(c.id)?.forEach(anexo => {
                    totalRetenciones += anexo.importe; // Retenciones sufridas en ventas
                });
            }


            // COMPRAS_CBTE / VENTAS_CBTE
            if (tipo === 'compras') {
                const totalNetoGravado = Array.from(ivaRates.values()).reduce((sum, val) => sum + val.base, 0);
                const totalIvaCalculado = Array.from(ivaRates.values()).reduce((sum, val) => sum + val.iva, 0);

                const totalComprobanteCalculado = totalNetoGravado + totalIvaCalculado + totalExentoFinal + totalPercepcionesIva + totalPercepcionesIibb + totalPercepcionesMunicipales + totalOtrosImpuestos;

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
                comprobantesTxt += formatAmount(0); // 13 Otras percepciones Nacionales
                comprobantesTxt += formatAmount(totalPercepcionesIibb); // 14 Percepciones IIBB
                comprobantesTxt += formatAmount(totalPercepcionesMunicipales); // 15 Percepciones Municipales
                comprobantesTxt += formatAmount(totalOtrosImpuestos); // 16 Impuestos Internos
                comprobantesTxt += pad('PES', 3); // 17 Codigo Moneda
                comprobantesTxt += pad('1000000', 10, '0', 'left'); // 18 Tipo de Cambio (1.000000)
                comprobantesTxt += String(cantAlicuotas).padStart(1, '0'); // 19 Cantidad alicuotas IVA
                comprobantesTxt += (totalNetoGravado === 0 && totalExentoFinal > 0) ? 'E' : ' '; // 20 Codigo operacion
                comprobantesTxt += formatAmount(totalIvaCalculado); // 21 Credito fiscal computable
                comprobantesTxt += formatAmount(0); // 22 Otros tributos
                comprobantesTxt += pad('', 11, '0', 'left'); // 23 CUIT emisor/corredor
                comprobantesTxt += pad('', 30); // 24 Denominacion emisor/corredor
                comprobantesTxt += formatAmount(0); // 25 IVA comision
                comprobantesTxt += '\r\n';
            } else { // VENTAS
                 comprobantesTxt += fecha; // 1
                 comprobantesTxt += tipoComprobante; // 2
                 comprobantesTxt += puntoVenta; // 3
                 comprobantesTxt += numeroComprobante; // 4
                 comprobantesTxt += numeroComprobante; // 5 (AFIP requirement)
                 comprobantesTxt += docTipo; // 6
                 comprobantesTxt += docNumero; // 7
                 comprobantesTxt += nombre; // 8
                 comprobantesTxt += formatAmount(c.totalComprobante); // 9
                 comprobantesTxt += formatAmount(0); // 10 No gravado (segun manual AFIP 2019)
                 comprobantesTxt += formatAmount(0); // 11 Percepcion a cuenta de IVA (no aplica en ventas)
                 comprobantesTxt += formatAmount(totalRetenciones); // 12 Otras percepciones (Retenciones sufridas)
                 comprobantesTxt += formatAmount(totalExentoFinal); // 13 Exento
                 comprobantesTxt += formatAmount(0); // 14 Impuestos internos
                 comprobantesTxt += pad('PES', 3); // 15 Codigo Moneda
                 comprobantesTxt += pad('1000000', 10, '0', 'left'); // 16 Tipo de Cambio
                 comprobantesTxt += String(cantAlicuotas).padStart(1, '0'); // 17 Cantidad alicuotas IVA
                 comprobantesTxt += (ivaRates.size === 0 && totalExentoFinal > 0) ? 'E' : ' '; // 18 Codigo operacion
                 comprobantesTxt += formatAmount(0); // 19 Credito fiscal computable (no aplica en ventas)
                 comprobantesTxt += formatAmount(c.totalIva || 0); // 20 Otros tributos -> Debito Fiscal
                 comprobantesTxt += pad('', 11, '0', 'left'); // 21 CUIT emisor/corredor
                 comprobantesTxt += pad('', 30); // 22 Denominacion emisor/corredor
                 comprobantesTxt += formatAmount(0); // 23 IVA comision
                 comprobantesTxt += '\r\n';
            }

            // COMPRAS_ALICUOTAS / VENTAS_ALICUOTAS
            ivaRates.forEach((value, key) => {
                let codigoIva;
                switch(key) {
                    case 21: codigoIva = '0005'; break;
                    case 10.5: codigoIva = '0004'; break;
                    case 27: codigoIva = '0006'; break;
                    case 5: codigoIva = '0008'; break;
                    case 2.5: codigoIva = '0009'; break;
                    default: return;
                }

                alicuotasTxt += tipoComprobante;
                alicuotasTxt += puntoVenta;
                alicuotasTxt += numeroComprobante;
                if (tipo === 'compras') {
                  alicuotasTxt += docTipo;
                  alicuotasTxt += docNumero;
                }
                alicuotasTxt += formatAmount(value.base);
                alicuotasTxt += codigoIva;
                alicuotasTxt += formatAmount(value.iva);
                alicuotasTxt += '\r\n';
            });
            
            // Generate line for exempt amount if it exists
            if (totalExentoFinal > 0) {
                 alicuotasTxt += tipoComprobante;
                 alicuotasTxt += puntoVenta;
                 alicuotasTxt += numeroComprobante;
                 if (tipo === 'compras') {
                  alicuotasTxt += docTipo;
                  alicuotasTxt += docNumero;
                }
                alicuotasTxt += formatAmount(totalExentoFinal);
                alicuotasTxt += '0003'; // Código para Tasa Cero / Exento
                alicuotasTxt += formatAmount(0);
                alicuotasTxt += '\r\n';
            }
        });

        const periodoStr = data.periodo.replace('/', '');
        
        if (tipo === 'compras') {
            downloadFile(`IVA_COMPRAS_CBTE_${cuitEmpresa}_${periodoStr}.txt`, comprobantesTxt);
            if (alicuotasTxt) {
              downloadFile(`IVA_COMPRAS_ALICUOTAS_${cuitEmpresa}_${periodoStr}.txt`, alicuotasTxt);
            }
        } else {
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
