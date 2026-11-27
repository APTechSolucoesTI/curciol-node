"use client";

export function CorpoEmail({ html, titulo }: { html: string; titulo: string }) {
  return (
    <iframe
      title={titulo}
      className="min-h-52 w-full rounded-md border bg-card"
      sandbox="allow-same-origin"
      referrerPolicy="no-referrer"
      onLoad={(evento) => {
        const quadro = evento.currentTarget;
        const altura = quadro.contentDocument?.body?.scrollHeight;
        if (altura) quadro.height = String(Math.min(720, Math.max(208, altura + 16)));
      }}
      srcDoc={
        '<!doctype html><html lang="pt-BR"><meta charset="utf-8">' +
        '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'">' +
        '<style>body{font:14px system-ui;color-scheme:light dark;overflow-wrap:anywhere}a{pointer-events:none}img{max-width:100%}</style>' +
        html +
        "</html>"
      }
    />
  );
}
