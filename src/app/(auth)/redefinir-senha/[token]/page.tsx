import { ResetForm } from "./ResetForm";
export const metadata = { title: "Definir senha" };
export default async function ResetPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <div className="flex min-h-dvh items-center justify-center px-6">
      <div className="w-full max-w-sm">
        <h1 className="text-2xl font-semibold">Definir senha</h1>
        <p className="mb-6 mt-1 text-sm text-ink-2">Mínimo de 10 caracteres, com letras e números. Este link vale por 1 hora e só pode ser usado uma vez.</p>
        <ResetForm token={token} />
      </div>
    </div>
  );
}
