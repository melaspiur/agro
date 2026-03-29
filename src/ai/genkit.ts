
import 'dotenv/config';
import { genkit } from 'genkit';
import { googleAI } from '@genkit-ai/google-genai';

// Next.js carga automáticamente .env, pero dotenv/config asegura compatibilidad en scripts
const apiKey = process.env.GOOGLE_GENAI_API_KEY || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;

// Verificamos si la clave parece válida (no vacía y no es el marcador de posición)
const hasValidKey = !!apiKey && apiKey.trim() !== '' && !apiKey.includes('tu_clave_aqui');

if (!hasValidKey) {
  console.warn("⚠️ ADVERTENCIA: No se detectó una clave de API de Google AI válida.");
  console.info("Obtén una en https://aistudio.google.com/ y agrégala al archivo .env como GOOGLE_GENAI_API_KEY=tu_clave");
}

export const ai = genkit({
  plugins: [
    googleAI({
      apiKey: hasValidKey ? apiKey : undefined
    })
  ],
  model: 'googleai/gemini-2.0-flash',
});
