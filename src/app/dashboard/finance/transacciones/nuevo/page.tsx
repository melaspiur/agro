
"use client";

import { TransaccionFinancieraForm } from "@/components/transaccion-financiera-form";

export default function NuevaTransaccionPage() {
  return (
    <div className="flex flex-1 flex-col gap-4">
       <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Nueva Transacción Financiera</h1>
          <p className="text-muted-foreground">
            Registre movimientos de fondos entre distintas cuentas o medios financieros.
          </p>
        </div>
      </div>
      <TransaccionFinancieraForm />
    </div>
  );
}
