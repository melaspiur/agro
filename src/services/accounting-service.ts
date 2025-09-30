
'use server';

import { 
    contabilizarSeccion as contabilizarSeccionFlow, 
    revertirContabilizacionSeccion as revertirContabilizacionSeccionFlow, 
    revertirTodaContabilizacion as revertirTodaContabilizacionFlow 
} from '@/ai/flows/accounting-flow';
import { COMPANY_CONFIG, Company } from '@/lib/company-config';

export type Seccion = "todas" | "compras" | "ventas" | "pagos" | "cobranzas" | "transacciones" | "op";

export async function contabilizarSeccion(seccion: Seccion, periodo: string) {
    return await contabilizarSeccionFlow({ seccion, periodo, company: COMPANY_CONFIG });
}

export async function revertirContabilizacionSeccion(seccion: string, periodo: string) {
    return await revertirContabilizacionSeccionFlow({ seccion, periodo, company: COMPANY_CONFIG });
}

export async function revertirTodaContabilizacion() {
    return await revertirTodaContabilizacionFlow({ company: COMPANY_CONFIG });
}
