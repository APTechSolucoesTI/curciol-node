import { NextResponse, type NextRequest } from "next/server";

export function middleware(request: NextRequest) {
  const nonce = btoa(
    String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))),
  );
  const dev = process.env.NODE_ENV === "development";
  const politica = [
    "default-src 'self'",
    "script-src 'self' 'nonce-" +
      nonce +
      "' 'strict-dynamic'" +
      (dev ? " 'unsafe-eval'" : ""),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'" + (dev ? " ws: wss:" : ""),
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");

  const headers = new Headers(request.headers);
  headers.set("content-security-policy", politica);
  headers.set("x-curciol-caminho", request.nextUrl.pathname);
  const response =
    request.nextUrl.pathname.toLowerCase() === "/madrestserver.php"
      ? new NextResponse(null, { status: 404 })
      : NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", politica);
  response.headers.set(
    "Strict-Transport-Security",
    "max-age=31536000; includeSubDomains",
  );
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set(
    "Referrer-Policy",
    request.nextUrl.pathname.startsWith("/redefinir-senha/") ||
      request.nextUrl.pathname.startsWith("/agendamento/") ||
      /^\/portal\/(primeiro-acesso|redefinir-senha|representar)\//u.test(
        request.nextUrl.pathname,
      )
      ? "no-referrer"
      : "strict-origin-when-cross-origin",
  );
  response.headers.set(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=()",
  );
  return response;
}
