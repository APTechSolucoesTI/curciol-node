import { variantesNumeroApchat } from "@curciol/integrations/apchat";

export function normalizarNumeroWhatsapp(texto: string): string | undefined {
  let digitos = texto.replace(/\D/gu, "").replace(/^0+/u, "");
  if (/^55\d{10,11}$/u.test(digitos)) digitos = digitos.slice(2);
  if (!/^[1-9]{2}(?:\d{8}|9\d{8})$/u.test(digitos)) return;
  const [primeiro, segundo] = variantesNumeroApchat("55" + digitos);
  return segundo && segundo.length > primeiro.length ? segundo : primeiro;
}
