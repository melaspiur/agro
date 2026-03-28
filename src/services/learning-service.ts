'use client';
/**
 * @fileOverview Servicio de aprendizaje local para imputaciones contables.
 */
import { getDbInstance } from '@/lib/firebase';
import { collection, query, where, getDocs, doc, setDoc, Timestamp, limit, increment, orderBy } from 'firebase/firestore';

export type PatronAprendizaje = {
  cuit: string;
  keyword: string;
  cuentaCodigo: string;
  cuentaNombre: string;
  lastUsed: Timestamp;
  hits: number;
};

/**
 * Busca una sugerencia de cuenta contable basada en el historial.
 */
export async function sugerirCuentaContable(cuit: string, descripcion: string): Promise<{ codigo: string, nombre: string } | null> {
  try {
    const db = getDbInstance();
    const words = descripcion.toLowerCase().split(' ').filter(w => w.length > 4);
    
    // 1. Intentar match por CUIT + Palabra Clave
    // Eliminamos el orderBy para evitar requerir índices compuestos manuales
    for (const word of words) {
      const q = query(
        collection(db, "aprendizajeImputacion"),
        where("cuit", "==", cuit),
        where("keyword", "==", word),
        limit(1)
      );
      const snap = await getDocs(q);
      if (!snap.empty) {
        const data = snap.docs[0].data();
        return { codigo: data.cuentaCodigo, nombre: data.cuentaNombre };
      }
    }

    // 2. Intentar match solo por CUIT (última usada)
    const qCuit = query(
      collection(db, "aprendizajeImputacion"),
      where("cuit", "==", cuit),
      orderBy("lastUsed", "desc"),
      limit(1)
    );
    const snapCuit = await getDocs(qCuit);
    if (!snapCuit.empty) {
      const data = snapCuit.docs[0].data();
      return { codigo: data.cuentaCodigo, nombre: data.cuentaNombre };
    }
  } catch (e) {
    console.error("Error en sugerirCuentaContable:", e);
  }

  return null;
}

/**
 * Guarda el aprendizaje de una corrección del usuario.
 */
export async function aprenderImputacion(cuit: string, descripcion: string, cuenta: { codigo: string, nombre: string }) {
  try {
    const db = getDbInstance();
    const words = descripcion.toLowerCase().split(' ').filter(w => w.length > 4);
    
    // Guardamos el patrón para las 2 palabras más significativas
    const topWords = words.slice(0, 2);
    
    for (const word of topWords) {
      const id = `${cuit}_${word}`;
      const docRef = doc(db, "aprendizajeImputacion", id);
      
      await setDoc(docRef, {
        cuit,
        keyword: word,
        cuentaCodigo: cuenta.codigo,
        cuentaNombre: cuenta.nombre,
        lastUsed: Timestamp.now(),
        hits: increment(1)
      }, { merge: true });
    }
  } catch (e) {
    console.error("Error en aprenderImputacion:", e);
  }
}
