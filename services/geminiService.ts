import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

export const generateTrackTrivia = async (artist: string, title: string): Promise<string> => {
  try {
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: `Génère une très courte anecdote ou une description d'ambiance (max 2 phrases) pour la chanson "${title}" de "${artist}". Le ton doit être celui d'un DJ radio cool. Réponds en français.`,
    });
    return response.text || "Impossible de récupérer les infos sur ce titre.";
  } catch (error) {
    console.error("Gemini Error:", error);
    return "L'IA est en pause café.";
  }
};

export const suggestEqualizerSettings = async (genre: string): Promise<{ bass: number, mid: number, treble: number }> => {
  try {
    const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: `Provide equalizer settings (bass, mid, treble) for the music genre "${genre}". 
        Return ONLY a JSON object with numeric values between -10 and 10. 
        Example: {"bass": 5, "mid": 0, "treble": 3}`,
    });
    const text = response.text;
    const jsonMatch = text.match(/\{.*\}/s);
    if (jsonMatch) {
        return JSON.parse(jsonMatch[0]);
    }
    return { bass: 0, mid: 0, treble: 0 };
  } catch (e) {
      console.error(e);
      return { bass: 0, mid: 0, treble: 0 };
  }
}

export const fetchLyrics = async (artist: string, title: string): Promise<string> => {
  try {
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: `Donne-moi les paroles de la chanson "${title}" de l'artiste "${artist}". 
      Formate-les proprement avec des sauts de ligne. 
      Si c'est un morceau instrumental, indique simplement "[Instrumental]". 
      Si tu ne trouves pas les paroles exactes, indique "Paroles non trouvées" mais n'invente rien.
      Réponds uniquement avec le texte des paroles, sans introduction ni conclusion.`,
    });
    return response.text || "Paroles indisponibles.";
  } catch (error) {
    console.error("Gemini Lyrics Error:", error);
    return "Impossible de charger les paroles pour le moment.";
  }
};