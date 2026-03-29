
import 'dotenv/config';
import { genkit } from 'genkit';
import { googleAI } from '@genkit-ai/google-genai';

// Intentamos obtener la clave de varias fuentes posibles para máxima compatibilidad
const apiKey = process.env.GOOGLE_GENAI_API_KEY || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;

// Verificamos si la clave existe y no es el marcador de posición predeterminado
const isKeyMissingOrInvalid = !apiKey || apiKey.trim() === '' || apiKey.includes('tu_clave_aqui');

if (isKeyMissingOrInvalid) {
  console.error("CRÍTICO: No se ha detectado una clave de API de Google AI válida en el archivo .env.");
  console.info("Por favor, obtén una clave en https://aistudio.google.com/ y configúrala como GOOGLE_GENAI_API_KEY.");
}

export const ai = genkit({
  plugins: [
    googleAI({
      apiKey: isKeyMissingOrInvalid ? undefined : apiKey
    })
  ],
  model: 'googleai/gemini-2.0-flash',
});
