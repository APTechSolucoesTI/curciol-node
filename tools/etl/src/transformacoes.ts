export function classificarSenhaEquipe(hash: string) {
  if (/^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(hash)) {
    return {
      senha_hash: hash,
      senha_algoritmo: "bcrypt_legado",
      precisa_redefinir: false,
    } as const;
  }
  if (/^[0-9a-f]{32}$/i.test(hash)) {
    return {
      senha_hash: hash,
      senha_algoritmo: "md5_legado",
      precisa_redefinir: true,
    } as const;
  }
  return null;
}
