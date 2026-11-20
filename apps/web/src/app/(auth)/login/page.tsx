import { LoginForm } from "../../../features/acesso/formularios";
import { destinoAposLogin } from "../../../lib/sessao-pagina";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ proximo?: string | string[] }>;
}) {
  const destino = destinoAposLogin((await searchParams).proximo);
  return (
    <>
      <h1 className="mb-6 text-3xl font-bold">Entrar no Curciol</h1>
      <LoginForm proximo={destino} />
    </>
  );
}
