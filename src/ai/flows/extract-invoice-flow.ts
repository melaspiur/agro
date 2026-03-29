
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
  cuitProveedor: z.string().describe("CUIT de 11 dígitos numéricos"),
  razonSocial: z.string(),
  tipoComprobante: z.string().describe("Ej: Factura A, Factura B, Liquidación Primaria de Granos"),
  puntoVenta: z.string().describe("5 dígitos"),
  numero: z.string().describe("8 dígitos"),
  conceptos: z.array(ConceptoSchema),
  totalNeto: z.number(),
  totalIva: z.number(),
  totalPercepciones: z.number(),
  totalComprobante: z.number(),
  confianza: z.number().describe("0-100"),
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
    try {
      const { output } = await ai.generate({
        prompt: `Actúa como un experto contable argentino. Analiza el siguiente comprobante PDF y extrae la información solicitada.
        
        REGLAS CRÍTICAS:
        - CUIT: 11 dígitos numéricos sin guiones.
        - Punto de Venta: 5 dígitos (rellenar con ceros a la izquierda).
        - Número: 8 dígitos (rellenar con ceros a la izquierda).
        - Fecha: estrictamente YYYY-MM-DD.
        - Los importes deben ser NÚMEROS decimales puros (sin separador de miles, punto para decimal).
        
        Factura: {{media url=pdfDataUri}}`,
        input: input,
        output: { schema: ExtractInvoiceOutputSchema }
      });

      if (!output) throw new Error("La IA no pudo procesar el contenido del archivo.");
      return output;
    } catch (error: any) {
      console.error("Error en extractInvoiceFlow:", error);
      if (error.message?.includes('API_KEY_INVALID') || error.message?.includes('API key')) {
        throw new Error("Error de Configuración: La clave de API de Google AI no es válida o no está configurada correctamente en el archivo .env.");
      }
      throw error;
    }
  }
);
