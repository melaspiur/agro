'use server';
/**
 * @fileOverview Flujo de extracción de datos de facturas PDF para AdminLite.
 */

import { ai } from '@/ai/genkit';
import { z } from 'genkit';

const ExtractInvoiceInputSchema = z.object({
  pdfDataUri: z.string().describe("El PDF de la factura en formato data URI (base64)."),
});

const ConceptoSchema = z.object({
  descripcion: z.string(),
  cantidad: z.number().optional(),
  unitario: z.number().optional(),
  tasaIva: z.number().optional(),
  exento: z.number().optional().default(0),
});

const ExtractInvoiceOutputSchema = z.object({
  fecha: z.string().describe("Fecha en formato YYYY-MM-DD"),
  cuitProveedor: z.string().describe("CUIT sin guiones"),
  razonSocial: z.string(),
  tipoComprobante: z.string().describe("Ej: Factura A, Factura B, Liquidación Primaria de Granos"),
  puntoVenta: z.string().describe("5 dígitos con ceros a la izquierda"),
  numero: z.string().describe("8 dígitos con ceros a la izquierda"),
  conceptos: z.array(ConceptoSchema),
  totalNeto: z.number(),
  totalIva: z.number(),
  totalPercepciones: z.number(),
  totalComprobante: z.number(),
  confianza: z.number().describe("Porcentaje de confianza de la extracción 0-100"),
});

export type ExtractInvoiceOutput = z.infer<typeof ExtractInvoiceOutputSchema>;

export async function extractInvoice(input: { pdfDataUri: string }): Promise<ExtractInvoiceOutput> {
  return extractInvoiceFlow(input);
}

const extractInvoiceFlow = ai.defineFlow(
  {
    name: 'extractInvoiceFlow',
    inputSchema: ExtractInvoiceInputSchema,
    outputSchema: ExtractInvoiceOutputSchema,
  },
  async (input) => {
    const { output } = await ai.generate({
      prompt: `Actúa como un experto contable argentino. Analiza el siguiente comprobante PDF y extrae la información solicitada.
      
      IMPORTANTE:
      - El CUIT debe ser de 11 dígitos numéricos.
      - El Punto de Venta debe ser de 5 dígitos (ej: 00001).
      - El Número debe ser de 8 dígitos (ej: 00000123).
      - Identifica claramente el Neto Gravado, el IVA (21%, 10.5%, etc.) y las Percepciones (IIBB, IVA, etc.).
      - En 'conceptos', detalla los ítems principales.
      - Si es una Liquidación Primaria de Granos, identifica el COE y los intervinientes.
      
      Factura: {{media url=pdfDataUri}}`,
      input: input,
      output: { schema: ExtractInvoiceOutputSchema }
    });

    if (!output) throw new Error("No se pudo extraer información del PDF.");
    return output;
  }
);
