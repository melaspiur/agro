import {genkit} from 'genkit';
import {googleAI} from '@genkit-ai/googleai';

export const ai = genkit({
  // plugins: [googleAI()], // Temporarily disabled to fix API key issue for non-AI flows
  // model: 'googleai/gemini-2.0-flash',
});
