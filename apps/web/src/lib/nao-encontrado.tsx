/** Página para link desconhecido. */
export function NaoEncontrado() {
  return (
    <div className="page py-24 text-center">
      <h1 className="text-2xl font-bold">Página não encontrada</h1>
      <p className="mx-auto mt-2 max-w-md text-ink-muted">Este link não existe.</p>
      <a href="/" className="mt-4 inline-block font-semibold text-brand-700 underline">Voltar ao início</a>
    </div>
  );
}
