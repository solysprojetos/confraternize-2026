import { useEffect, useRef, useState } from "react";
import { Maximize2 } from "lucide-react";

/**
 * Painel espelho do sorteio: uma segunda janela, para arrastar até o telão,
 * que só mostra o palco. Quem comanda é a aba Sorteio da área restrita; as
 * duas janelas conversam pelo próprio navegador (BroadcastChannel), então o
 * espelho não precisa de login nem lê nada do banco.
 */
export const CANAL_ESPELHO = "confra2026:sorteio-espelho";

export type NomeNoPalco = { id: string; nome: string; detalhe: string };

export type EstadoEspelho = {
  titulo: string;
  rotulo: string;
  /** Nome que passa na tela enquanto o sorteio "gira". */
  girando: string | null;
  sorteados: NomeNoPalco[];
};

export type MensagemEspelho = { tipo: "estado"; estado: EstadoEspelho } | { tipo: "pedir" };

/** Endereço do espelho, no site estático (por hash) ou no site com rotas. */
export function enderecoDoEspelho(): string {
  return window.location.hash.startsWith("#/")
    ? `${window.location.pathname}${window.location.search}#/telao`
    : "/telao";
}

/** O miolo do palco em tamanho de telão: rótulo e nome (ou nomes) sorteados. */
export function PalcoSorteio({ rotulo, girando, sorteados }: Omit<EstadoEspelho, "titulo">) {
  const unico = sorteados.length === 1 ? sorteados[0] : undefined;
  return (
    <main
      className="flex flex-1 flex-col items-center justify-center px-[4vw] text-center"
      aria-live="polite"
    >
      <p className="text-[clamp(0.875rem,1.6vw,1.75rem)] font-semibold uppercase tracking-[0.35em] text-gold">
        {rotulo}
      </p>
      <div className="mt-[3vh] flex min-h-[38vh] w-full flex-col items-center justify-center">
        {girando !== null ? (
          <p className="font-display text-[clamp(2.5rem,8.5vw,10rem)] uppercase leading-[1.02] text-primary-foreground/45 [overflow-wrap:anywhere]">
            {girando}
          </p>
        ) : unico ? (
          <>
            <p className="font-display text-[clamp(2.75rem,9.5vw,11rem)] uppercase leading-[1.02] text-gold [overflow-wrap:anywhere]">
              {unico.nome}
            </p>
            <p className="mt-[3vh] text-[clamp(1rem,2.4vw,2.5rem)] text-primary-foreground/75">
              {unico.detalhe}
            </p>
          </>
        ) : sorteados.length > 1 ? (
          <ol
            className={`grid max-h-[62vh] w-full gap-x-[4vw] overflow-y-auto text-left ${
              sorteados.length > 10
                ? "grid-cols-3 gap-y-[1.2vh] text-[clamp(1rem,2vw,2.25rem)]"
                : sorteados.length > 5
                  ? "grid-cols-2 gap-y-[1.8vh] text-[clamp(1.25rem,3vw,3.5rem)]"
                  : "max-w-[80vw] gap-y-[2.2vh] text-[clamp(1.5rem,4.4vw,5rem)]"
            }`}
          >
            {sorteados.map((s, n) => (
              <li key={s.id} className="flex items-baseline gap-[0.6em]">
                <span className="w-[1.6em] shrink-0 text-right text-[0.55em] font-semibold tabular-nums text-primary-foreground/50">
                  {n + 1}
                </span>
                <div className="min-w-0">
                  <p className="font-display uppercase leading-[1.05] text-gold [overflow-wrap:anywhere]">
                    {s.nome}
                  </p>
                  <p className="mt-[0.2em] text-[0.4em] text-primary-foreground/75">{s.detalhe}</p>
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <p className="font-display text-[clamp(2rem,6vw,6.5rem)] leading-tight text-primary-foreground/30">
            Quem será?
          </p>
        )}
      </div>
    </main>
  );
}

/** A janela do espelho: mostra o que a aba Sorteio mandar, sem nenhum controle. */
export function EspelhoSorteioPage() {
  const [estado, setEstado] = useState<EstadoEspelho | null>(null);
  const [telaCheia, setTelaCheia] = useState(false);
  const palco = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    document.title = "Sorteio — Confraternização 2026";
    if (typeof BroadcastChannel !== "function") return;
    const canal = new BroadcastChannel(CANAL_ESPELHO);
    canal.onmessage = (e: MessageEvent<MensagemEspelho>) => {
      if (e.data?.tipo === "estado") setEstado(e.data.estado);
    };
    // Pede o estado de agora, caso o sorteio já esteja aberto na outra janela
    canal.postMessage({ tipo: "pedir" } satisfies MensagemEspelho);
    return () => canal.close();
  }, []);

  useEffect(() => {
    const aoMudar = () => setTelaCheia(document.fullscreenElement !== null);
    document.addEventListener("fullscreenchange", aoMudar);
    return () => document.removeEventListener("fullscreenchange", aoMudar);
  }, []);

  const pedirTelaCheia = () => void palco.current?.requestFullscreen?.().catch(() => {});

  return (
    <div
      ref={palco}
      onDoubleClick={pedirTelaCheia}
      className="fixed inset-0 flex cursor-default flex-col bg-navy-deep text-primary-foreground"
    >
      <header className="flex items-start justify-between gap-4 px-[4vw] pt-[4vh]">
        <div>
          <p className="text-[clamp(0.75rem,1.2vw,1.25rem)] font-semibold uppercase tracking-[0.35em] text-gold">
            Confraternização 2026
          </p>
          <p className="mt-1 font-display text-[clamp(1.5rem,3.2vw,3.5rem)] leading-none">
            {estado?.titulo ?? "Sorteio"}
          </p>
        </div>
        {!telaCheia && (
          <button
            type="button"
            onClick={pedirTelaCheia}
            className="inline-flex h-10 shrink-0 items-center gap-2 rounded-lg border border-white/20 px-3.5 text-sm font-medium text-primary-foreground/70 transition-colors hover:bg-white/10 hover:text-primary-foreground"
          >
            <Maximize2 className="size-4" aria-hidden="true" />
            Tela cheia
          </button>
        )}
      </header>
      <PalcoSorteio
        rotulo={estado?.rotulo ?? "Sorteio"}
        girando={estado?.girando ?? null}
        sorteados={estado?.sorteados ?? []}
      />
      <footer className="px-[4vw] pb-[4vh] text-center text-[clamp(0.75rem,1.1vw,1.125rem)] text-primary-foreground/40">
        {estado
          ? " "
          : "Aguardando o sorteio: abra a aba Sorteio da área restrita neste mesmo navegador."}
      </footer>
    </div>
  );
}
