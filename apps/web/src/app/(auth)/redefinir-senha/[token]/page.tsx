import { RecuperarSenha } from "../../../../features/acesso/formularios";
export const metadata = { referrer: "no-referrer" };
export default async function Redefinir({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  return (
    <>
      <h1 className="mb-6 text-3xl font-bold">Redefinir senha</h1>
      <RecuperarSenha token={(await params).token} />
    </>
  );
}
