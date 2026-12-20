/** "9084569937" → "+91 90845 69937" for display. */
export const formatPhone = (p: string) => (p.length === 10 ? `+91 ${p.slice(0, 5)} ${p.slice(5)}` : p);
