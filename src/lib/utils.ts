
import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"
import { collection, query, where, getDocs, documentId, DocumentData, QueryDocumentSnapshot, Firestore } from "firebase/firestore/lite";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}


/**
 * Fetches documents from a Firestore collection in batches to overcome the 30-item limit for 'in' queries.
 * @param ids - An array of document IDs to fetch.
 * @param collectionName - The name of the Firestore collection.
 * @param db - The Firestore database instance to use.
 * @param idField - The field to query against (defaults to Firestore's document ID).
 * @returns A promise that resolves to an array of QueryDocumentSnapshot.
 */
export async function fetchDocsInBatches(
  ids: string[], 
  collectionName: string,
  idField: string | ReturnType<typeof documentId>, 
  db: Firestore
): Promise<QueryDocumentSnapshot<DocumentData>[]> {
    if (ids.length === 0) {
        return [];
    }

    const batches = [];
    for (let i = 0; i < ids.length; i += 30) {
        const batchIds = ids.slice(i, i + 30);
        batches.push(batchIds);
    }

    const results: QueryDocumentSnapshot<DocumentData>[] = [];
    
    for (const batchIds of batches) {
        const q = query(collection(db, collectionName), where(idField, 'in', batchIds));
        const querySnapshot = await getDocs(q);
        querySnapshot.forEach(doc => {
            results.push(doc);
        });
    }

    return results;
}
