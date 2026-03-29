
import 'dotenv/config';
import { genkit } from 'genkit';
import { googleAI } from '@genkit-ai/google-genai';

const apiKey = process.env.GOOGLE_GENAI_API_KEY || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;

// Verificamos si la clave es la de ejemplo o si no existe
if (!apiKey || apiKey.includes('tu_clave_aqui')) {
  console.warn("ADVERTENCIA: No se ha detectado una clave de API de Google AI válida en el archivo .env");
}

export const ai = genkit({
  plugins: [
    googleAI({
      apiKey: apiKey
    })
  ],
  model: 'googleai/gemini-2.0-flash',
});
