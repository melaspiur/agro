
'use server';

import { getFirebaseInstances } from '@/lib/firebase';
import { collection, getDocs, query, where, Timestamp, writeBatch, doc, getDoc, orderBy, limit, documentId } from 'firebase/firestore';
import { parse, lastDayOfMonth } from 'date-fns';
import { fetchDocsInBatches } from '@/lib/utils';
import type { Account } from '@/components/account-form-dialog';
import type { Articulo } from '@/components/articulo-form-dialog';
import { DetalleAsiento } from '@/components/asiento-contable-form-dialog';

type Seccion = "todas" | "compras" | "ventas" | "pagos" | "cobranzas" | "transacciones" | "op";

async function getNextAsientoNumero(db: any): Promise<number> {
    const configDocRef = doc(db, "configuracion", "numeracion");
    const docSnap = await getDoc(configDocRef);

    let lastManual = 0;
    if (docSnap.exists()) {
        lastManual = docSnap.data().ultimoAsientoContable || 0;
    }
    
    // Asientos automaticos should start from 1000.
    const q = query(
        collection(db, "ComprobanteContable"), 
        orderBy("numero", "desc"),
        where("numero", ">=", 1000),
        limit(1)
    );
    const lastAutoSnap = await getDocs(q);

    const lastAuto = lastAutoSnap.empty ? 999 : lastAutoSnap.docs[0].data().numero;

    // Use the highest number between manual and automatic as the base.
    return Math.max(lastAuto, lastManual, 999) + 1;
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

async function getMediosMap(db: any): Promise<Map<string, { cuentaContable: string }>> {
    const snap = await getDocs(collection(db, "mediosFinancieros"));
    return new Map(snap.docs.map(d => [d.id, d.data() as { cuentaContable: string }]));
}

async function getPercepcionesMap(db: any): Promise<Map<string, { cuentaContable: string }>> {
    const snap = await getDocs(collection(db, "percepciones"));
    return new Map(snap.docs.map(d => [d.id, d.data() as { cuentaContable: string }]));
}


async function getRetencionesPagoMap(db: any): Promise<Map<string, { cuentaContable: string }>> {
    const snap = await getDocs(collection(db, "retenciones"));
    return new Map(snap.docs.map(d => [d.id, d.data() as { cuentaContable: string }]));
}

async function getRetencionesVentaMap(db: any): Promise<Map<string, { cuentaContable: string }>> {
    const snap = await getDocs(collection(db, "retencionesSufridas"));
    return new Map(snap.docs.map(d => [d.id, d.data() as { cuentaContable: string }]));
}

// --- LOGICA PARA CADA SECCION ---

async function contabilizarVentas(db: any, fechaHasta: Date) {
    const q = query(
        collection(db, "ComprobanteVenta"),
        where("contabilizado", "==", false),
        where("fecha", "<=", fechaHasta)
    );
    const snap = await getDocs(q);
    if (snap.empty) return { count: 0, batch: writeBatch(db), lastNumero: 0 };

    const config = await getImputacionesConfig(db);
    const retencionesMap = await getRetencionesVentaMap(db);
    let ultimoAsientoNumero = await getNextAsientoNumero(db);
    const batch = writeBatch(db);

    const facturas = snap.docs;
    
    const clienteIds = [...new Set(facturas.map(f => f.data().clienteId))];
    const clientesDocs = await fetchDocsInBatches(clienteIds, "clientes", documentId(), db);
    const clientesMap = new Map(clientesDocs.map(c => [c.id, c.data()]));

    const detallesDocs = await fetchDocsInBatches(facturas.map(f => f.id), "DetalleVenta", "ventaId", db);
    const detallesMap = new Map<string, any[]>();
    detallesDocs.forEach(d => {
        const data = d.data();
        if (!detallesMap.has(data.ventaId)) detallesMap.set(data.ventaId, []);
        detallesMap.get(data.ventaId)!.push(data);
    });

    const anexosDocs = await fetchDocsInBatches(facturas.map(f => f.id), "AnexoVenta", "ventaId", db);
    const anexosMap = new Map<string, any[]>();
    anexosDocs.forEach(d => {
        const data = d.data();
        if (!anexosMap.has(data.ventaId)) anexosMap.set(data.ventaId, []);
        anexosMap.get(data.ventaId)!.push(data);
    });

    for (const facturaDoc of facturas) {
        const factura = facturaDoc.data();
        const cliente = clientesMap.get(factura.clienteId);
        const asientoRef = doc(collection(db, "ComprobanteContable"));
        const detallesAsiento: DetalleAsiento[] = [];
        
        // 1. Debe: Cuenta Cliente por el total del comprobante
        detallesAsiento.push({
            cuentaCodigo: cliente?.cuentaContable || config.cuentaContableClientes,
            debe: factura.totalComprobante,
            haber: 0,
        });

        // 2. Haber: Cuentas de Resultado (Ventas) por cada detalle
        const detalles = detallesMap.get(facturaDoc.id) || [];
        detalles.forEach(d => {
            detallesAsiento.push({
                cuentaCodigo: d.cuentaCodigo,
                debe: 0,
                haber: (d.cantidad * d.unitario) + d.exento,
            });
        });
        
        // 3. Haber: IVA Débito Fiscal
        if(factura.totalIva > 0) {
            detallesAsiento.push({
                cuentaCodigo: '20200100', // TODO: Hardcoded IVA Debito Fiscal
                debe: 0,
                haber: factura.totalIva,
            });
        }
        
         // 4. Haber: Retenciones sufridas (son un crédito, pero para balancear el asiento del cliente, se acreditan aquí)
         // Esto es incorrecto. Las retenciones sufridas son un ACTIVO (un crédito a favor nuestro). El asiento correcto es:
         // DEBE: Deudores por Venta (lo que efectivamente nos van a pagar)
         // DEBE: Retenciones Sufridas (el crédito a nuestro favor)
         // HABER: Venta (el ingreso)
         // HABER: IVA Débito Fiscal
         
         const totalNetoACobrar = factura.totalComprobante + (factura.totalRetenciones || 0);

         // ASIENTO CORRECTO
         detallesAsiento.length = 0; // Reset details

         // DEBE: Deudores por Venta (Total de la factura)
        detallesAsiento.push({
            cuentaCodigo: cliente?.cuentaContable || config.cuentaContableClientes,
            debe: factura.totalComprobante,
            haber: 0,
        });
        
        // HABER: Venta (neto gravado + exento)
        detalles.forEach(d => {
            detallesAsiento.push({
                cuentaCodigo: d.cuentaCodigo,
                debe: 0,
                haber: (d.cantidad * d.unitario) + d.exento,
            });
        });

        // HABER: IVA Debito
        if (factura.totalIva > 0) {
            detallesAsiento.push({
                cuentaCodigo: '20200100', // IVA Debito Fiscal
                debe: 0,
                haber: factura.totalIva,
            });
        }


        detallesAsiento.forEach(detalle => {
            if(detalle.cuentaCodigo) {
                const detalleRef = doc(collection(db, "DetalleAsiento"));
                batch.set(detalleRef, { ...detalle, comprobanteContableId: asientoRef.id });
            }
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
    if (snap.empty) return { count: 0, batch: writeBatch(db), lastNumero: 0 };

    const config = await getImputacionesConfig(db);
    const percepcionesMap = await getPercepcionesMap(db);
    let ultimoAsientoNumero = await getNextAsientoNumero(db);
    const batch = writeBatch(db);

    const facturas = snap.docs;
    
    const proveedorIds = [...new Set(facturas.map(f => f.data().proveedorId))];
    const proveedoresDocs = await fetchDocsInBatches(proveedorIds, "proveedores", documentId(), db);
    const proveedoresMap = new Map(proveedoresDocs.map(p => [p.id, p.data()]));

    const detallesDocs = await fetchDocsInBatches(facturas.map(f => f.id), "DetalleCompra", "compraId", db);
    const detallesMap = new Map<string, any[]>();
    detallesDocs.forEach(d => {
        const data = d.data();
        if (!detallesMap.has(data.compraId)) detallesMap.set(data.compraId, []);
        detallesMap.get(data.compraId)!.push(data);
    });

    const anexosDocs = await fetchDocsInBatches(facturas.map(f => f.id), "AnexoCompra", "compraId", db);
    const anexosMap = new Map<string, any[]>();
    anexosDocs.forEach(d => {
        const data = d.data();
        if (!anexosMap.has(data.compraId)) anexosMap.set(data.compraId, []);
        anexosMap.get(data.compraId)!.push(data);
    });

    for (const facturaDoc of facturas) {
        const factura = facturaDoc.data();
        const proveedor = proveedoresMap.get(factura.proveedorId);
        const asientoRef = doc(collection(db, "ComprobanteContable"));
        const detallesAsiento: DetalleAsiento[] = [];

        // 1. Haber: Cuenta Proveedor
        detallesAsiento.push({
            cuentaCodigo: proveedor?.cuentaContable || config.cuentaContableProveedores,
            debe: 0,
            haber: factura.totalComprobante,
        });

        // 2. Debe: Cuentas de Activo/Resultado por cada detalle
        const detalles = detallesMap.get(facturaDoc.id) || [];
        detalles.forEach(d => {
            detallesAsiento.push({
                cuentaCodigo: d.cuentaCodigo,
                debe: (d.cantidad * d.unitario) + d.exento,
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
        
        // 4. Debe: Percepciones
        (anexosMap.get(facturaDoc.id) || []).forEach(d => {
            detallesAsiento.push({
                cuentaCodigo: percepcionesMap.get(d.percepcionId)?.cuentaContable || '',
                debe: d.importe,
                haber: 0,
            });
        });
        
        detallesAsiento.forEach(detalle => {
            if(detalle.cuentaCodigo) {
                const detalleRef = doc(collection(db, "DetalleAsiento"));
                batch.set(detalleRef, { ...detalle, comprobanteContableId: asientoRef.id });
            }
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

async function contabilizarPagos(db: any, fechaHasta: Date) {
    const q = query(
        collection(db, "ReciboPago"),
        where("contabilizado", "==", false),
        where("fecha", "<=", fechaHasta)
    );
    const snap = await getDocs(q);
    if (snap.empty) return { count: 0, batch: writeBatch(db), lastNumero: 0 };

    const config = await getImputacionesConfig(db);
    const mediosMap = await getMediosMap(db);
    const retencionesMap = await getRetencionesPagoMap(db);
    let ultimoAsientoNumero = await getNextAsientoNumero(db);
    const batch = writeBatch(db);

    const recibos = snap.docs;
    const proveedorIds = recibos.map(r => r.data().proveedorId);
    const proveedoresDocs = await fetchDocsInBatches(proveedorIds, "proveedores", documentId(), db);
    const proveedoresMap = new Map(proveedoresDocs.map(p => [p.id, p.data()]));

    const detallesDocs = await fetchDocsInBatches(recibos.map(r => r.id), "DetallePago", "reciboId", db);
    const detallesMap = new Map<string, any[]>();
    detallesDocs.forEach(d => {
        const data = d.data();
        if (!detallesMap.has(data.reciboId)) detallesMap.set(data.reciboId, []);
        detallesMap.get(data.reciboId)!.push(data);
    });
    
    const retencionesDocs = await fetchDocsInBatches(recibos.map(r => r.id), "RetencionPago", "pagoId", db);
    const retencionesPorPagoMap = new Map<string, any[]>();
    retencionesDocs.forEach(d => {
        const data = d.data();
        if (!retencionesPorPagoMap.has(data.pagoId)) retencionesPorPagoMap.set(data.pagoId, []);
        retencionesPorPagoMap.get(data.pagoId)!.push(data);
    });

    for (const reciboDoc of recibos) {
        const recibo = reciboDoc.data();
        const proveedor = proveedoresMap.get(recibo.proveedorId);
        const asientoRef = doc(collection(db, "ComprobanteContable"));
        const detallesAsiento: DetalleAsiento[] = [];

        // 1. Debe: Cuenta Proveedor por el total del recibo
        detallesAsiento.push({
            cuentaCodigo: proveedor?.cuentaContable || config.cuentaContableProveedores,
            debe: recibo.total,
            haber: 0,
        });

        // 2. Haber: Cuentas de Fondos
        (detallesMap.get(reciboDoc.id) || []).forEach(d => {
            detallesAsiento.push({
                cuentaCodigo: mediosMap.get(d.medioFinancieroId)?.cuentaContable || '',
                debe: 0,
                haber: Math.abs(d.importe),
            });
        });
        
        // 3. Haber: Cuentas de Retenciones
        (retencionesPorPagoMap.get(reciboDoc.id) || []).forEach(r => {
             detallesAsiento.push({
                cuentaCodigo: retencionesMap.get(r.retencionId)?.cuentaContable || '',
                debe: 0,
                haber: r.importe,
            });
        });

        detallesAsiento.forEach(detalle => {
             if(detalle.cuentaCodigo) {
                const detalleRef = doc(collection(db, "DetalleAsiento"));
                batch.set(detalleRef, { ...detalle, comprobanteContableId: asientoRef.id });
            }
        });
        
        batch.set(asientoRef, {
            fecha: recibo.fecha,
            periodo: format(recibo.fecha.toDate(), 'MM/yyyy'),
            numero: ultimoAsientoNumero,
            descripcion: `Contabilización de Pago N° ${String(recibo.numero).padStart(8, '0')}`,
            tipo: 'Pagos',
            origenId: reciboDoc.id,
        });
        
        batch.update(reciboDoc.ref, { contabilizado: true, idComprobanteContable: asientoRef.id });
        ultimoAsientoNumero++;
    }

    return { count: recibos.length, batch, lastNumero: ultimoAsientoNumero - 1 };
}

async function contabilizarCobranzas(db: any, fechaHasta: Date) {
    const q = query(
        collection(db, "ReciboCobranza"),
        where("contabilizado", "==", false),
        where("fecha", "<=", fechaHasta)
    );
    const snap = await getDocs(q);
    if (snap.empty) return { count: 0, batch: writeBatch(db), lastNumero: 0 };

    const config = await getImputacionesConfig(db);
    const mediosMap = await getMediosMap(db);
    const retencionesMap = await getRetencionesVentaMap(db);
    let ultimoAsientoNumero = await getNextAsientoNumero(db);
    const batch = writeBatch(db);

    const recibos = snap.docs;
    
    const clienteIds = [...new Set(recibos.map(r => r.data().clienteId))];
    const clientesDocs = await fetchDocsInBatches(clienteIds, "clientes", documentId(), db);
    const clientesMap = new Map(clientesDocs.map(c => [c.id, c.data()]));

    const detallesDocs = await fetchDocsInBatches(recibos.map(r => r.id), "DetalleFondo", "reciboId", db);
    const detallesMap = new Map<string, any[]>();
    detallesDocs.forEach(d => {
        const data = d.data();
        if (!detallesMap.has(data.reciboId)) detallesMap.set(data.reciboId, []);
        detallesMap.get(data.reciboId)!.push(data);
    });
    
    const retencionesDocs = await fetchDocsInBatches(recibos.map(r => r.id), "RetencionesCobranza", "cobranzaId", db);
    const retencionesPorCobranzaMap = new Map<string, any[]>();
    retencionesDocs.forEach(d => {
        const data = d.data();
        if (!retencionesPorCobranzaMap.has(data.cobranzaId)) retencionesPorCobranzaMap.set(data.cobranzaId, []);
        retencionesPorCobranzaMap.get(data.cobranzaId)!.push(data);
    });

    for (const reciboDoc of recibos) {
        const recibo = reciboDoc.data();
        const cliente = clientesMap.get(recibo.clienteId);
        const asientoRef = doc(collection(db, "ComprobanteContable"));
        const detallesAsiento: DetalleAsiento[] = [];

        // 1. Haber: Cuenta Cliente
        detallesAsiento.push({
            cuentaCodigo: cliente?.cuentaContable || config.cuentaContableClientes,
            debe: 0,
            haber: recibo.total,
        });

        // 2. Debe: Cuentas de Fondos
        (detallesMap.get(reciboDoc.id) || []).forEach(d => {
            detallesAsiento.push({
                cuentaCodigo: mediosMap.get(d.medioFinancieroId)?.cuentaContable || '',
                debe: d.importe,
                haber: 0,
            });
        });
        
        // 3. Debe: Cuentas de Retenciones
        (retencionesPorCobranzaMap.get(reciboDoc.id) || []).forEach(r => {
             detallesAsiento.push({
                cuentaCodigo: retencionesMap.get(r.retencionId)?.cuentaContable || '',
                debe: r.importe,
                haber: 0,
            });
        });

        detallesAsiento.forEach(detalle => {
            if(detalle.cuentaCodigo){
                const detalleRef = doc(collection(db, "DetalleAsiento"));
                batch.set(detalleRef, { ...detalle, comprobanteContableId: asientoRef.id });
            }
        });
        
        batch.set(asientoRef, {
            fecha: recibo.fecha,
            periodo: format(recibo.fecha.toDate(), 'MM/yyyy'),
            numero: ultimoAsientoNumero,
            descripcion: `Contabilización de Cobranza N° ${String(recibo.numero).padStart(8, '0')}`,
            tipo: 'Cobranzas',
            origenId: reciboDoc.id,
        });
        
        batch.update(reciboDoc.ref, { contabilizado: true, idComprobanteContable: asientoRef.id });
        ultimoAsientoNumero++;
    }

    return { count: recibos.length, batch, lastNumero: ultimoAsientoNumero - 1 };
}

async function contabilizarTransacciones(db: any, fechaHasta: Date) {
    const q = query(
        collection(db, "ReciboTransaccion"),
        where("contabilizado", "==", false),
        where("fecha", "<=", fechaHasta)
    );
    const snap = await getDocs(q);
    if (snap.empty) return { count: 0, batch: writeBatch(db), lastNumero: 0 };

    const mediosMap = await getMediosMap(db);
    let ultimoAsientoNumero = await getNextAsientoNumero(db);
    const batch = writeBatch(db);

    const transacciones = snap.docs;
    
    const detallesDocs = await fetchDocsInBatches(transacciones.map(t => t.id), "DetalleTransaccion", "transaccionId", db);
    const detallesMap = new Map<string, any[]>();
    detallesDocs.forEach(d => {
        const data = d.data();
        if (!detallesMap.has(data.transaccionId)) detallesMap.set(data.transaccionId, []);
        detallesMap.get(data.transaccionId)!.push(data);
    });
    
    for (const txDoc of transacciones) {
        const transaccion = txDoc.data();
        const asientoRef = doc(collection(db, "ComprobanteContable"));
        const detallesAsiento: DetalleAsiento[] = [];

        (detallesMap.get(txDoc.id) || []).forEach(d => {
            detallesAsiento.push({
                cuentaCodigo: mediosMap.get(d.medioFinancieroId)?.cuentaContable || '',
                debe: d.tipo === 'entrada' ? d.importe : 0,
                haber: d.tipo === 'salida' ? Math.abs(d.importe) : 0,
            });
        });

        detallesAsiento.forEach(detalle => {
            if(detalle.cuentaCodigo){
                const detalleRef = doc(collection(db, "DetalleAsiento"));
                batch.set(detalleRef, { ...detalle, comprobanteContableId: asientoRef.id });
            }
        });
        
        batch.set(asientoRef, {
            fecha: transaccion.fecha,
            periodo: format(transaccion.fecha.toDate(), 'MM/yyyy'),
            numero: ultimoAsientoNumero,
            descripcion: transaccion.descripcionGeneral || `Transacción Financiera N° ${transaccion.numero}`,
            tipo: 'Transacciones',
            origenId: txDoc.id,
        });
        
        batch.update(txDoc.ref, { contabilizado: true, idComprobanteContable: asientoRef.id });
        ultimoAsientoNumero++;
    }

    return { count: transacciones.length, batch, lastNumero: ultimoAsientoNumero - 1 };
}

async function contabilizarOP(db: any, fechaHasta: Date) {
    const q = query(
        collection(db, "MovimientoCostoOP"),
        where("contabilizado", "==", false),
        where("fecha", "<=", fechaHasta)
    );
    const snap = await getDocs(q);
    if (snap.empty) return { count: 0, batch: writeBatch(db), lastNumero: 0 };

    let ultimoAsientoNumero = await getNextAsientoNumero(db);
    const batch = writeBatch(db);
    const articulosMap = await getArticulosMap(db);

    for (const movDoc of snap.docs) {
        const movimiento = movDoc.data();
        const costoTotal = movimiento.cantidad * movimiento.costoUnitario;
        
        let cuentaDebe: string | undefined = undefined;
        let cuentaHaber: string | undefined = undefined;

        if (movimiento.articuloId) {
            const articulo = articulosMap.get(movimiento.articuloId);
            cuentaDebe = articulo?.cuentaContable;
            cuentaHaber = articulo?.cuentaContableActivo;
        } else {
            cuentaDebe = movimiento.cuentaCodigo;
            const config = await getImputacionesConfig(db);
            cuentaHaber = config.cuentaContableProveedores;
        }


        if (!cuentaDebe || !cuentaHaber) {
            console.warn(`No se pudieron determinar las cuentas para el movimiento ${movDoc.id}. Se omite.`);
            continue;
        }

        const asientoRef = doc(collection(db, "ComprobanteContable"));

        const debeRef = doc(collection(db, "DetalleAsiento"));
        batch.set(debeRef, { comprobanteContableId: asientoRef.id, cuentaCodigo: cuentaDebe, debe: costoTotal, haber: 0 });

        const haberRef = doc(collection(db, "DetalleAsiento"));
        batch.set(haberRef, { comprobanteContableId: asientoRef.id, cuentaCodigo: cuentaHaber, debe: 0, haber: costoTotal });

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
        if (count > 0) {
            await batch.commit();
            totalContabilizado += count;
        }
    }
    
    if (seccion === 'compras' || seccion === 'todas') {
         const { count, batch } = await contabilizarCompras(db, fechaHasta);
        if (count > 0) {
            await batch.commit();
            totalContabilizado += count;
        }
    }
    
    if (seccion === 'pagos' || seccion === 'todas') {
        const { count, batch } = await contabilizarPagos(db, fechaHasta);
        if (count > 0) {
            await batch.commit();
            totalContabilizado += count;
        }
    }
    
    if (seccion === 'cobranzas' || seccion === 'todas') {
        const { count, batch } = await contabilizarCobranzas(db, fechaHasta);
        if (count > 0) {
            await batch.commit();
            totalContabilizado += count;
        }
    }

    if (seccion === 'transacciones' || seccion === 'todas') {
        const { count, batch } = await contabilizarTransacciones(db, fechaHasta);
        if (count > 0) {
            await batch.commit();
            totalContabilizado += count;
        }
    }

    if (seccion === 'op' || seccion === 'todas') {
        const { count, batch } = await contabilizarOP(db, fechaHasta);
        if (count > 0) {
            await batch.commit();
            totalContabilizado += count;
        }
    }
    
    if (totalContabilizado > 0) {
        return { message: `Se generaron ${totalContabilizado} asientos contables.`, count: totalContabilizado };
    } else {
        return { message: `No se encontraron nuevos movimientos para contabilizar en la sección "${seccion}" hasta el período ${periodo}.`, count: 0 };
    }
}

    