
'use server';

import { getFirebaseInstances } from '@/lib/firebase';
import { initializeApp } from 'firebase/app';
import { getFirestore, collection, getDocs, query, where, Timestamp, writeBatch, doc, getDoc, orderBy, limit, documentId, WriteBatch, Firestore } from 'firebase/firestore';
import { parse, lastDayOfMonth } from 'date-fns';
import { fetchDocsInBatches } from '@/lib/utils';
import type { Company } from '@/lib/company-config';
import { COMPANY_CATALOG_CONFIG } from '@/lib/company-config';
import type { Account } from '@/components/account-form-dialog';
import type { Articulo } from '@/components/articulo-form-dialog';
import { DetalleAsiento } from '@/components/asiento-contable-form-dialog';

type Seccion = "todas" | "compras" | "ventas" | "pagos" | "cobranzas" | "transacciones" | "op";

async function getCompanyConfigById(companyId: string): Promise<Company> {
    const appName = `catalog-fetcher-${Date.now()}-${Math.random()}`;
    const catalogApp = initializeApp(COMPANY_CATALOG_CONFIG.config, appName);
    const catalogDb = getFirestore(catalogApp);
    
    const companyDocRef = doc(catalogDb, "companies_config", companyId);
    const docSnap = await getDoc(companyDocRef);

    if (!docSnap.exists()) {
        throw new Error(`Configuration for company ID "${companyId}" not found in catalog.`);
    }
    return docSnap.data() as Company;
}


async function getNextAsientoNumero(db: Firestore): Promise<number> {
    const configDocRef = doc(db, "configuracion", "numeracion");
    const docSnap = await getDoc(configDocRef);

    if (docSnap.exists()) {
        const lastManual = docSnap.data().ultimoAsientoContable || 0;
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

    return Math.max(lastAuto, 999) + 1;
}

async function getImputacionesConfig(db: Firestore) {
    const configDoc = await getDoc(doc(db, "configuracion", "imputacionesConfig"));
    if (!configDoc.exists()) {
        throw new Error("No se encontró la configuración de imputaciones generales para clientes y proveedores.");
    }
    return configDoc.data();
}

async function getArticulosMap(db: Firestore): Promise<Map<string, Articulo>> {
    const snap = await getDocs(collection(db, "articulos"));
    return new Map(snap.docs.map(d => [d.id, {id: d.id, ...d.data()} as Articulo]));
}

async function getMediosMap(db: Firestore): Promise<Map<string, { cuentaContable: string }>> {
    const snap = await getDocs(collection(db, "mediosFinancieros"));
    return new Map(snap.docs.map(d => [d.id, d.data() as { cuentaContable: string }]));
}

async function getPercepcionesMap(db: Firestore): Promise<Map<string, { cuentaContable: string }>> {
    const snap = await getDocs(collection(db, "percepciones"));
    return new Map(snap.docs.map(d => [d.id, d.data() as { cuentaContable: string }]));
}

async function getRetencionesPagoMap(db: Firestore): Promise<Map<string, { cuentaContable: string }>> {
    const snap = await getDocs(collection(db, "retenciones"));
    return new Map(snap.docs.map(d => [d.id, d.data() as { cuentaContable: string }]));
}

async function getRetencionesVentaMap(db: Firestore): Promise<Map<string, { cuentaContable: string }>> {
    const snap = await getDocs(collection(db, "retencionesSufridas"));
    return new Map(snap.docs.map(d => [d.id, d.data() as { cuentaContable: string }]));
}

// --- LOGICA PARA CADA SECCION ---

type ContabilizacionResult = {
    count: number;
    batch: WriteBatch;
    nextNumero: number;
};


async function contabilizarVentas(company: Company, db: Firestore, fechaHasta: Date, batch: WriteBatch, startNumero: number): Promise<ContabilizacionResult> {
    const q = query(
        collection(db, "ComprobanteVenta"),
        where("contabilizado", "==", false)
    );
    const snap = await getDocs(q);
    const facturasPendientes = snap.docs.filter(doc => (doc.data().fecha as Timestamp).toDate() <= fechaHasta);

    if (facturasPendientes.length === 0) return { count: 0, batch, nextNumero: startNumero };

    const config = await getImputacionesConfig(db);
    const retencionesVentaMap = await getRetencionesVentaMap(db);
    let currentNumero = startNumero;
    
    const facturas = facturasPendientes;
    
    const clienteIds = [...new Set(facturas.map(f => f.data().clienteId))];
    const clientesDocs = clienteIds.length > 0 ? await fetchDocsInBatches(clienteIds, "clientes", documentId(), db) : [];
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

        const totalFactura = factura.totalComprobante;
        const totalRetenciones = factura.totalRetenciones || 0;
        
        detallesAsiento.push({
            cuentaCodigo: cliente?.cuentaContable || config.cuentaContableClientes,
            debe: totalFactura + totalRetenciones, 
            haber: 0,
        });

        (anexosMap.get(facturaDoc.id) || []).forEach(d => {
            const cuentaRetencion = retencionesVentaMap.get(d.retencionId)?.cuentaContable || '';
            if (cuentaRetencion) {
                detallesAsiento.push({
                    cuentaCodigo: cuentaRetencion,
                    debe: d.importe,
                    haber: 0,
                });
            }
        });
        
        const detalles = detallesMap.get(facturaDoc.id) || [];
        detalles.forEach(d => {
            const gravado = d.cantidad * d.unitario;
            if (gravado > 0) {
                 detallesAsiento.push({ cuentaCodigo: d.cuentaCodigo, debe: 0, haber: gravado });
            }
            if (d.exento > 0) {
                 detallesAsiento.push({ cuentaCodigo: d.cuentaCodigo, debe: 0, haber: d.exento });
            }
        });
        
        if(factura.totalIva > 0) {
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
            numero: currentNumero,
            descripcion: `Contabilización de Venta N° ${factura.numero}`,
            tipo: 'Venta',
            origenId: facturaDoc.id,
        });
        
        batch.update(facturaDoc.ref, { contabilizado: true, idComprobanteContable: asientoRef.id });
        currentNumero++;
    }

    return { count: facturas.length, batch, nextNumero: currentNumero };
}

async function contabilizarCompras(company: Company, db: Firestore, fechaHasta: Date, batch: WriteBatch, startNumero: number): Promise<ContabilizacionResult> {
     const q = query(
        collection(db, "ComprobanteCompra"),
        where("contabilizado", "==", false)
    );
    const snap = await getDocs(q);
    
    const facturasPendientes = snap.docs.filter(doc => (doc.data().fecha as Timestamp).toDate() <= fechaHasta);

    if (facturasPendientes.length === 0) return { count: 0, batch, nextNumero: startNumero };

    const config = await getImputacionesConfig(db);
    const percepcionesMap = await getPercepcionesMap(db);
    let currentNumero = startNumero;
    
    const facturas = facturasPendientes;
    
    const proveedorIds = [...new Set(facturas.map(f => f.data().proveedorId))];
    const proveedoresDocs = proveedorIds.length > 0 ? await fetchDocsInBatches(proveedorIds, "proveedores", documentId(), db) : [];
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
            const gravado = d.cantidad * d.unitario;
            if (gravado > 0) {
                 detallesAsiento.push({ cuentaCodigo: d.cuentaCodigo, debe: gravado, haber: 0 });
            }
            if (d.exento > 0) {
                 detallesAsiento.push({ cuentaCodigo: d.cuentaCodigo, debe: d.exento, haber: 0 });
            }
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
            const cuentaPercepcion = percepcionesMap.get(d.percepcionId)?.cuentaContable || '';
            if (cuentaPercepcion) {
                detallesAsiento.push({
                    cuentaCodigo: cuentaPercepcion,
                    debe: d.importe,
                    haber: 0,
                });
            }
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
            numero: currentNumero,
            descripcion: `Contabilización de Compra N° ${factura.numero}`,
            tipo: 'Compra',
            origenId: facturaDoc.id,
        });
        
        batch.update(facturaDoc.ref, { contabilizado: true, idComprobanteContable: asientoRef.id });
        currentNumero++;
    }

    return { count: facturas.length, batch, nextNumero: currentNumero };
}

async function contabilizarPagos(company: Company, db: Firestore, fechaHasta: Date, batch: WriteBatch, startNumero: number): Promise<ContabilizacionResult> {
    const q = query(
        collection(db, "ReciboPago"),
        where("contabilizado", "==", false)
    );
    const snap = await getDocs(q);
    const recibosPendientes = snap.docs.filter(doc => (doc.data().fecha as Timestamp).toDate() <= fechaHasta);
    
    if (recibosPendientes.length === 0) return { count: 0, batch, nextNumero: startNumero };

    const config = await getImputacionesConfig(db);
    const mediosMap = await getMediosMap(db);
    const retencionesMap = await getRetencionesPagoMap(db);
    let currentNumero = startNumero;
    
    const recibos = recibosPendientes;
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
        
        let totalRetenciones = 0;
        (retencionesPorPagoMap.get(reciboDoc.id) || []).forEach(r => {
            totalRetenciones += r.importe;
        });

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
            const cuentaRetencion = retencionesMap.get(r.retencionId)?.cuentaContable || '';
            if (cuentaRetencion) {
                detallesAsiento.push({
                    cuentaCodigo: cuentaRetencion,
                    debe: 0, // Las retenciones son un pasivo que aumenta, va al haber
                    haber: r.importe,
                });
            }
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
            numero: currentNumero,
            descripcion: `Contabilización de Pago N° ${String(recibo.numero).padStart(8, '0')}`,
            tipo: 'Pagos',
            origenId: reciboDoc.id,
        });
        
        batch.update(reciboDoc.ref, { contabilizado: true, idComprobanteContable: asientoRef.id });
        currentNumero++;
    }

    return { count: recibos.length, batch, nextNumero: currentNumero };
}

async function contabilizarCobranzas(company: Company, db: Firestore, fechaHasta: Date, batch: WriteBatch, startNumero: number): Promise<ContabilizacionResult> {
    const q = query(
        collection(db, "ReciboCobranza"),
        where("contabilizado", "==", false)
    );
    const snap = await getDocs(q);
    const recibosPendientes = snap.docs.filter(doc => (doc.data().fecha as Timestamp).toDate() <= fechaHasta);
    
    if (recibosPendientes.length === 0) return { count: 0, batch, nextNumero: startNumero };

    const config = await getImputacionesConfig(db);
    const mediosMap = await getMediosMap(db);
    const retencionesMap = await getRetencionesVentaMap(db);
    let currentNumero = startNumero;

    const recibos = recibosPendientes;
    
    const clienteIds = [...new Set(recibos.map(r => r.data().clienteId))];
    const clientesDocs = clienteIds.length > 0 ? await fetchDocsInBatches(clienteIds, "clientes", documentId(), db) : [];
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
        
        // 1. Haber: Cuenta Cliente por el total que se cancela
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
                descripcion: d.chequeNumero ? `Cheque N° ${d.chequeNumero} - Banco ${d.banco || ''}`: undefined,
            });
        });
        
        // 3. Debe: Cuentas de Retenciones Sufridas
        (retencionesPorCobranzaMap.get(reciboDoc.id) || []).forEach(r => {
             const cuentaRetencion = retencionesMap.get(r.retencionId)?.cuentaContable || '';
             if (cuentaRetencion) {
                detallesAsiento.push({
                    cuentaCodigo: cuentaRetencion,
                    debe: r.importe,
                    haber: 0,
                });
            }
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
            numero: currentNumero,
            descripcion: `Contabilización de Cobranza N° ${String(recibo.numero).padStart(8, '0')}`,
            tipo: 'Cobranzas',
            origenId: reciboDoc.id,
        });
        
        batch.update(reciboDoc.ref, { contabilizado: true, idComprobanteContable: asientoRef.id });
        currentNumero++;
    }

    return { count: recibos.length, batch, nextNumero: currentNumero };
}

async function contabilizarTransacciones(company: Company, db: Firestore, fechaHasta: Date, batch: WriteBatch, startNumero: number): Promise<ContabilizacionResult> {
    const q = query(
        collection(db, "ReciboTransaccion"),
        where("contabilizado", "==", false)
    );
    const snap = await getDocs(q);
    const transaccionesPendientes = snap.docs.filter(doc => (doc.data().fecha as Timestamp).toDate() <= fechaHasta);
    
    if (transaccionesPendientes.length === 0) return { count: 0, batch, nextNumero: startNumero };

    const mediosMap = await getMediosMap(db);
    let currentNumero = startNumero;
    
    const transacciones = transaccionesPendientes;
    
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
            const importe = Math.abs(d.importe);
            detallesAsiento.push({
                cuentaCodigo: mediosMap.get(d.medioFinancieroId)?.cuentaContable || '',
                debe: d.tipo === 'entrada' ? importe : 0,
                haber: d.tipo === 'salida' ? importe : 0,
                descripcion: d.chequeNumero ? `Cheque N° ${d.chequeNumero} - Banco ${d.banco || ''}` : '',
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
            numero: currentNumero,
            descripcion: transaccion.descripcionGeneral || `Transacción Financiera N° ${transaccion.numero}`,
            tipo: 'Transacciones',
            origenId: txDoc.id,
        });
        
        batch.update(txDoc.ref, { contabilizado: true, idComprobanteContable: asientoRef.id });
        currentNumero++;
    }

    return { count: transacciones.length, batch, nextNumero: currentNumero };
}

async function contabilizarOP(company: Company, db: Firestore, fechaHasta: Date, batch: WriteBatch, startNumero: number): Promise<ContabilizacionResult> {
    const q = query(
        collection(db, "MovimientoCostoOP"),
        where("contabilizado", "==", false)
    );
    const snap = await getDocs(q);
    const movimientosPendientes = snap.docs.filter(doc => (doc.data().fecha as Timestamp).toDate() <= fechaHasta);

    if (movimientosPendientes.length === 0) return { count: 0, batch, nextNumero: startNumero };

    let currentNumero = startNumero;
    const articulosMap = await getArticulosMap(db);

    for (const movDoc of movimientosPendientes) {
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
            numero: currentNumero,
            descripcion: `Contabilización OP: ${movimiento.concepto || movimiento.articuloNombre}`,
            tipo: 'OP',
            origenId: movDoc.id,
        });
        
        batch.update(movDoc.ref, { contabilizado: true, idComprobanteContable: asientoRef.id });
        currentNumero++;
    }

    return { count: snap.docs.length, batch, nextNumero: currentNumero };
}


// --- FUNCION PRINCIPAL ---

export async function contabilizarSeccion(seccion: Seccion, periodo: string, companyId: string) {
    const company = await getCompanyConfigById(companyId);
    const { db } = getFirebaseInstances(company);

    const [mes, anio] = periodo.split('/');
    const fechaHasta = lastDayOfMonth(new Date(parseInt(anio), parseInt(mes) - 1));

    let totalContabilizado = 0;
    let nextNumero = await getNextAsientoNumero(db);
    const mainBatch = writeBatch(db);

    const processSection = async (
        sec: Seccion,
        contabilizarFn: (company: Company, db: Firestore, fecha: Date, b: WriteBatch, num: number) => Promise<ContabilizacionResult>
    ) => {
        const result = await contabilizarFn(company, db, fechaHasta, mainBatch, nextNumero);
        totalContabilizado += result.count;
        nextNumero = result.nextNumero;
    };
    
    const sectionMap = {
        'compras': contabilizarCompras,
        'ventas': contabilizarVentas,
        'pagos': contabilizarPagos,
        'cobranzas': contabilizarCobranzas,
        'transacciones': contabilizarTransacciones,
        'op': contabilizarOP
    };

    if (seccion === 'todas') {
        for (const fn of Object.values(sectionMap)) {
            await processSection(seccion, fn);
        }
    } else if (sectionMap[seccion]) {
        await processSection(seccion, sectionMap[seccion]);
    }
    
    if (totalContabilizado > 0) {
        await mainBatch.commit();
        return { message: `Se generaron ${totalContabilizado} asientos contables.`, count: totalContabilizado };
    } else {
        return { message: `No se encontraron nuevos movimientos para contabilizar en la sección "${seccion}" para el período ${periodo}.`, count: 0 };
    }
}

export async function revertirContabilizacionSeccion(seccion: Seccion, periodo: string, companyId: string) {
    const company = await getCompanyConfigById(companyId);
    const { db } = getFirebaseInstances(company);

    const tipoAsientoMap = {
        compras: 'Compra',
        ventas: 'Venta',
        pagos: 'Pagos',
        cobranzas: 'Cobranzas',
        transacciones: 'Transacciones',
        op: 'OP',
    };
    const tipoAsiento = tipoAsientoMap[seccion as keyof typeof tipoAsientoMap];

    if (!tipoAsiento) {
        throw new Error("Sección no válida para revertir.");
    }
    
    const qAsientos = query(
        collection(db, "ComprobanteContable"), 
        where("tipo", "==", tipoAsiento),
        where("periodo", "==", periodo)
    );
    const asientosSnap = await getDocs(qAsientos);

    if (asientosSnap.empty) {
        return { message: `No se encontraron asientos para revertir en la sección "${seccion}" para el período ${periodo}.`, count: 0 };
    }
    
    let count = 0;
    const batch = writeBatch(db);
    const origenIdsPorColeccion: Record<string, string[]> = {};

    // Collect all origin IDs and mark asientos for deletion
    asientosSnap.forEach(asientoDoc => {
        const asiento = asientoDoc.data();
        let collectionName = '';
         switch (asiento.tipo) {
            case 'Compra': collectionName = 'ComprobanteCompra'; break;
            case 'Venta': collectionName = 'ComprobanteVenta'; break;
            case 'Pagos': collectionName = 'ReciboPago'; break;
            case 'Cobranzas': collectionName = 'ReciboCobranza'; break;
            case 'Transacciones': collectionName = 'ReciboTransaccion'; break;
            case 'OP': collectionName = 'MovimientoCostoOP'; break;
        }

        if (collectionName && asiento.origenId) {
            if (!origenIdsPorColeccion[collectionName]) {
                origenIdsPorColeccion[collectionName] = [];
            }
            origenIdsPorColeccion[collectionName].push(asiento.origenId);
        }
        
        batch.delete(asientoDoc.ref);
        count++;
    });

    // Mark original documents as not 'contabilizado'
    for (const [collectionName, ids] of Object.entries(origenIdsPorColeccion)) {
        const originDocs = await fetchDocsInBatches(ids, collectionName, documentId(), db);
        originDocs.forEach(doc => {
            batch.update(doc.ref, { contabilizado: false, idComprobanteContable: null });
        });
    }
    
    // Delete all DetalleAsiento documents
    const asientosIds = asientosSnap.docs.map(d => d.id);
    const detallesDocs = await fetchDocsInBatches(asientosIds, "DetalleAsiento", "comprobanteContableId", db);
    detallesDocs.forEach(doc => {
        batch.delete(doc.ref);
    });

    await batch.commit();

    return { message: `Se revirtieron y eliminaron ${count} asientos contables.`, count };
}

    