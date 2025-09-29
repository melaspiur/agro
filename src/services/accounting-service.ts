
'use server';

import { contabilizarSeccion as contabilizarSeccionFlow, revertirContabilizacionSeccion as revertirContabilizacionSeccionFlow, revertirTodaContabilizacion as revertirTodaContabilizacionFlow } from '@/ai/flows/accounting-flow';
import { Company } from '@/lib/company-config';

export type Seccion = "todas" | "compras" | "ventas" | "pagos" | "cobranzas" | "transacciones" | "op";

export async function contabilizarSeccion(seccion: Seccion, periodo: string, company: Company) {
    return await contabilizarSeccionFlow({ seccion, periodo, companyId: company.id });
}

export async function revertirContabilizacionSeccion(seccion: string, periodo: string, company: Company) {
    return await revertirContabilizacionSeccionFlow({ seccion, periodo, companyId: company.id });
}

export async function revertirTodaContabilizacion(company: Company) {
    return await revertirTodaContabilizacionFlow({ companyId: company.id });
}
