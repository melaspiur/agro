
'use server';

import { initializeApp, getApps, deleteApp } from 'firebase/admin/app';
import { getFirestore, collection, getDocs, query, where, Timestamp, writeBatch, doc, getDoc, orderBy, limit, documentId, WriteBatch, Firestore } from 'firebase/firestore';
import { parse, lastDayOfMonth, format } from 'date-fns';
import { fetchDocsInBatches } from '@/lib/utils';
import type { Company } from '@/lib/company-config';
import { COMPANY_CATALOG_CONFIG } from '@/lib/company-config';
import type { Account } from '@/components/account-form-dialog';
import type { Articulo } from '@/components/articulo-form-dialog';
import { DetalleAsiento } from '@/components/asiento-contable-form-dialog';
import { getFirebaseInstances } from '@/lib/firebase';
import { errorEmitter } from '@/lib/error-emitter';
import { FirestorePermissionError, type SecurityRuleContext } from '@/lib/errors';
import { credential } from 'firebase-admin';


type Seccion = "todas" | "compras" | "ventas" | "pagos" | "cobranzas" | "transacciones" | "op";
type ErrorInfo = { comprobanteOrigen: string; numero: string | number; motivo: string; };


async function getCompanyConfigById(companyId: string): Promise<Company> {
    const { db } = getFirebaseInstances(COMPANY_CATALOG_CONFIG);
    const companyDocRef = doc(db, "companies_config", companyId);
    const docSnap = await getDoc(companyDocRef).catch(e => {
        errorEmitter.emit('permission-error', new FirestorePermissionError({ path: `companies_config/${companyId}`, operation: 'get' }));
        throw e;
    });

    if (!docSnap.exists()) {
        throw new Error(`Configuration for company ID "${companyId}" not found in catalog.`);
    }
    return docSnap.data() as Company;
}


async function getNextAsientoNumero(db: Firestore): Promise<number> {
    const configDocRef = doc(db, "configuracion", "numeracion");
    const docSnap = await getDoc(configDocRef).catch(e => {
        errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'configuracion/numeracion', operation: 'get' }));
        throw e;
    });

    if (docSnap.exists()) {
        const lastManual = docSnap.data().ultimoAsientoContable || 0;
    }
    
    const q = query(
        collection(db, "ComprobanteContable"), 
        orderBy("numero", "desc"),
        where("numero", ">=", 1000),
        limit(1)
    );
    const lastAutoSnap = await getDocs(q).catch(e => {
        errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'ComprobanteContable', operation: 'list' }));
        throw e;
    });

    const lastAuto = lastAutoSnap.empty ? 999 : lastAutoSnap.docs[0].data().numero;

    return Math.max(lastAuto, 999) + 1;
}

async function getImputacionesConfig(db: Firestore) {
    const configDoc = await getDoc(doc(db, "configuracion", "imputacionesConfig")).catch(e => {
        errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'configuracion/imputacionesConfig', operation: 'get' }));
        throw e;
    });
    if (!configDoc.exists()) {
        throw new Error("No se encontró la configuración de imputaciones generales para clientes y proveedores.");
    }
    return configDoc.data();
}

async function getArticulosMap(db: Firestore): Promise<Map<string, Articulo>> {
    const snap = await getDocs(collection(db, "articulos")).catch(e => {
        errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'articulos', operation: 'list' }));
        throw e;
    });
    return new Map(snap.docs.map(d => [d.id, {id: d.id, ...d.data()} as Articulo]));
}

async function getMediosMap(db: Firestore): Promise<Map<string, { cuentaContable: string }>> {
    const snap = await getDocs(collection(db, "mediosFinancieros")).catch(e => {
        errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'mediosFinancieros', operation: 'list' }));
        throw e;
    });
    return new Map(snap.docs.map(d => [d.id, d.data() as { cuentaContable: string }]));
}

async function getPercepcionesMap(db: Firestore): Promise<Map<string, { cuentaContable: string }>> {
    const snap = await getDocs(collection(db, "percepciones")).catch(e => {
        errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'percepciones', operation: 'list' }));
        throw e;
    });
    return new Map(snap.docs.map(d => [d.id, d.data() as { cuentaContable: string }]));
}

async function getRetencionesPagoMap(db: Firestore): Promise<Map<string, { cuentaContable: string }>> {
    const retencionesMap = new Map<string, { cuentaContable: string }>();

    const retencionesConfigDoc = await getDoc(doc(db, "configuracion", "retencionesConfig")).catch(e => {
        errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'configuracion/retencionesConfig', operation: 'get' }));
        throw e;
    });
    if (retencionesConfigDoc.exists() && retencionesConfigDoc.data().cuentaContableIIBB) {
        retencionesMap.set('iibb', { cuentaContable: retencionesConfigDoc.data().cuentaContableIIBB });
    }

    const retGenSnap = await getDocs(collection(db, "retenciones")).catch(e => {
        errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'retenciones', operation: 'list' }));
        throw e;
    });
    retGenSnap.forEach(doc => {
        if(doc.data().cuentaContable){
             retencionesMap.set(doc.id, { cuentaContable: doc.data().cuentaContable });
        }
    });
    
    const retGananciasSnap = await getDocs(collection(db, "retencionesGanancias")).catch(e => {
        errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'retencionesGanancias', operation: 'list' }));
        throw e;
    });
    retGananciasSnap.forEach(doc => {
        if(doc.data().cuentaContable) {
            retencionesMap.set(doc.id, { cuentaContable: doc.data().cuentaContable });
        }
    });
    
    return retencionesMap;
}

async function getRetencionesVentaMap(db: Firestore): Promise<Map<string, { cuentaContable: string }>> {
    const snap = await getDocs(collection(db, "retencionesSufridas")).catch(e => {
        errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'retencionesSufridas', operation: 'list' }));
        throw e;
    });
    return new Map(snap.docs.map(d => [d.id, d.data() as { cuentaContable: string }]));
}

// --- LOGICA PARA CADA SECCION ---

type ContabilizacionResult = {
    count: number;
    batch: WriteBatch;
    nextNumero: number;
    errors: ErrorInfo[];
};


async function contabilizarVentas(company: Company, db: Firestore, periodoContableHasta: string, batch: WriteBatch, startNumero: number): Promise<ContabilizacionResult> {
    const q = query(collection(db, "ComprobanteVenta"), where("contabilizado", "==", false));
    const snap = await getDocs(q).catch(e => {
        errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'ComprobanteVenta', operation: 'list' }));
        throw e;
    });
    const errors: ErrorInfo[] = [];
    
    const facturas = snap.docs.filter(doc => {
        const periodoDoc = doc.data().periodo;
        if (!periodoDoc || !/^\d{2}\/\d{4}$/.test(periodoDoc)) return false;
        
        const [mesDoc, anioDoc] = periodoDoc.split('/');
        const [mesHasta, anioHasta] = periodoContableHasta.split('/');
        
        return new Date(`${anioDoc}-${mesDoc}-01`) <= new Date(`${anioHasta}-${mesHasta}-01`);
    });

    if (facturas.length === 0) return { count: 0, batch, nextNumero: startNumero, errors };

    const config = await getImputacionesConfig(db);
    if(!config.cuentaIvaVentas){
        throw new Error("La cuenta contable para IVA Ventas (Débito Fiscal) no está configurada en Imputaciones Varias.");
    }
    const retencionesVentaMap = await getRetencionesVentaMap(db);
    let currentNumero = startNumero;
    
    const clienteIds = [...new Set(facturas.map(f => f.data().clienteId))];
    const clientesDocs = clienteIds.length > 0 ? await fetchDocsInBatches(clienteIds, "clientes", documentId(), db).catch(e => {
        errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'clientes', operation: 'list' }));
        throw e;
    }) : [];
    const clientesMap = new Map(clientesDocs.map(c => [c.id, c.data()]));

    const detallesDocs = await fetchDocsInBatches(facturas.map(f => f.id), "DetalleVenta", "ventaId", db).catch(e => {
        errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'DetalleVenta', operation: 'list' }));
        throw e;
    });
    const detallesMap = new Map<string, any[]>();
    detallesDocs.forEach(d => {
        const data = d.data();
        if (!detallesMap.has(data.ventaId)) detallesMap.set(data.ventaId, []);
        detallesMap.get(data.ventaId)!.push(data);
    });
    
    const anexosDocs = await fetchDocsInBatches(facturas.map(f => f.id), "AnexoVenta", "ventaId", db).catch(e => {
        errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'AnexoVenta', operation: 'list' }));
        throw e;
    });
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

        const nombreCliente = cliente?.nombre || 'Consumidor Final';
        const descripcionGeneral = `Venta a ${nombreCliente} - Fac N° ${factura.numero}`;
        
        const totalNetoGravado = factura.totalGravado || 0;
        const totalExento = factura.totalExento || 0;
        const totalIva = factura.totalIva || 0;
        const totalRetenciones = factura.totalRetenciones || 0;

        detallesAsiento.push({
            cuentaCodigo: cliente?.cuentaContable || config.cuentaContableClientes,
            debe: (totalNetoGravado + totalExento + totalIva) - totalRetenciones,
            haber: 0,
            descripcion: `Venta a ${nombreCliente}` || '',
        });

        (anexosMap.get(facturaDoc.id) || []).forEach(d => {
            const cuentaRetencion = retencionesVentaMap.get(d.retencionId)?.cuentaContable || '';
            if (cuentaRetencion) {
                detallesAsiento.push({
                    cuentaCodigo: cuentaRetencion,
                    debe: d.importe,
                    haber: 0,
                    descripcion: `Venta a ${nombreCliente} - ${d.retencionNombre || ''}` || '',
                });
            }
        });
        
        const detalles = detallesMap.get(facturaDoc.id) || [];
        detalles.forEach(d => {
            const gravado = d.cantidad * d.unitario;
            if (gravado > 0) {
                 detallesAsiento.push({ cuentaCodigo: d.cuentaCodigo, debe: 0, haber: gravado, descripcion: `Venta a ${nombreCliente}` || '' });
            } else if (gravado < 0) {
                 detallesAsiento.push({ cuentaCodigo: d.cuentaCodigo, debe: Math.abs(gravado), haber: 0, descripcion: `Venta a ${nombreCliente}` || '' });
            }

            if (d.exento > 0) {
                 detallesAsiento.push({ cuentaCodigo: d.cuentaCodigo, debe: 0, haber: d.exento, descripcion: `Venta a ${nombreCliente}` || '' });
            }
        });
        
        if(factura.totalIva > 0) {
            detallesAsiento.push({
                cuentaCodigo: config.cuentaIvaVentas,
                debe: 0,
                haber: factura.totalIva,
                descripcion: `Venta a ${nombreCliente}` || '',
            });
        }
        
        const totalDebe = detallesAsiento.reduce((sum, d) => sum + (d.debe || 0), 0);
        const totalHaber = detallesAsiento.reduce((sum, d) => sum + (d.haber || 0), 0);

        if (Math.abs(totalDebe - totalHaber) > 0.01) {
            errors.push({ comprobanteOrigen: 'ComprobanteVenta', numero: factura.numero, motivo: `Desbalance: Debe ${totalDebe.toFixed(2)} vs Haber ${totalHaber.toFixed(2)}` });
            continue; // Skip this entry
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
            descripcion: descripcionGeneral,
            tipo: 'Venta',
            origenId: facturaDoc.id,
        });
        
        batch.update(facturaDoc.ref, { contabilizado: true, idComprobanteContable: asientoRef.id });
        currentNumero++;
    }

    return { count: facturas.length - errors.length, batch, nextNumero: currentNumero, errors };
}


async function contabilizarCompras(company: Company, db: Firestore, periodoContableHasta: string, batch: WriteBatch, startNumero: number): Promise<ContabilizacionResult> {
    const q = query(collection(db, "ComprobanteCompra"), where("contabilizado", "==", false));
    const snap = await getDocs(q).catch(e => {
        errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'ComprobanteCompra', operation: 'list' }));
        throw e;
    });
    const errors: ErrorInfo[] = [];

    const facturas = snap.docs.filter(doc => {
        const periodoDoc = doc.data().periodo;
        if (!periodoDoc || !/^\d{2}\/\d{4}$/.test(periodoDoc)) return false;
        
        const [mesDoc, anioDoc] = periodoDoc.split('/');
        const [mesHasta, anioHasta] = periodoContableHasta.split('/');
        
        return new Date(`${anioDoc}-${mesDoc}-01`) <= new Date(`${anioHasta}-${mesHasta}-01`);
    });

    if (facturas.length === 0) return { count: 0, batch, nextNumero: startNumero, errors };

    const config = await getImputacionesConfig(db);
    if(!config.cuentaIvaCompras){
        throw new Error("La cuenta contable para IVA Compras (Crédito Fiscal) no está configurada en Imputaciones Varias.");
    }
    const percepcionesMap = await getPercepcionesMap(db);
    let currentNumero = startNumero;
    
    const proveedorIds = [...new Set(facturas.map(f => f.data().proveedorId))];
    const proveedoresDocs = proveedorIds.length > 0 ? await fetchDocsInBatches(proveedorIds, "proveedores", documentId(), db).catch(e => {
        errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'proveedores', operation: 'list' }));
        throw e;
    }) : [];
    const proveedoresMap = new Map(proveedoresDocs.map(p => [p.id, p.data()]));

    const detallesDocs = await fetchDocsInBatches(facturas.map(f => f.id), "DetalleCompra", "compraId", db).catch(e => {
        errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'DetalleCompra', operation: 'list' }));
        throw e;
    });
    const detallesMap = new Map<string, any[]>();
    detallesDocs.forEach(d => {
        const data = d.data();
        if (!detallesMap.has(data.compraId)) detallesMap.set(data.compraId, []);
        detallesMap.get(data.compraId)!.push(data);
    });

    const anexosDocs = await fetchDocsInBatches(facturas.map(f => f.id), "AnexoCompra", "compraId", db).catch(e => {
        errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'AnexoCompra', operation: 'list' }));
        throw e;
    });
    const anexosMap = new Map<string, any[]>();
    anexosDocs.forEach(d => {
        const data = d.data();
        if (!anexosMap.has(data.compraId)) anexosMap.set(data.compraId, []);
        anexosMap.get(data.compraId)!.push(data);
    });

    for (const facturaDoc of facturas) {
        const factura = facturaDoc.data();
        const proveedor = proveedoresMap.get(factura.proveedorId);
        const nombreProveedor = proveedor?.nombre || 'Proveedor Desconocido';
        const asientoRef = doc(collection(db, "ComprobanteContable"));
        const detallesAsiento: DetalleAsiento[] = [];
        const descripcionGeneral = `Compra a ${nombreProveedor} - Fac N° ${factura.numero}`;

        detallesAsiento.push({
            cuentaCodigo: proveedor?.cuentaContable || config.cuentaContableProveedores,
            debe: 0,
            haber: factura.totalComprobante,
            descripcion: `Compra a ${nombreProveedor}` || '',
        });

        const detalles = detallesMap.get(facturaDoc.id) || [];
        detalles.forEach(d => {
            const gravado = d.cantidad * d.unitario;
            if (gravado > 0) {
                 detallesAsiento.push({ cuentaCodigo: d.cuentaCodigo, debe: gravado, haber: 0, descripcion: `Compra a ${nombreProveedor}` || '' });
            }
            if (d.exento > 0) {
                 detallesAsiento.push({ cuentaCodigo: d.cuentaCodigo, debe: d.exento, haber: 0, descripcion: `Compra a ${nombreProveedor}` || '' });
            }
        });
        
        if(factura.totalIva > 0) {
            detallesAsiento.push({
                cuentaCodigo: config.cuentaIvaCompras,
                debe: factura.totalIva,
                haber: 0,
                descripcion: `Compra a ${nombreProveedor}` || '',
            });
        }
        
        (anexosMap.get(facturaDoc.id) || []).forEach(d => {
            const cuentaPercepcion = percepcionesMap.get(d.percepcionId)?.cuentaContable || '';
            if (cuentaPercepcion) {
                detallesAsiento.push({
                    cuentaCodigo: cuentaPercepcion,
                    debe: d.importe,
                    haber: 0,
                    descripcion: `Compra a ${nombreProveedor} - ${d.percepcionNombre || ''}` || '',
                });
            }
        });

        const totalDebe = detallesAsiento.reduce((sum, d) => sum + (d.debe || 0), 0);
        const totalHaber = detallesAsiento.reduce((sum, d) => sum + (d.haber || 0), 0);

        if (Math.abs(totalDebe - totalHaber) > 0.01) {
            errors.push({ comprobanteOrigen: 'ComprobanteCompra', numero: factura.numero, motivo: `Desbalance: Debe ${totalDebe.toFixed(2)} vs Haber ${totalHaber.toFixed(2)}` });
            continue; // Skip this entry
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
            descripcion: descripcionGeneral,
            tipo: 'Compra',
            origenId: facturaDoc.id,
        });
        
        batch.update(facturaDoc.ref, { contabilizado: true, idComprobanteContable: asientoRef.id });
        currentNumero++;
    }

    return { count: facturas.length - errors.length, batch, nextNumero: currentNumero, errors };
}

async function contabilizarPagos(company: Company, db: Firestore, fechaHasta: Date, batch: WriteBatch, startNumero: number): Promise<ContabilizacionResult> {
    const q = query(collection(db, "ReciboPago"), where("contabilizado", "==", false));
    const snap = await getDocs(q).catch(e => {
        errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'ReciboPago', operation: 'list' }));
        throw e;
    });
    const recibos = snap.docs.filter(doc => (doc.data().fecha as Timestamp).toDate() <= fechaHasta);
    const errors: ErrorInfo[] = [];

    if (recibos.length === 0) return { count: 0, batch, nextNumero: startNumero, errors };

    const config = await getImputacionesConfig(db);
    const mediosMap = await getMediosMap(db);
    const retencionesPagoMap = await getRetencionesPagoMap(db);
    let currentNumero = startNumero;

    const proveedorIds = [...new Set(recibos.map(r => r.data().proveedorId))];
    const proveedoresDocs = await fetchDocsInBatches(proveedorIds, "proveedores", documentId(), db).catch(e => {
        errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'proveedores', operation: 'list' }));
        throw e;
    });
    const proveedoresMap = new Map(proveedoresDocs.map(p => [p.id, p.data()]));

    const detallesDocs = await fetchDocsInBatches(recibos.map(r => r.id), "DetallePago", "reciboId", db).catch(e => {
        errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'DetallePago', operation: 'list' }));
        throw e;
    });
    const detallesMap = new Map<string, any[]>();
    detallesDocs.forEach(d => {
        const data = d.data();
        if (!detallesMap.has(data.reciboId)) detallesMap.set(data.reciboId, []);
        detallesMap.get(data.reciboId)!.push(data);
    });
    
    const retencionesDocs = await fetchDocsInBatches(recibos.map(r => r.id), "RetencionPago", "pagoId", db).catch(e => {
        errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'RetencionPago', operation: 'list' }));
        throw e;
    });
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
        
        const detallesDelPago = detallesMap.get(reciboDoc.id) || [];
        const retencionesDelPago = retencionesPorPagoMap.get(reciboDoc.id) || [];
        
        const detallesAsiento: DetalleAsiento[] = [];

        const totalInstrumentos = detallesDelPago.reduce((sum, d) => sum + Math.abs(d.importe), 0);
        const totalRetenciones = retencionesDelPago.reduce((sum, r) => sum + r.importe, 0);
        
        detallesAsiento.push({
            cuentaCodigo: proveedor?.cuentaContable || config.cuentaContableProveedores,
            debe: totalInstrumentos + totalRetenciones,
            haber: 0,
            descripcion: `Pago a ${proveedor?.nombre}` || '',
        });

        detallesDelPago.forEach(d => {
             detallesAsiento.push({
                cuentaCodigo: mediosMap.get(d.medioFinancieroId)?.cuentaContable || '',
                debe: 0,
                haber: Math.abs(d.importe),
                descripcion: d.numeroCheque ? `Ch. ${d.numeroCheque}` : '',
            });
        });
       
        retencionesDelPago.forEach(r => {
            const cuentaRetencion = retencionesPagoMap.get(r.retencionId)?.cuentaContable;
            if (cuentaRetencion) {
                detallesAsiento.push({
                    cuentaCodigo: cuentaRetencion,
                    debe: 0,
                    haber: r.importe,
                    descripcion: r.retencionNombre || '',
                });
            }
        });
        
        const totalDebe = detallesAsiento.reduce((sum, d) => sum + (d.debe || 0), 0);
        const totalHaber = detallesAsiento.reduce((sum, d) => sum + (d.haber || 0), 0);

        if (Math.abs(totalDebe - totalHaber) > 0.01) {
            errors.push({ comprobanteOrigen: 'ReciboPago', numero: recibo.numero, motivo: `Desbalance: Debe ${totalDebe.toFixed(2)} vs Haber ${totalHaber.toFixed(2)}` });
            continue; // Skip this entry
        }


        detallesAsiento.forEach(detalle => {
            if (detalle.cuentaCodigo) {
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

    return { count: recibos.length - errors.length, batch, nextNumero: currentNumero, errors };
}

async function contabilizarCobranzas(company: Company, db: Firestore, fechaHasta: Date, batch: WriteBatch, startNumero: number): Promise<ContabilizacionResult> {
    const q = query(
        collection(db, "ReciboCobranza"), 
        where("contabilizado", "==", false)
    );
    const snap = await getDocs(q).catch(e => {
        errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'ReciboCobranza', operation: 'list' }));
        throw e;
    });
    const recibos = snap.docs.filter(doc => (doc.data().fecha as Timestamp).toDate() <= fechaHasta);
    const errors: ErrorInfo[] = [];
    
    if (recibos.length === 0) return { count: 0, batch, nextNumero: startNumero, errors };

    const config = await getImputacionesConfig(db);
    const mediosMap = await getMediosMap(db);
    const retencionesMap = await getRetencionesVentaMap(db);
    let currentNumero = startNumero;

    const clienteIds = [...new Set(recibos.map(r => r.data().clienteId))];
    const clientesDocs = clienteIds.length > 0 ? await fetchDocsInBatches(clienteIds, "clientes", documentId(), db).catch(e => {
        errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'clientes', operation: 'list' }));
        throw e;
    }) : [];
    const clientesMap = new Map(clientesDocs.map(c => [c.id, c.data()]));

    const detallesDocs = await fetchDocsInBatches(recibos.map(r => r.id), "DetalleCobranza", "cobranzaId", db).catch(e => {
        errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'DetalleCobranza', operation: 'list' }));
        throw e;
    });
    const detallesMap = new Map<string, any[]>();
    detallesDocs.forEach(d => {
        const data = d.data();
        if (!detallesMap.has(data.cobranzaId)) detallesMap.set(data.cobranzaId, []);
        detallesMap.get(data.cobranzaId)!.push(data);
    });
    
    const retencionesDocs = await fetchDocsInBatches(recibos.map(r => r.id), "RetencionesCobranza", "cobranzaId", db).catch(e => {
        errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'RetencionesCobranza', operation: 'list' }));
        throw e;
    });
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

        const detallesCobranza = detallesMap.get(reciboDoc.id) || [];
        const retencionesSufridas = retencionesPorCobranzaMap.get(reciboDoc.id) || [];

        const totalInstrumentos = detallesCobranza.reduce((sum, d) => sum + d.importe, 0);
        const totalRetenciones = retencionesSufridas.reduce((sum, r) => sum + r.importe, 0);
        
        detallesAsiento.push({
            cuentaCodigo: cliente?.cuentaContable || config.cuentaContableClientes,
            debe: 0,
            haber: totalInstrumentos + totalRetenciones,
            descripcion: `Cobranza a ${cliente?.nombre || 'Cliente'}`
        });

        detallesCobranza.forEach(d => {
            detallesAsiento.push({
                cuentaCodigo: mediosMap.get(d.medioFinancieroId)?.cuentaContable || '',
                debe: d.importe,
                haber: 0,
                descripcion: d.chequeNumero ? `Cheque N° ${d.chequeNumero}` : '',
            });
        });
        
        retencionesSufridas.forEach(r => {
             const cuentaRetencion = retencionesMap.get(r.retencionId)?.cuentaContable || '';
             if (cuentaRetencion) {
                detallesAsiento.push({
                    cuentaCodigo: cuentaRetencion,
                    debe: r.importe,
                    haber: 0,
                    descripcion: r.retencionNombre || '',
                });
            }
        });
        
        const totalDebe = detallesAsiento.reduce((sum, d) => sum + (d.debe || 0), 0);
        const totalHaber = detallesAsiento.reduce((sum, d) => sum + (d.haber || 0), 0);

        if (Math.abs(totalDebe - totalHaber) > 0.01) {
            errors.push({ comprobanteOrigen: 'ReciboCobranza', numero: recibo.numero, motivo: `Desbalance: Debe ${totalDebe.toFixed(2)} vs Haber ${totalHaber.toFixed(2)}` });
            continue;
        }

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

    return { count: recibos.length - errors.length, batch, nextNumero: currentNumero, errors };
}

async function contabilizarTransacciones(company: Company, db: Firestore, fechaHasta: Date, batch: WriteBatch, startNumero: number): Promise<ContabilizacionResult> {
    const q = query(
        collection(db, "ReciboTransaccion"), 
        where("contabilizado", "==", false)
    );
    const snap = await getDocs(q).catch(e => {
        errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'ReciboTransaccion', operation: 'list' }));
        throw e;
    });
    const transacciones = snap.docs.filter(doc => (doc.data().fecha as Timestamp).toDate() <= fechaHasta);
    const errors: ErrorInfo[] = [];
    
    if (transacciones.length === 0) return { count: 0, batch, nextNumero: startNumero, errors };

    const mediosMap = await getMediosMap(db);
    let currentNumero = startNumero;
    
    const detallesDocs = await fetchDocsInBatches(transacciones.map(t => t.id), "DetalleTransaccion", "transaccionId", db).catch(e => {
        errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'DetalleTransaccion', operation: 'list' }));
        throw e;
    });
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
                descripcion: d.chequeNumero ? `Cheque N° ${d.chequeNumero}` : (transaccion.descripcionGeneral || ''),
            });
        });
        
        const totalDebe = detallesAsiento.reduce((sum, d) => sum + (d.debe || 0), 0);
        const totalHaber = detallesAsiento.reduce((sum, d) => sum + (d.haber || 0), 0);

        if (Math.abs(totalDebe - totalHaber) > 0.01) {
            errors.push({ comprobanteOrigen: 'ReciboTransaccion', numero: transaccion.numero, motivo: `Desbalance: Debe ${totalDebe.toFixed(2)} vs Haber ${totalHaber.toFixed(2)}` });
            continue;
        }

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

    return { count: transacciones.length - errors.length, batch, nextNumero: currentNumero, errors };
}

async function contabilizarOP(company: Company, db: Firestore, fechaHasta: Date, batch: WriteBatch, startNumero: number): Promise<ContabilizacionResult> {
    const q = query(
        collection(db, "MovimientoCostoOP"), 
        where("contabilizado", "==", false)
    );
    const snap = await getDocs(q).catch(e => {
        errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'MovimientoCostoOP', operation: 'list' }));
        throw e;
    });
    const movimientosPendientes = snap.docs.filter(doc => (doc.data().fecha as Timestamp).toDate() <= fechaHasta);
    const errors: ErrorInfo[] = [];
    
    if (movimientosPendientes.length === 0) return { count: 0, batch, nextNumero: startNumero, errors };

    let currentNumero = startNumero;
    const articulosMap = await getArticulosMap(db);
    
    for (const movDoc of movimientosPendientes) {
        const movimiento = movDoc.data();
        const costoTotal = (movimiento.cantidad || 0) * (movimiento.costoUnitario || 0);
        
        if (costoTotal <= 0) continue;

        const articulo = movimiento.articuloId ? articulosMap.get(movimiento.articuloId) : undefined;
        
        const cuentaDebe = articulo?.cuentaContable;
        const cuentaHaber = articulo?.cuentaContableActivo;

        if (!cuentaDebe || !cuentaHaber) {
            errors.push({ comprobanteOrigen: 'MovimientoCostoOP', numero: movDoc.id, motivo: `El artículo ${articulo?.nombre || 'desconocido'} no tiene configurada la cuenta de Activo y/o Resultado.` });
            continue;
        }

        const asientoRef = doc(collection(db, "ComprobanteContable"));

        const debeRef = doc(collection(db, "DetalleAsiento"));
        batch.set(debeRef, { comprobanteContableId: asientoRef.id, cuentaCodigo: cuentaDebe, debe: costoTotal, haber: 0, descripcion: movimiento.concepto || '' });

        const haberRef = doc(collection(db, "DetalleAsiento"));
        batch.set(haberRef, { comprobanteContableId: asientoRef.id, cuentaCodigo: cuentaHaber, debe: 0, haber: costoTotal, descripcion: movimiento.concepto || '' });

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

    return { count: movimientosPendientes.length - errors.length, batch, nextNumero: currentNumero, errors };
}


// --- FUNCION PRINCIPAL ---

export async function contabilizarSeccion(seccion: Seccion, periodo: string, companyId: string) {
    let company: Company;
    let db: Firestore;
    
    try {
        company = await getCompanyConfigById(companyId);
        const instances = getFirebaseInstances(company);
        db = instances.db;

        const [mes, anio] = periodo.split('/');
        const fechaHasta = lastDayOfMonth(new Date(parseInt(anio), parseInt(mes) - 1));

        let totalContabilizado = 0;
        let nextNumero = await getNextAsientoNumero(db);
        const mainBatch = writeBatch(db);
        const allErrors: ErrorInfo[] = [];

        const processSection = async (
            sec: Seccion,
            contabilizarFn: (company: Company, db: Firestore, filter: string | Date, b: WriteBatch, num: number) => Promise<ContabilizacionResult>,
            filter: string | Date
        ) => {
            const result = await contabilizarFn(company, db, filter, mainBatch, nextNumero);
            totalContabilizado += result.count;
            nextNumero = result.nextNumero;
            allErrors.push(...result.errors);
        };
        
        const sectionMap = {
            'compras': { fn: contabilizarCompras, filter: periodo },
            'ventas': { fn: contabilizarVentas, filter: periodo },
            'pagos': { fn: contabilizarPagos, filter: fechaHasta },
            'cobranzas': { fn: contabilizarCobranzas, filter: fechaHasta },
            'transacciones': { fn: contabilizarTransacciones, filter: fechaHasta },
            'op': { fn: contabilizarOP, filter: fechaHasta }
        };
        
        if (seccion === 'todas') {
            for (const secKey of Object.keys(sectionMap)) {
                const { fn, filter } = sectionMap[secKey as keyof typeof sectionMap];
                await processSection(secKey as Seccion, fn, filter);
            }
        } else if (sectionMap[seccion]) {
            const { fn, filter } = sectionMap[seccion];
            await processSection(seccion, fn, filter);
        }
        
        let message = '';

        if (allErrors.length > 0) {
            const errorDetails = allErrors.map(e => `Comprobante ${e.comprobanteOrigen} N° ${e.numero}: ${e.motivo}`).join('; ');
            message += `Se encontraron ${allErrors.length} errores que impidieron la contabilización de algunos comprobantes. Detalles: ${errorDetails}. `;
        }

        if (totalContabilizado > 0) {
            await mainBatch.commit().catch(async (serverError) => {
                const permissionError = new FirestorePermissionError({
                    path: `batch write for accounting`,
                    operation: 'write',
                    requestResourceData: { section: seccion, period: periodo },
                } satisfies SecurityRuleContext);
                errorEmitter.emit('permission-error', permissionError);
                throw serverError;
            });
            message += `Se generaron ${totalContabilizado} asientos contables correctamente. `;
        } else if (allErrors.length === 0) {
            message += `No se encontraron nuevos movimientos para contabilizar en la sección "${seccion}" para el período ${periodo} o anteriores. `;
        }

        return { message, count: totalContabilizado, errors: allErrors };

    } catch (e: any) {
        const genericErrorContext: SecurityRuleContext = {
            path: 'accounting-service',
            operation: 'write', 
            requestResourceData: { section: seccion, period: periodo, companyId: companyId }
        };
        errorEmitter.emit('permission-error', new FirestorePermissionError(genericErrorContext));
        throw e;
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
    const asientosSnap = await getDocs(qAsientos).catch(e => {
        errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'ComprobanteContable', operation: 'list' }));
        throw e;
    });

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
        if (ids.length > 0) {
            const originDocs = await fetchDocsInBatches(ids, collectionName, documentId(), db).catch(e => {
                errorEmitter.emit('permission-error', new FirestorePermissionError({ path: collectionName, operation: 'list' }));
                throw e;
            });
            originDocs.forEach(doc => {
                batch.update(doc.ref, { contabilizado: false, idComprobanteContable: null });
            });
        }
    }
    
    // Delete all DetalleAsiento documents
    const asientosIds = asientosSnap.docs.map(d => d.id);
    if (asientosIds.length > 0) {
        const detallesDocs = await fetchDocsInBatches(asientosIds, "DetalleAsiento", "comprobanteContableId", db).catch(e => {
            errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'DetalleAsiento', operation: 'list' }));
            throw e;
        });
        detallesDocs.forEach(doc => {
            batch.delete(doc.ref);
        });
    }

    await batch.commit().catch(async (serverError) => {
        const permissionError = new FirestorePermissionError({
            path: `batch delete for reverting accounting`,
            operation: 'delete',
            requestResourceData: { section: seccion, period: periodo },
        } satisfies SecurityRuleContext);
        errorEmitter.emit('permission-error', permissionError);
    });

    return { message: `Se revirtieron y eliminaron ${count} asientos contables.`, count };
}

export async function revertirTodaContabilizacion(companyId: string) {
    const company = await getCompanyConfigById(companyId);
    const { db } = getFirebaseInstances(company);

    const qAsientos = query(
        collection(db, "ComprobanteContable"),
        where("numero", ">=", 1000)
    );
    const asientosSnap = await getDocs(qAsientos).catch(e => {
        errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'ComprobanteContable', operation: 'list' }));
        throw e;
    });

    if (asientosSnap.empty) {
        return { message: `No se encontraron asientos automáticos (N° >= 1000) para revertir.`, count: 0 };
    }
    
    const batch = writeBatch(db);
    const origenIdsPorColeccion: Record<string, string[]> = {};
    let count = 0;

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

    for (const [collectionName, ids] of Object.entries(origenIdsPorColeccion)) {
         if (ids.length > 0) {
            const originDocs = await fetchDocsInBatches(ids, collectionName, documentId(), db).catch(e => {
                errorEmitter.emit('permission-error', new FirestorePermissionError({ path: collectionName, operation: 'list' }));
                throw e;
            });
            originDocs.forEach(doc => {
                batch.update(doc.ref, { contabilizado: false, idComprobanteContable: null });
            });
        }
    }
    
    const asientosIds = asientosSnap.docs.map(d => d.id);
    if (asientosIds.length > 0) {
        const detallesDocs = await fetchDocsInBatches(asientosIds, "DetalleAsiento", "comprobanteContableId", db).catch(e => {
            errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'DetalleAsiento', operation: 'list' }));
            throw e;
        });
        detallesDocs.forEach(doc => {
            batch.delete(doc.ref);
        });
    }

    await batch.commit().catch(async (serverError) => {
        const permissionError = new FirestorePermissionError({
            path: `batch delete for total revert`,
            operation: 'delete',
        } satisfies SecurityRuleContext);
        errorEmitter.emit('permission-error', permissionError);
    });

    return { message: `Reversión total completada. Se eliminaron ${count} asientos automáticos y se desvincularon los comprobantes de origen.`, count };
}

    
