
'use server';

import { ai } from '@/ai/genkit';
import { contabilizarSeccion as contabilizarSeccionFlow, revertirContabilizacionSeccion as revertirContabilizacionSeccionFlow, revertirTodaContabilizacion as revertirTodaContabilizacionFlow } from '@/ai/flows/accounting-flow';
import { Company } from '@/lib/company-config';

export type Seccion = "todas" | "compras" | "ventas" | "pagos" | "cobranzas" | "transacciones" | "op";

export async function contabilizarSeccion(seccion: Seccion, periodo: string, company: Company) {
    return await contabilizarSeccionFlow({ seccion, periodo, companyConfig: company.config, companyId: company.id });
}

export async function revertirContabilizacionSeccion(seccion: string, periodo: string, company: Company) {
    return await revertirContabilizacionSeccionFlow({ seccion, periodo, companyConfig: company.config, companyId: company.id });
}

export async function revertirTodaContabilizacion(company: Company) {
    return await revertirTodaContabilizacionFlow({ companyConfig: company.config, companyId: company.id });
}
