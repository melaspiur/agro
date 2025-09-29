
'use server';
/**
 * @fileoverview Service proxy for calling accounting Genkit flows.
 */
import {
  contabilizarSeccion as contabilizarSeccionFlow,
  revertirContabilizacionSeccion as revertirContabilizacionSeccionFlow,
  revertirTodaContabilizacion as revertirTodaContabilizacionFlow,
} from '@/ai/flows/accounting-flow';
import type { Seccion } from '@/ai/flows/accounting-flow';

export async function contabilizarSeccion(seccion: Seccion, periodo: string, companyId: string) {
    return await contabilizarSeccionFlow({ seccion, periodo, companyId });
}

export async function revertirContabilizacionSeccion(seccion: string, periodo: string, companyId: string) {
    return await revertirContabilizacionSeccionFlow({ seccion, periodo, companyId });
}

export async function revertirTodaContabilizacion(companyId: string) {
    return await revertirTodaContabilizacionFlow({ companyId });
}
