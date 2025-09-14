
'use server';

import { getFirebaseInstances } from '@/lib/firebase';
import { collection, getDocs, query, where, Timestamp, writeBatch, doc, getDoc, orderBy, limit } from 'firebase/firestore';
import { parse, lastDayOfMonth } from 'date-fns';
import { fetchDocsInBatches } from '@/lib/utils';
import type { Account } from '@/components/account-form-dialog';
import type { Articulo } from '@/components/articulo-form-dialog';
import { DetalleAsiento } from '@/components/asiento-contable-form-dialog';

type Seccion = "todas" | "compras" | "ventas" | "pagos" | "cobranzas" | "transacciones" | "op";

async function getNextAsientoNumero(db: any): Promise<number> {
    const configDocRef = doc(db, "configuracion", "numeracion");
    const docSnap = await getDoc(configDocRef);
    if (docSnap.exists()) {
        const lastManual = docSnap.data().ultimoAsientoContable || 0;
        
        const q = query(
            collection(db, "ComprobanteContable"), 
            orderBy("numero", "desc"),
            where("numero", ">=", 1000),
            limit(1)
        );
        const lastAutoSnap = await getDocs(q);

        const lastAuto = lastAutoSnap.empty ? 999 : lastAutoSnap.docs[0].data().numero;

        return Math.max(lastAuto, 999) + 1;
    }
    return 1000;
}

async function getImputacionesConfig(db: any) {
    const configDoc = await getDoc(doc(db, "configuracion", "imputacionesConfig"));
    if (!configDoc.exists()) {
        throw new Error("No se encontró la configuración de imputaciones generales para clientes y proveedores.");
    }
    return configDoc.data();
}

async function getArticulosMap(db: any): Promise<Map<string, Articulo>> {
    const snap = await getDocs(collection(db, "articulos"));
    return new Map(snap.docs.map(d => [d.id, d.data() as Articulo]));
}

// --- LOGICA PARA CADA SECCION ---

async function contabilizarVentas(db: any, fechaHasta: Date) {
    const q = query(
        collection(db, "ComprobanteVenta"),
        where("contabilizado", "==", false),
        where("fecha", "<=", fechaHasta)
    );
    const snap = await getDocs(q);
    if (snap.empty) return { count: 0, batch: null, lastNumero: 0 };

    const config = await getImputacionesConfig(db);
    let ultimoAsientoNumero = await getNextAsientoNumero(db);
    const batch = writeBatch(db);

    const facturas = snap.docs;
    const detallesDocs = await fetchDocsInBatches(facturas.map(f => f.id), "DetalleVenta", "ventaId", db);
    const detallesMap = new Map<string, any[]>();
    detallesDocs.forEach(d => {
        const data = d.data();
        if (!detallesMap.has(data.ventaId)) detallesMap.set(data.ventaId, []);
        detallesMap.get(data.ventaId)!.push(data);
    });

    for (const facturaDoc of facturas) {
        const factura = facturaDoc.data();
        const asientoRef = doc(collection(db, "ComprobanteContable"));
        const detallesAsiento: DetalleAsiento[] = [];

        // 1. Debe: Cuenta Cliente
        detallesAsiento.push({
            cuentaCodigo: factura.cuentaContable || config.cuentaContableClientes,
            debe: factura.totalComprobante,
            haber: 0,
        });

        // 2. Haber: Cuentas de Resultado (Ventas) por cada detalle
        const detalles = detallesMap.get(facturaDoc.id) || [];
        detalles.forEach(d => {
            detallesAsiento.push({
                cuentaCodigo: d.cuentaCodigo,
                debe: 0,
                haber: d.cantidad * d.unitario,
            });
        });
        
        // 3. Haber: IVA
        if(factura.totalIva > 0) {
            detallesAsiento.push({
                cuentaCodigo: '20200100', // IVA Debito Fiscal
                debe: 0,
                haber: factura.totalIva,
            });
        }
        
        // Asignar y actualizar
        detallesAsiento.forEach(detalle => {
            const detalleRef = doc(collection(db, "DetalleAsiento"));
            batch.set(detalleRef, { ...detalle, comprobanteContableId: asientoRef.id });
        });
        
        batch.set(asientoRef, {
            fecha: factura.fecha,
            periodo: factura.periodo,
            numero: ultimoAsientoNumero,
            descripcion: `Contabilización de Venta N° ${factura.numero}`,
            tipo: 'Venta',
            origenId: facturaDoc.id,
        });
        
        batch.update(facturaDoc.ref, { contabilizado: true, idComprobanteContable: asientoRef.id });
        ultimoAsientoNumero++;
    }

    return { count: facturas.length, batch, lastNumero: ultimoAsientoNumero - 1 };
}

async function contabilizarCompras(db: any, fechaHasta: Date) {
     const q = query(
        collection(db, "ComprobanteCompra"),
        where("contabilizado", "==", false),
        where("fecha", "<=", fechaHasta)
    );
    const snap = await getDocs(q);
    if (snap.empty) return { count: 0, batch: null, lastNumero: 0 };

    const config = await getImputacionesConfig(db);
    let ultimoAsientoNumero = await getNextAsientoNumero(db);
    const batch = writeBatch(db);

    const facturas = snap.docs;
    const detallesDocs = await fetchDocsInBatches(facturas.map(f => f.id), "DetalleCompra", "compraId", db);
    const detallesMap = new Map<string, any[]>();
    detallesDocs.forEach(d => {
        const data = d.data();
        if (!detallesMap.has(data.compraId)) detallesMap.set(data.compraId, []);
        detallesMap.get(data.compraId)!.push(data);
    });

    for (const facturaDoc of facturas) {
        const factura = facturaDoc.data();
        const asientoRef = doc(collection(db, "ComprobanteContable"));
        const detallesAsiento: DetalleAsiento[] = [];

        // 1. Haber: Cuenta Proveedor
        detallesAsiento.push({
            cuentaCodigo: factura.cuentaContable || config.cuentaContableProveedores,
            debe: 0,
            haber: factura.totalComprobante,
        });

        // 2. Debe: Cuentas de Activo/Resultado por cada detalle
        const detalles = detallesMap.get(facturaDoc.id) || [];
        detalles.forEach(d => {
            detallesAsiento.push({
                cuentaCodigo: d.cuentaCodigo,
                debe: d.cantidad * d.unitario,
                haber: 0,
            });
        });
        
        // 3. Debe: IVA
        if(factura.totalIva > 0) {
            detallesAsiento.push({
                cuentaCodigo: '10201001', // IVA Credito Fiscal
                debe: factura.totalIva,
                haber: 0,
            });
        }
        
        detallesAsiento.forEach(detalle => {
            const detalleRef = doc(collection(db, "DetalleAsiento"));
            batch.set(detalleRef, { ...detalle, comprobanteContableId: asientoRef.id });
        });
        
        batch.set(asientoRef, {
            fecha: factura.fecha,
            periodo: factura.periodo,
            numero: ultimoAsientoNumero,
            descripcion: `Contabilización de Compra N° ${factura.numero}`,
            tipo: 'Compra',
            origenId: facturaDoc.id,
        });
        
        batch.update(facturaDoc.ref, { contabilizado: true, idComprobanteContable: asientoRef.id });
        ultimoAsientoNumero++;
    }

    return { count: facturas.length, batch, lastNumero: ultimoAsientoNumero - 1 };
}

async function contabilizarOP(db: any, fechaHasta: Date) {
    const q = query(
        collection(db, "MovimientoCostoOP"),
        where("contabilizado", "==", false),
        where("fecha", "<=", fechaHasta)
    );
    const snap = await getDocs(q);
    if (snap.empty) return { count: 0, batch: null, lastNumero: 0 };

    let ultimoAsientoNumero = await getNextAsientoNumero(db);
    const batch = writeBatch(db);
    const articulosMap = await getArticulosMap(db);

    for (const movDoc of snap.docs) {
        const movimiento = movDoc.data();
        const articulo = articulosMap.get(movimiento.articuloId);
        if (!articulo) {
            console.warn(`Artículo no encontrado para movimiento ${movDoc.id}, se omite.`);
            continue;
        }

        const asientoRef = doc(collection(db, "ComprobanteContable"));
        const costoTotal = movimiento.cantidad * movimiento.costoUnitario;

        // Debe: Cuenta de Resultado
        const debeRef = doc(collection(db, "DetalleAsiento"));
        batch.set(debeRef, { comprobanteContableId: asientoRef.id, cuentaCodigo: articulo.cuentaContableResultado, debe: costoTotal, haber: 0 });

        // Haber: Cuenta de Activo
        const haberRef = doc(collection(db, "DetalleAsiento"));
        batch.set(haberRef, { comprobanteContableId: asientoRef.id, cuentaCodigo: articulo.cuentaContableActivo, debe: 0, haber: costoTotal });

        batch.set(asientoRef, {
            fecha: movimiento.fecha,
            periodo: format(movimiento.fecha.toDate(), 'MM/yyyy'),
            numero: ultimoAsientoNumero,
            descripcion: `Contabilización OP: ${movimiento.concepto || movimiento.articuloNombre}`,
            tipo: 'OP',
            origenId: movDoc.id,
        });
        
        batch.update(movDoc.ref, { contabilizado: true, idComprobanteContable: asientoRef.id });
        ultimoAsientoNumero++;
    }

    return { count: snap.docs.length, batch, lastNumero: ultimoAsientoNumero - 1 };
}


// --- FUNCION PRINCIPAL ---

export async function contabilizarSeccion(seccion: Seccion, periodo: string, companyId: string) {
    const { db } = getFirebaseInstances({ id: companyId } as any);
    const fechaHasta = lastDayOfMonth(parse(periodo, 'MM/yyyy', new Date()));

    let totalContabilizado = 0;
    
    if (seccion === 'ventas' || seccion === 'todas') {
        const { count, batch } = await contabilizarVentas(db, fechaHasta);
        if (batch) await batch.commit();
        totalContabilizado += count;
    }
    
    if (seccion === 'compras' || seccion === 'todas') {
         const { count, batch } = await contabilizarCompras(db, fechaHasta);
        if (batch) await batch.commit();
        totalContabilizado += count;
    }
    
    if (seccion === 'op' || seccion === 'todas') {
        const { count, batch } = await contabilizarOP(db, fechaHasta);
        if (batch) await batch.commit();
        totalContabilizado += count;
    }

    // TODO: Pagos, Cobranzas, Transacciones
    if (['pagos', 'cobranzas', 'transacciones'].includes(seccion)) {
         throw new Error(`La contabilización para la sección "${seccion}" aún no está implementada.`);
    }

    if (totalContabilizado > 0) {
        return { message: `Se generaron ${totalContabilizado} asientos contables.`, count: totalContabilizado };
    } else {
        return { message: `No se encontraron nuevos movimientos para contabilizar en la sección "${seccion}" hasta el período ${periodo}.`, count: 0 };
    }
}
