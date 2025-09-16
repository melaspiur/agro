
"use client";

import React, { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { collection, getDocs, query, where, Timestamp, documentId } from "firebase/firestore";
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

// Helper functions for formatting
const pad = (str: string, len: number, char = ' ', dir: 'left' | 'right' = 'right'): string => {
  if (dir === 'left') {
    return str.padStart(len, char);
  }
  return str.padEnd(len, char);
};

const formatAmount = (num: number): string => {
  return Math.abs(num).toFixed(2).replace('.', '').padStart(15, '0');
};

const downloadFile = (filename: string, content: string) => {
  const element = document.createElement('a');
  const file = new Blob([content], { type: 'text/plain;charset=utf-8' });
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
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    const data = form.getValues();
    setLoading(true);
    try {
      const collectionName = tipo === 'compras' ? 'ComprobanteCompra' : 'ComprobanteVenta';
      const detailCollectionName = tipo === 'compras' ? 'DetalleCompra' : 'DetalleVenta';
      const mainIdField = tipo === 'compras' ? 'compraId' : 'ventaId';
      const terceroDocField = tipo === 'compras' ? 'proveedorCuit' : 'clienteCuit';
      const q = query(collection(db, collectionName), where("periodo", "==", data.periodo));
      const querySnapshot = await getDocs(q);

      if (querySnapshot.empty) {
        toast({ title: "Sin resultados", description: `No se encontraron comprobantes para el período ${data.periodo}.` });
        setLoading(false);
        return;
      }
      
      const comprobantes = querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      const mainIds = comprobantes.map(c => c.id);
      
      const detallesDocs = await fetchDocsInBatches(mainIds, detailCollectionName, mainIdField, db);
      const detallesMap = new Map<string, any[]>();
      detallesDocs.forEach(doc => {
          const det = doc.data();
          if (!detallesMap.has(det[mainIdField])) {
              detallesMap.set(det[mainIdField], []);
          }
          detallesMap.get(det[mainIdField])!.push(det);
      });


      let comprobantesTxt = '';
      let alicuotasTxt = '';
      
      comprobantes.forEach(c => {
          const fecha = format((c.fecha as Timestamp).toDate(), 'yyyyMMdd');
          const tipoComprobante = String(c.tipoComprobanteCodigo).padStart(3, '0');
          const [puntoVenta, numeroComprobante] = c.numero.split('/').map((s: string) => s.padStart(5, '0'));
          
          let docTipo = '80'; // CUIT
          if(c[terceroDocField].length === 8) docTipo = '86'; // CUIL
          if(c[terceroDocField].length === 0 || c[terceroDocField] === '0') docTipo = '99'; // Consumidor Final
          
          const docNumero = c[terceroDocField] || '0';
          const nombre = c[tipo === 'compras' ? 'proveedorNombre' : 'clienteNombre'] || 'Consumidor Final';

          comprobantesTxt += pad(fecha, 8); // 1
          comprobantesTxt += pad(tipoComprobante, 3); // 2
          comprobantesTxt += pad(puntoVenta, 5); // 3
          comprobantesTxt += pad(numeroComprobante, 20); // 4
          comprobantesTxt += pad(numeroComprobante, 20); // 5 (AFIP requirement)
          comprobantesTxt += pad(docTipo, 2); // 6
          comprobantesTxt += pad(docNumero, 20); // 7
          comprobantesTxt += pad(nombre, 30); // 8
          comprobantesTxt += formatAmount(c.totalComprobante); // 9
          comprobantesTxt += formatAmount(0); // 10 No gravado
          comprobantesTxt += formatAmount(0); // 11 Percepcion a cuenta de IVA
          comprobantesTxt += formatAmount(tipo === 'compras' ? c.totalPercepciones : c.totalRetenciones); // 12 Otras percepciones
          comprobantesTxt += formatAmount(c.totalExento); // 13 Pagos a cuenta
          comprobantesTxt += formatAmount(0); // 14 Impuestos internos
          comprobantesTxt += pad('PES', 3); // 15 Codigo Moneda
          comprobantesTxt += pad('1', 10); // 16 Tipo de Cambio
          comprobantesTxt += pad(c.totalIva > 0 ? '1' : '0', 1); // 17 Cantidad alicuotas IVA
          comprobantesTxt += pad('', 1); // 18 Codigo operacion
          comprobantesTxt += formatAmount(0); // 19 Credito fiscal computable
          comprobantesTxt += formatAmount(0); // 20 Otros tributos
          comprobantesTxt += pad('', 30); // 21 CUIT emisor/corredor
          comprobantesTxt += pad('', 30); // 22 Denominacion emisor/corredor
          comprobantesTxt += pad('', 30); // 23 IVA comision
          comprobantesTxt += '\r\n';
          
          const detalles = detallesMap.get(c.id) || [];
          const ivaRates = new Map<number, {base: number, iva:number}>();
          
          detalles.forEach(d => {
              const tasa = d.tasaIva;
              if(!ivaRates.has(tasa)) ivaRates.set(tasa, {base: 0, iva: 0});
              const current = ivaRates.get(tasa)!;
              const base = (d.cantidad * d.unitario);
              current.base += base;
              current.iva += base * (tasa / 100);
          });
          
          ivaRates.forEach((value, key) => {
              let codigoIva;
              switch(key) {
                  case 21: codigoIva = '0005'; break;
                  case 10.5: codigoIva = '0004'; break;
                  case 27: codigoIva = '0006'; break;
                  case 5: codigoIva = '0008'; break;
                  case 2.5: codigoIva = '0009'; break;
                  case 0: return; // No generar linea para tasa 0
                  default: codigoIva = '0005'; // Default a 21
              }

              alicuotasTxt += pad(tipoComprobante, 3);
              alicuotasTxt += pad(puntoVenta, 5);
              alicuotasTxt += pad(numeroComprobante, 20);
              alicuotasTxt += formatAmount(value.base);
              alicuotasTxt += pad(codigoIva, 4);
              alicuotasTxt += formatAmount(value.iva);
              alicuotasTxt += '\r\n';
          });
      });

      const periodoStr = data.periodo.replace('/', '');
      const cuitEmpresa = '30708090105'; // Hardcoded CUIT for now

      if (tipo === 'compras') {
          downloadFile(`IVA_COMPRAS_COMPROBANTES_${cuitEmpresa}_${periodoStr}.txt`, comprobantesTxt);
          downloadFile(`IVA_COMPRAS_ALICUOTAS_${cuitEmpresa}_${periodoStr}.txt`, alicuotasTxt);
      } else {
          downloadFile(`IVA_VENTAS_COMPROBANTES_${cuitEmpresa}_${periodoStr}.txt`, comprobantesTxt);
          downloadFile(`IVA_VENTAS_ALICUOTAS_${cuitEmpresa}_${periodoStr}.txt`, alicuotasTxt);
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
